import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isUnverifiedExperimentalRuntime, RUNTIME_UI_META } from '../../../src/shared/omniharness'
import type { ResolvedModel } from '../../../src/shared/types'
import type { ProposalReview } from '../../../src/shared/proposals'
import {
  claudeScopeKey,
  getClaudeUnverifiedCopy,
  isClaudeRuntimeModel,
  isClaudeRuntimeSubscription,
  runtimeIdForAccount,
  runtimeIdForSubscription
} from '../../../src/renderer/src/lib/runtimeValidation'
import { ClaudeUnverifiedTag } from '../../../src/renderer/src/components/ClaudeUnverifiedNotice'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { RuntimeStatusPanel } from '../../../src/renderer/src/components/execution/RuntimeStatusPanel'
import { buildPlan } from '../../../src/renderer/src/lib/plan'
import { useStore } from '../../../src/renderer/src/store'

const rendererRoot = resolve(import.meta.dirname, '../../../src/renderer/src')

function mockModel(overrides: Partial<ResolvedModel>): ResolvedModel {
  return {
    key: 'Default:test',
    id: 'test-model',
    name: 'Test Model',
    subscription: 'Default',
    provider: 'default',
    enabled: true,
    auto: false,
    efforts: [],
    defaultEffort: null,
    fastMode: false,
    ultrafastMode: false,
    contextWindow: 200_000,
    ...overrides
  } as ResolvedModel
}

function makeReview(runtimeId: 'claude-agent-sdk' | 'codex-app-server', canBuild = true): ProposalReview {
  const scope = {
    permission: 'read-only' as const,
    projectId: 'p1',
    chatId: 'chat-claude-1',
    runtimeId,
    workspace: 'local' as const,
    worktreeId: null
  }
  const approval = {
    approvalId: 'appr-1',
    proposalId: 'prop-1',
    version: 1,
    proposalVersion: 1,
    contentHash: 'a'.repeat(64),
    decision: 'approve' as const,
    status: 'approved' as const,
    decidedAt: '2027-01-01T00:00:00.000Z',
    approvedAt: '2027-01-01T00:00:00.000Z',
    approvedBy: 'local-user' as const,
    approvalScope: scope,
    previousApprovalId: null
  }
  return {
    document: {
      schemaVersion: 1,
      proposal: {
        proposalId: 'prop-1',
        projectId: 'p1',
        chatId: 'chat-claude-1',
        createdAt: '2027-01-01T00:00:00.000Z',
        latestVersion: 1,
        status: 'approved'
      },
      versions: [{
        proposalId: 'prop-1',
        version: 1,
        content: '# Test Plan',
        permission: 'read-only',
        contentHash: 'a'.repeat(64),
        parentVersion: null,
        createdAt: '2027-01-01T00:00:00.000Z',
        createdByRuntime: runtimeId,
        taskContext: { sourceUserItemId: null, userGoal: 'test' }
      }],
      approvals: [approval]
    },
    scope,
    draftMatches: true,
    latestApproval: approval,
    canBuild
  }
}

