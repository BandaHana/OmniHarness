import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CorrectionCategory, ExecutionTaskDetailView } from '@shared/b7C01'
import type { HandoffBrief } from '@shared/runtimeHandoff'
import type { TaskWorkspaceReview } from '@shared/execution'
import { HandoffBriefPreview } from '../../../src/renderer/src/components/execution/RuntimeHandoffPanel'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { TaskList } from '../../../src/renderer/src/components/execution/TaskList'
import { RecoveryPanel } from '../../../src/renderer/src/components/execution/RecoveryPanel'
import { TaskWorkspaceReviewSummary } from '../../../src/renderer/src/components/execution/TaskWorkspaceReviewSummary'
import { ProposalStatusCard } from '../../../src/renderer/src/components/execution/ProposalStatusCard'
import { ACCENTS } from '../../../src/renderer/src/components/Settings'
import { pickLocale, pickZhFirstLocale, setLocale } from '../../../src/renderer/src/lib/i18n'
import {
  CORRECTION_CATEGORY_LABELS,
  formatCorrectionCategoryBadge,
  formatSearchItemTitle,
  parseCorrectionPrompt
} from '../../../src/renderer/src/lib/textFormat'
import {
  CORRECTION_CATEGORIES,
  getCorrectionCategoryLabel
} from '../../../src/renderer/src/lib/proposalAdapter'
import { RequestLifetime, settleCurrent } from '../../../src/renderer/src/lib/requestLifetime'
import { useStore } from '../../../src/renderer/src/store'

const RICH_BRIEF: HandoffBrief = {
  source: {
    taskId: 'task-src-001',
    chatId: 'chat-a',
    projectId: 'proj-a',
    runtimeId: 'galaxy-native',
    status: 'completed',
    proposal: {
      proposalId: 'prop-001',
      version: 2,
      contentHash: 'abcdef1234567890abcdef1234567890'
    },
    workspace: '/tmp/ui02/project-a'
  },
  target: {
    chatId: 'chat-acp-target',
    runtimeId: 'opencode-acp',
    workspace: 'worktree · /tmp/ui02/project-a',
    label: 'Target ACP Blank',
    needsWorkspacePreparation: false,
    configuration: 'cfg9876543210abcdef9876543210'
  },
  proposalContent: '---\nname: Sample Proposal\n---\n## 任务目标\n更新 greeting.txt 问候语\n## 预期结果\nWelcome',
  context: 'User asked to revise the greeting wording to Welcome.',
  observations: [
    { path: 'greeting.txt', classification: 'expected', eventId: 'evt-obs-123456789' },
    { path: null, classification: 'uncertain', eventId: null }
  ],
  coverage: 'checkpoint',
  memory: [
    { id: 'mem-arch-01', revision: 3, content: 'Keep greeting.txt strictly single-line UTF-8.' }
  ],
  limitations: [
    '源任务状态和检查点属于历史观察。目标环境可能不同，需重新审阅与批准。'
  ]
}

const EMPTY_BRIEF: HandoffBrief = {
  ...RICH_BRIEF,
  context: '',
  proposalContent: '',
  observations: [],
  coverage: 'unknown',
  memory: [],
  limitations: []
}