describe('C5-03 Claude Agent SDK unverified status & confirmation gate', () => {
  beforeEach(() => {
    const galaxyNative = mockModel({ key: 'Default:galaxy-auto', id: 'galaxy-auto', name: 'Galaxy Auto', subscription: 'Default' })
    const customClaudeName = mockModel({ key: 'Default:custom:claude-sonnet', id: 'custom:claude-sonnet', name: 'Claude 3.7 Sonnet (Custom API)', subscription: 'Default' })
    const claudeSdk = mockModel({ key: 'Claude:claude-sonnet-5-5', id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', subscription: 'Claude' })
    const claudeSdkOther = mockModel({ key: 'Claude:claude-haiku-5-5', id: 'claude-haiku-5-5', name: 'Haiku 5.5', subscription: 'Claude' })
    const codex = mockModel({ key: 'Codex:gpt-5', id: 'gpt-5', name: 'GPT-5', subscription: 'Codex' })

    const update = vi.fn().mockResolvedValue(undefined)
    const send = vi.fn().mockResolvedValue(undefined)
    const items = vi.fn().mockResolvedValue([])
    const compact = vi.fn().mockResolvedValue(undefined)
    const create = vi.fn().mockResolvedValue({ id: 'created-chat', modelKey: 'Claude:claude-sonnet-5-5', projectId: 'p1', title: 'New', workspace: 'local', permissionMode: 'ask', status: 'idle', usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 }, queued: [], createdAt: 0, updatedAt: 0 })
    const review = vi.fn().mockResolvedValue(makeReview('claude-agent-sdk', true))
    const getReviewState = vi.fn().mockResolvedValue({ ok: true, data: { governed: false, latest: null, versions: [], planPath: null, correctionMode: 'unavailable' } })
    const settingsUpdate = vi.fn().mockImplementation(async (patch) => ({ ...useStore.getState().settings, ...patch }))

    vi.stubGlobal('window', {
      galaxy: {
        chats: { update, send, create, items, compact },
        proposals: { review, getReviewState },
        settings: { update: settingsUpdate }
      }
    })

    useStore.setState({
      models: [galaxyNative, customClaudeName, claudeSdk, claudeSdkOther, codex],
      accountStatuses: [
        { id: 'claude', installed: true, binary: null, version: null, authenticated: false, detail: 'Anthropic API key required' },
        { id: 'codex', installed: true, binary: '/opt/homebrew/bin/codex', version: '0.1', authenticated: true, detail: 'Signed in' }
      ],
      settings: {
        ...useStore.getState().settings,
        acpEnabled: true,
        removedAccounts: [],
        customModels: [],
        customProviders: [],
        disabledModels: [],
        enabledModels: [],
        disabledProviders: [],
        accounts: {
          claude: { enabled: true, binaryPath: '' },
          codex: { enabled: true, binaryPath: '' }
        }
      },
      draft: {
        ...useStore.getState().draft,
        modelKey: galaxyNative.key
      },
      chats: {},
      activeChatId: null,
      claudeRiskConfirmedScopes: {},
      claudeConfirmModal: null
    })
  })

  it('strictly identifies claude-agent-sdk by RuntimeId and ignores custom API models named Claude', () => {
    expect(RUNTIME_UI_META['claude-agent-sdk'].validationState).toBe('unverified')
    expect(RUNTIME_UI_META['claude-agent-sdk'].experimental).toBe(true)
    expect(RUNTIME_UI_META['claude-agent-sdk'].requiresRiskConfirmation).toBe(true)

    expect(isUnverifiedExperimentalRuntime('claude-agent-sdk')).toBe(true)
    expect(isUnverifiedExperimentalRuntime('galaxy-native')).toBe(false)
    expect(isUnverifiedExperimentalRuntime('codex-app-server')).toBe(false)
    expect(isUnverifiedExperimentalRuntime('opencode-acp')).toBe(false)

    expect(runtimeIdForSubscription('Claude')).toBe('claude-agent-sdk')
    expect(runtimeIdForSubscription('Default')).toBe('galaxy-native')
    expect(runtimeIdForSubscription('Codex')).toBe('codex-app-server')
    expect(runtimeIdForAccount('claude')).toBe('claude-agent-sdk')
    expect(runtimeIdForAccount('codex')).toBe('codex-app-server')

    expect(isClaudeRuntimeSubscription('Claude')).toBe(true)
    expect(isClaudeRuntimeSubscription('Default')).toBe(false)
    expect(isClaudeRuntimeSubscription('Codex')).toBe(false)

    const customClaude = mockModel({ key: 'Default:custom:claude-4', name: 'Claude 4 Custom', subscription: 'Default' })
    const realClaude = mockModel({ key: 'Claude:claude-sonnet-5-5', name: 'Sonnet 5.5', subscription: 'Claude' })
    expect(isClaudeRuntimeModel(customClaude)).toBe(false)
    expect(isClaudeRuntimeModel(realClaude)).toBe(true)
  })

  it('provides accurate zh-CN and en unverified copy without any permanent dismiss option', () => {
    const zh = getClaudeUnverifiedCopy('zh-CN')
    const en = getClaudeUnverifiedCopy('en')
    expect(zh.tagFull).toBe('实验性 · 未经真实验证')
    expect(en.tagFull).toBe('Experimental · Unverified')
    expect(zh.persistentBadge).toBe('Claude · 未经真实验证')
    expect(en.persistentBadge).toBe('Claude · Unverified')
    expect(zh.modalRisks).toHaveLength(4)
    expect(en.modalRisks).toHaveLength(4)
    expect(zh.cancelLabel).toBe('取消并返回')
    expect(zh.confirmLabel).toBe('我已了解风险，继续使用')

    const modalSource = readFileSync(resolve(rendererRoot, 'components/ClaudeUnverifiedNotice.tsx'), 'utf8')
    expect(modalSource).not.toContain('不再提醒')
    expect(modalSource).not.toContain("Don't show again")
    expect(modalSource).not.toContain('localStorage')
  })

  it('renders unverified badges in ClaudeUnverifiedTag, ProjectMemoryDialog, RuntimeStatusPanel and keeps Settings modal-free', () => {
    const tagHtml = renderToStaticMarkup(createElement(ClaudeUnverifiedTag))
    expect(tagHtml).toContain('data-runtime-validation="unverified"')
    expect(tagHtml).toContain('Experimental · Unverified')

    const memoryHtml = renderToStaticMarkup(createElement(ProjectMemoryDialog, { chatId: 'chat-1', close: vi.fn() }))
    expect(memoryHtml).toContain('value="claude-agent-sdk"')
    expect(memoryHtml).toContain('Claude Agent SDK · Experimental · Unverified')

    const statusHtml = renderToStaticMarkup(createElement(RuntimeStatusPanel, {
      runtimes: [{
        runtimeId: 'claude-agent-sdk',
        displayName: 'Claude Agent SDK',
        status: 'unverified',
        statusLabel: 'Unverified',
        statusTone: 'warn',
        policySummary: 'Unverified runtime.',
        snapshotId: null,
        lastCheckedAt: null,
        activeTaskCount: 0,
        errorDetail: null,
        isFixture: false,
        isRestricted: false,
        isFailed: false,
        isAvailable: false,
        isUnverified: true,
        capabilityNotice: 'No snapshot.',
        capabilityGroups: []
      }]
    }))
    expect(statusHtml).toContain('Experimental · Unverified')
    expect(statusHtml).toContain('validation_state: unverified')
    expect(statusHtml).toContain('border-warn/35')

    const settingsSource = readFileSync(resolve(rendererRoot, 'components/Settings.tsx'), 'utf8')
    expect(settingsSource).not.toMatch(/<Modal\b/)
    expect(settingsSource).toContain('ClaudeUnverifiedTag')

    const handoffSource = readFileSync(resolve(rendererRoot, 'components/execution/RuntimeHandoffPanel.tsx'), 'utf8')
    expect(handoffSource).toContain('requestClaudeConfirmation')
    expect(handoffSource).toContain('isUnverifiedExperimentalRuntime')
  })

  it('prompts on switching to Claude, preserves original runtime on cancel, confirms switch, and re-prompts after leaving', () => {
    const store = useStore.getState()
    // Custom API model named Claude must NOT trigger modal
    store.pickModel('Default:custom:claude-sonnet')
    expect(useStore.getState().claudeConfirmModal).toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Default:custom:claude-sonnet')

    // Actively selecting Claude triggers confirmation without changing draft
    store.pickSubscription('Claude')
    expect(useStore.getState().claudeConfirmModal).not.toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Default:custom:claude-sonnet')

    // Cancel keeps original runtime
    useStore.getState().cancelClaudeModal()
    expect(useStore.getState().claudeConfirmModal).toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Default:custom:claude-sonnet')
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBeUndefined()

    // Pick again and confirm
    useStore.getState().pickSubscription('Claude')
    expect(useStore.getState().claudeConfirmModal).not.toBeNull()
    useStore.getState().confirmClaudeModal()
    expect(useStore.getState().claudeConfirmModal).toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Claude:claude-sonnet-5-5')
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBe(true)

    // Selecting another Claude model while already confirmed does NOT re-prompt
    useStore.getState().pickModel('Claude:claude-haiku-5-5')
    expect(useStore.getState().claudeConfirmModal).toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Claude:claude-haiku-5-5')

    // Leaving Claude clears confirmation; returning re-prompts
    useStore.getState().pickSubscription('Codex')
    expect(useStore.getState().draft.modelKey).toBe('Codex:gpt-5')
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBeUndefined()

    useStore.getState().pickSubscription('Claude')
    expect(useStore.getState().claudeConfirmModal).not.toBeNull()
    expect(useStore.getState().draft.modelKey).toBe('Codex:gpt-5')
  })

  it('requires fresh confirmation before sending or building on a restored Claude session and never bypasses proposals', async () => {
    const restoredChat = {
      id: 'chat-claude-1',
      projectId: 'p1',
      title: 'Restored Claude',
      modelKey: 'Claude:claude-sonnet-5-5',
      workspace: 'local' as const,
      permissionMode: 'ask' as const,
      status: 'idle' as const,
      usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 },
      queued: [],
      createdAt: 0,
      updatedAt: 0
    }
    useStore.setState({
      chats: { 'chat-claude-1': restoredChat as never },
      activeChatId: 'chat-claude-1',
      claudeRiskConfirmedScopes: {},
      claudeConfirmModal: null
    })

    // First send blocks before IPC call
    const sendPromise = useStore.getState().send('hello', [], undefined, false, undefined, undefined, 'chat-claude-1')
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('session-resume')
    expect(window.galaxy.chats.send).not.toHaveBeenCalled()
    useStore.getState().cancelClaudeModal()
    expect(await sendPromise).toBe(false)
    expect(window.galaxy.chats.send).not.toHaveBeenCalled()

    // Confirming allows send to proceed
    const sendPromise2 = useStore.getState().send('hello', [], undefined, false, undefined, undefined, 'chat-claude-1')
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('session-resume')
    useStore.getState().confirmClaudeModal()
    expect(await sendPromise2).toBe(true)
    expect(window.galaxy.chats.send).toHaveBeenCalledTimes(1)

    // Unapproved proposal cannot Build even when Claude risk is confirmed
    const unapproved = makeReview('claude-agent-sdk', false)
    await expect(buildPlan('chat-claude-1', '/tmp/plan.md', unapproved)).rejects.toThrow('Approve the current proposal')

    // Restored unconfirmed chat cannot Build without fresh confirmation
    useStore.setState({ claudeRiskConfirmedScopes: {}, claudeConfirmModal: null })
    const approved = makeReview('claude-agent-sdk', true)
    const buildPromise = buildPlan('chat-claude-1', '/tmp/plan.md', approved)
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('session-resume')
    useStore.getState().cancelClaudeModal()
    await expect(buildPromise).rejects.toThrow('Claude experimental risk confirmation')
    expect(claudeScopeKey('chat-claude-1')).toBe('chat:chat-claude-1')
  })

  it('prevents duplicate modals on repeated triggers for the same scope and reason without hanging concurrent promises', async () => {
    const first = vi.fn()
    const second = vi.fn()
    useStore.getState().requestClaudeConfirmation('draft', 'switch', first)
    const modalRef = useStore.getState().claudeConfirmModal
    useStore.getState().requestClaudeConfirmation('draft', 'switch', second)
    expect(useStore.getState().claudeConfirmModal).toBe(modalRef)

    // Concurrent ensureClaudeConfirmed calls settle cleanly without hanging
    useStore.setState({ claudeRiskConfirmedScopes: {}, claudeConfirmModal: null })
    const p1 = useStore.getState().ensureClaudeConfirmed('chat:concurrent', 'session-resume')
    const p2 = useStore.getState().ensureClaudeConfirmed('chat:concurrent', 'session-resume')
    expect(await p2).toBe(false)
    useStore.getState().confirmClaudeModal()
    expect(await p1).toBe(true)
  })

  it('gates /side and /btw side chats on unconfirmed restored Claude sessions and sends only once when confirmed', async () => {
    const restoredChat = {
      id: 'chat-claude-side',
      projectId: 'p1',
      title: 'Restored Claude',
      modelKey: 'Claude:claude-sonnet-5-5',
      workspace: 'local' as const,
      permissionMode: 'ask' as const,
      status: 'idle' as const,
      usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 },
      queued: [],
      createdAt: 0,
      updatedAt: 0
    }
    useStore.setState({
      chats: { 'chat-claude-side': restoredChat as never },
      activeChatId: 'chat-claude-side',
      projects: [{ id: 'p1', name: 'P1', path: '/tmp/p1', createdAt: 0, isGit: false }],
      panelTabs: [],
      claudeRiskConfirmedScopes: {},
      claudeConfirmModal: null
    })

    // Cancel path: neither create nor send is called
    const cancelSide = useStore.getState().openSideChat('quick /side question', 'chat-claude-side')
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('session-resume')
    useStore.getState().cancelClaudeModal()
    expect(await cancelSide).toBe(false)
    expect(window.galaxy.chats.create).not.toHaveBeenCalled()
    expect(window.galaxy.chats.send).not.toHaveBeenCalled()

    // Confirm path: creates side chat once and sends message once
    const confirmBtw = useStore.getState().openSideChat('quick /btw question', 'chat-claude-side')
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('session-resume')
    useStore.getState().confirmClaudeModal()
    expect(await confirmBtw).toBe(true)
    expect(window.galaxy.chats.create).toHaveBeenCalledTimes(1)
    expect(window.galaxy.chats.send).toHaveBeenCalledTimes(1)
    expect(window.galaxy.chats.send).toHaveBeenCalledWith({
      chatId: 'created-chat',
      text: 'quick /btw question',
      attachments: []
    })

    // Composer clears input only after openSideChat succeeds, and checks Claude before clearing comments
    const composerSource = readFileSync(resolve(rendererRoot, 'components/Composer.tsx'), 'utf8')
    expect(composerSource).toContain('const opened = await openSideChat(text.slice(side[0].length), chat?.id)')
    expect(composerSource).toContain('if (!opened) return')
    expect(composerSource).toContain('void openSideChat(rest, chat?.id).then((opened) => {')
    expect(composerSource.indexOf("ensureClaudeConfirmed(claudeScopeKey(chat?.id ?? null), 'session-resume')")).toBeLessThan(
      composerSource.indexOf('setComments(key, [])')
    )
    expect(composerSource).toContain('submittingRef')
    expect(composerSource).toContain('await window.galaxy.chats.compact(chat.id)')
  })

  it('does not leak draft confirmation across chats or projects, and skips prompts for non-Claude runtimes', async () => {
    useStore.setState({
      draft: { ...useStore.getState().draft, projectId: 'p1', modelKey: 'Claude:claude-sonnet-5-5' },
      claudeRiskConfirmedScopes: { draft: true },
      claudeConfirmModal: null
    })

    // Switching draft project clears draft confirmation
    useStore.getState().setDraft({ projectId: 'p2' })
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBeUndefined()

    // Starting a new chat clears draft confirmation
    useStore.setState({ claudeRiskConfirmedScopes: { draft: true } })
    useStore.getState().newChat('p1')
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBeUndefined()

    // Creating a chat from a confirmed draft moves confirmation to the new chat only
    useStore.setState({
      draft: { ...useStore.getState().draft, projectId: 'p1', modelKey: 'Claude:claude-sonnet-5-5' },
      claudeRiskConfirmedScopes: { draft: true },
      activeChatId: null
    })
    expect(await useStore.getState().send('first message', [])).toBe(true)
    expect(useStore.getState().claudeRiskConfirmedScopes['chat:created-chat']).toBe(true)
    expect(useStore.getState().claudeRiskConfirmedScopes.draft).toBeUndefined()

    // Non-Claude side chat opens immediately without confirmation modal
    vi.mocked(window.galaxy.chats.send).mockClear()
    vi.mocked(window.galaxy.chats.create).mockClear()
    const codexChat = {
      id: 'chat-codex',
      projectId: 'p1',
      title: 'Codex',
      modelKey: 'Codex:gpt-5',
      workspace: 'local' as const,
      permissionMode: 'ask' as const,
      status: 'idle' as const,
      usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 },
      queued: [],
      createdAt: 0,
      updatedAt: 0
    }
    useStore.setState({ chats: { 'chat-codex': codexChat as never }, activeChatId: 'chat-codex', claudeConfirmModal: null })
    expect(await useStore.getState().openSideChat('hello codex', 'chat-codex')).toBe(true)
    expect(useStore.getState().claudeConfirmModal).toBeNull()
    expect(window.galaxy.chats.send).toHaveBeenCalledTimes(1)
  })

  it('preserves existing approved runtime when cancelling Claude switch and prompts revocation after confirming Claude', async () => {
    const codexApprovedChat = {
      id: 'chat-approved',
      projectId: 'p1',
      proposalId: 'prop-1',
      title: 'Approved Codex',
      modelKey: 'Codex:gpt-5',
      workspace: 'local' as const,
      permissionMode: 'ask' as const,
      status: 'idle' as const,
      usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 },
      queued: [],
      createdAt: 0,
      updatedAt: 0
    }
    vi.mocked(window.galaxy.proposals.getReviewState).mockResolvedValue({
      ok: true,
      data: {
        governed: true,
        latest: { ref: { proposalId: 'prop-1', version: 1, contentHash: 'a'.repeat(64) }, status: 'approved', buildBlocker: null },
        versions: [],
        planPath: '/tmp/plan.md',
        correctionMode: 'codex-plan'
      }
    })
    useStore.setState({
      chats: { 'chat-approved': codexApprovedChat as never },
      activeChatId: 'chat-approved',
      claudeRiskConfirmedScopes: {},
      claudeConfirmModal: null,
      runtimeSwitchConfirmModal: null
    })

    // Step 1: pick Claude -> cancel Claude risk modal -> neither revocation modal nor chats.update runs
    useStore.getState().pickSubscription('Claude', 'chat-approved')
    expect(useStore.getState().claudeConfirmModal?.reason).toBe('switch')
    useStore.getState().cancelClaudeModal()
    expect(useStore.getState().runtimeSwitchConfirmModal).toBeNull()
    expect(window.galaxy.chats.update).not.toHaveBeenCalled()

    // Step 2: pick Claude -> confirm Claude risk modal -> runtime switch revocation modal appears
    useStore.getState().pickSubscription('Claude', 'chat-approved')
    useStore.getState().confirmClaudeModal()
    await vi.waitFor(() => expect(useStore.getState().runtimeSwitchConfirmModal).not.toBeNull())
    expect(window.galaxy.chats.update).not.toHaveBeenCalled()

    // Cancel revocation modal -> still no chats.update
    useStore.getState().cancelRuntimeSwitchModal()
    expect(window.galaxy.chats.update).not.toHaveBeenCalled()

    // Pick again (already risk-confirmed in this session) -> confirm revocation modal -> chats.update called
    useStore.getState().pickSubscription('Claude', 'chat-approved')
    await vi.waitFor(() => expect(useStore.getState().runtimeSwitchConfirmModal).not.toBeNull())
    useStore.getState().confirmRuntimeSwitchModal()
    expect(window.galaxy.chats.update).toHaveBeenCalledWith('chat-approved', expect.objectContaining({ modelKey: expect.stringMatching(/^Claude:/) }))
  })
})