describe('UI-02 polish & stabilization', () => {
  afterEach(() => {
    setLocale('en')
    vi.unstubAllGlobals()
    useStore.setState({
      activeChatId: null,
      memoryChatId: null,
      chats: {},
      projects: []
    })
  })

  it('UI02-01: HandoffBriefPreview renders all authoritative HandoffBrief fields without raw JSON expansion', () => {
    const html = renderToStaticMarkup(createElement(HandoffBriefPreview, { brief: RICH_BRIEF }))
    // Source & target metadata
    expect(html).toContain('task-src-001')
    expect(html).toContain('galaxy-native')
    expect(html).toContain('Proposal v2')
    expect(html).toContain('prop-001')
    expect(html).toContain('abcdef123456')
    expect(html).toContain('Target ACP Blank')
    expect(html).toContain('chat-acp-target')
    expect(html).toContain('opencode-acp')
    expect(html).toContain('cfg9876543210abcd')
    // Non-inherited approval
    expect(html).toContain('目标方案需独立审阅并批准')
    // Actual context & proposal content (frontmatter stripped)
    expect(html).toContain('User asked to revise the greeting wording to Welcome.')
    expect(html).toContain('更新 greeting.txt 问候语')
    expect(html).toContain('Welcome')
    // Selected memory content & revision
    expect(html).toContain('mem-arch-01')
    expect(html).toContain('r3')
    expect(html).toContain('Keep greeting.txt strictly single-line UTF-8.')
    // Observations & coverage
    expect(html).toContain('检查点覆盖')
    expect(html).toContain('greeting.txt')
    expect(html).toContain('在方案预计范围内')
    expect(html).toContain('evt-obs-12')
    expect(html).toContain('未知路径')
    // Limitations & raw JSON <details>
    expect(html).toContain('源任务状态和检查点属于历史观察')
    expect(html).toContain('查看原始交接 JSON')
    expect(html).toContain('<details')
    // Ensure YAML frontmatter was stripped from the proposal preview block
    expect(html).toMatch(/实际 Proposal 内容[\s\S]*更新 greeting\.txt 问候语/)
    const proposalSection = html.split('实际 Proposal 内容')[1]?.split('选定项目记忆内容与版本')[0] ?? ''
    expect(proposalSection).not.toContain('name: Sample Proposal')
  })

  it('UI02-01: HandoffBriefPreview displays honest empty notices when optional fields are blank', () => {
    const html = renderToStaticMarkup(createElement(HandoffBriefPreview, { brief: EMPTY_BRIEF }))
    expect(html).toContain('无额外源会话上下文')
    expect(html).toContain('Proposal 正文为空')
    expect(html).toContain('本次交接未附带项目记忆')
    expect(html).toContain('未记录工作区观测条目')
    expect(html).toContain('未返回额外限制说明')
  })

  it('UI02-02: ProjectMemoryDialog displays explicit projectName badge and store guards clear stale memoryChatId', () => {
    const html = renderToStaticMarkup(
      createElement(ProjectMemoryDialog, { chatId: 'chat-a', projectName: 'project-alpha', close: vi.fn() })
    )
    expect(html).toContain('project-alpha')
    expect(html).toContain('data-memory-chat-id="chat-a"')

    vi.stubGlobal('window', {
      galaxy: {
        chats: { items: vi.fn().mockResolvedValue([]), markRead: vi.fn() }
      }
    })
    useStore.setState({
      activeChatId: 'chat-a',
      settings: { accounts: {}, acpEnabled: false, acpAgents: [], defaultPermissionMode: 'ask', defaultModelKey: '' } as never,
      chats: {
        'chat-a': { id: 'chat-a', projectId: 'proj-a', title: 'Chat A' } as never,
        'chat-b': { id: 'chat-b', projectId: 'proj-b', title: 'Chat B' } as never,
        'chat-noproj': { id: 'chat-noproj', projectId: null, title: 'Standalone' } as never
      },
      projects: [
        { id: 'proj-a', name: 'Project A', path: '/tmp/a', isGit: true } as never,
        { id: 'proj-b', name: 'Project B', path: '/tmp/b', isGit: true } as never
      ],
      memoryChatId: null
    })

    // Cannot open memory for a chat that is not active or has no project
    useStore.getState().setMemoryChatId('chat-b')
    expect(useStore.getState().memoryChatId).toBeNull()
    useStore.getState().setMemoryChatId('chat-noproj')
    expect(useStore.getState().memoryChatId).toBeNull()

    // Valid open for active project chat
    useStore.getState().setMemoryChatId('chat-a')
    expect(useStore.getState().memoryChatId).toBe('chat-a')

    // Switching chat clears memoryChatId immediately
    useStore.getState().selectChat('chat-b')
    expect(useStore.getState().memoryChatId).toBeNull()

    // Opening on chat-b then invoking newChat clears memoryChatId
    useStore.getState().setMemoryChatId('chat-b')
    expect(useStore.getState().memoryChatId).toBe('chat-b')
    useStore.getState().newChat()
    expect(useStore.getState().memoryChatId).toBeNull()
  })

  it('UI02-02: RequestLifetime discards late async Project A memory responses after context switch', async () => {
    const lifetime = new RequestLifetime('chat-a')
    const staleCap = lifetime.capture()
    let resolveA!: (v: string) => void
    const latePromise = new Promise<string>((r) => { resolveA = r })

    // Simulate switching to Project B before Project A resolves
    lifetime.update('chat-b')
    const currentCap = lifetime.capture()
    resolveA('stale-project-a-data')

    const discarded = await settleCurrent(latePromise, staleCap)
    expect(discarded).toBeNull()
    expect(currentCap()).toBe(true)

    lifetime.dispose()
    expect(currentCap()).toBe(false)
  })

  it('UI02-03: All four shared CorrectionCategory values map accurately in zh-CN and en', () => {
    const expected: Record<CorrectionCategory, { zh: string; en: string }> = {
      misunderstanding: { zh: 'Agent 理解错了', en: 'Misunderstanding' },
      'goal-mismatch': { zh: '目标不是我想要的', en: 'Goal mismatch' },
      'missing-requirement': { zh: '缺少某项要求', en: 'Missing requirement' },
      'outcome-change': { zh: '修改预期结果', en: 'Outcome change' }
    }

    const keys = Object.keys(expected) as CorrectionCategory[]
    expect(Object.keys(CORRECTION_CATEGORY_LABELS).sort()).toEqual([...keys].sort())
    expect(CORRECTION_CATEGORIES.map((c) => c.value).sort()).toEqual([...keys].sort())

    for (const cat of keys) {
      expect(formatCorrectionCategoryBadge(cat, true)).toBe(expected[cat].zh)
      expect(formatCorrectionCategoryBadge(cat, false)).toBe(expected[cat].en)
      expect(getCorrectionCategoryLabel(cat, false)).toBe(expected[cat].zh)
      expect(getCorrectionCategoryLabel(cat, true)).toBe(expected[cat].en)

      const rawPrompt = `The user explicitly corrected the previous understanding (${cat}). Preserve original goal. User correction: Fix detail.`
      expect(parseCorrectionPrompt(rawPrompt)).toEqual({ category: cat, userCorrection: 'Fix detail.' })
      expect(formatSearchItemTitle(rawPrompt, 'task', true)).toContain(expected[cat].zh)
      expect(formatSearchItemTitle(rawPrompt, 'task', false)).toContain(expected[cat].en)
    }

    // Legacy 'goal-change' is no longer registered as a mapped contract category
    expect(formatCorrectionCategoryBadge('goal-change', true)).toBe('goal-change')
  })

  it('UI02-04: Localization helpers preserve SSR contracts and switch cleanly in browser mode', () => {
    expect(pickLocale('zh-CN', 'Save', '保存')).toBe('保存')
    expect(pickLocale('en', 'Save', '保存')).toBe('Save')
    expect(pickZhFirstLocale('en', false, '预览交接', 'Preview handoff')).toBe('预览交接')
    expect(pickZhFirstLocale('zh-CN', true, '预览交接', 'Preview handoff')).toBe('预览交接')
    expect(pickZhFirstLocale('en', true, '预览交接', 'Preview handoff')).toBe('Preview handoff')

    // SSR default stays English so existing test contracts hold
    const listHtml = renderToStaticMarkup(
      createElement(TaskList, {
        tasks: [],
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(listHtml).toContain('No execution tasks yet')

    const recoveryTask = {
      status: 'recovery_required',
      recovery: { termination: 'unconfirmed', actions: ['inspect-workspace'] }
    } as unknown as ExecutionTaskDetailView
    const recoveryHtml = renderToStaticMarkup(
      createElement(RecoveryPanel, { task: recoveryTask, onInspect: vi.fn(), onOpenChat: vi.fn() })
    )
    expect(recoveryHtml).toContain('This task cannot resume')

    const review: TaskWorkspaceReview = {
      worktreePath: '/tmp/proj',
      diffs: [],
      evidence: { status: 'complete', comparison: 'task-base', unpreviewedPaths: [] }
    } as unknown as TaskWorkspaceReview
    const reviewHtml = renderToStaticMarkup(createElement(TaskWorkspaceReviewSummary, { review }))
    expect(reviewHtml).toContain('Git workspace changes against the task base.')

    const proposalHtml = renderToStaticMarkup(
      createElement(ProposalStatusCard, {
        proposal: {
          proposalId: 'p1',
          version: 1,
          contentHash: 'abc123456789',
          shortContentHash: 'abc123456789',
          status: 'approved',
          statusLabel: 'Approved',
          statusTone: 'ok',
          approvalId: 'app-1',
          approvedRuntimeId: 'galaxy-native',
          approvedRuntimeLabel: 'Galaxy Native',
          approvedWorkspace: 'local',
          userGoal: 'Goal',
          requiresApproval: true,
          isComplexTask: true,
          updatedAt: null,
          planPath: null,
          isFixture: false
        }
      })
    )
    expect(proposalHtml).toContain('Approved')
  })

  it('UI02-05: Default accent swatch previews Mineral Teal token instead of --fg', () => {
    expect(ACCENTS[0].id).toBe('default')
    expect(ACCENTS[0].swatch).toBe('var(--accent-default)')
    expect(ACCENTS[0].swatch).not.toBe('var(--fg)')
  })
})
