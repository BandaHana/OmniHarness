import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { store } from '../../../src/main/store'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import { ProposalManager } from '../../../src/main/omniharness/collaboration/proposalManager'
import { ProposalRepository } from '../../../src/main/omniharness/collaboration/proposalRepository'
import { ExecutionTaskRepository } from '../../../src/main/omniharness/governance/taskRepository'
import { ExecutionGovernance } from '../../../src/main/omniharness/governance/executionGovernance'
import { runtimeCapabilityRegistry } from '../../../src/main/omniharness/runtime/capabilityRegistry'
import { ALL_TOOLS, mcpTools } from '../../../src/main/tools'
import type { ProposalReview } from '@shared/proposals'
import type { Chat } from '@shared/types'

const fixture = vi.hoisted(() => ({
  root: '',
  runNativeImpl: null as null | ((session: unknown, turn: { signal: AbortSignal; execution?: { start: (...args: unknown[]) => Promise<void> } }) => Promise<void>)
}))

vi.mock('../../../src/main/engines/native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/main/engines/native')>()
  return {
    ...actual,
    runNative: vi.fn(async (session, turn) => {
      if (fixture.runNativeImpl) return fixture.runNativeImpl(session, turn)
    })
  }
})

vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => (fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-c6-switch')
}))

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

let projectDir = ''

async function waitForIdle(chatId: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const chat = store.chats.get(chatId)
    if (chat && chat.status !== 'running' && chat.status !== 'awaiting') return
    await new Promise<void>((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`Timed out waiting for chat ${chatId} to settle`)
}

function createChat(modelKey: string, projectId = 'c6-switch-project'): Chat {
  return manager.create({
    projectId,
    modelKey,
    effort: null,
    ultra: false,
    fast: false,
    ultrafast: false,
    permissionMode: 'ask',
    workspace: 'local'
  })
}

async function seedPlan(chatId: string, body = '## 任务目标\n验证 Runtime 切换自动撤销\n'): Promise<ProposalReview> {
  const path = planDraftPath(chatId)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, body, 'utf8')
  const review = await manager.reviewProposal(chatId, path)
  if (!review) throw new Error('Expected proposal review')
  return review
}

async function approveLatest(chatId: string, review: ProposalReview) {
  const version = review.document.versions.at(-1)!
  if (!review.scope) throw new Error('Missing scope')
  return manager.decideProposal(chatId, {
    proposal: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash },
    decision: 'approve',
    expectedApprovalId: review.latestApproval?.approvalId ?? null,
    scope: review.scope
  })
}

function modelsBySub() {
  const models = manager.models()
  const native = models.filter((m) => m.subscription === 'Default')
  const codex = models.find((m) => m.subscription === 'Codex')
  const claude = models.find((m) => m.subscription === 'Claude')
  if (native.length < 2 || !codex || !claude) throw new Error('Expected native(2+), codex and claude models')
  return { nativeA: native[0], nativeB: native[1], codex, claude }
}

beforeAll(async () => {
  fixture.root = await realpath(await mkdtemp(join(tmpdir(), 'omni-c6-switch-')))
  projectDir = join(fixture.root, 'project')
  await mkdir(projectDir, { recursive: true })
  await mkdir(join(fixture.root, 'home'), { recursive: true })
  store.init()
  store.projects.push({ id: 'c6-switch-project', name: 'C6 Switch Project', path: projectDir, createdAt: Date.now(), isGit: false })
  store.saveProjects()
})

afterAll(async () => {
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

describe('C6-01 Runtime switch revokes unused approvals (Scheme A)', () => {
  it('immediately revokes unused approval on A -> B, stays revoked on B -> A, and requires fresh approval', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)
    const approval1 = await approveLatest(chat.id, initial)

    const beforeSwitch = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(beforeSwitch.canBuild).toBe(true)

    // Switch A -> B
    await manager.update(chat.id, { modelKey: codex.key })
    const onB = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(onB.canBuild).toBe(false)
    expect(onB.latestApproval?.status).toBe('revoked')
    expect(onB.latestApproval?.reason).toBe('runtime_changed')
    expect(onB.latestApproval?.approvedBy).toBe('system')
    expect(onB.latestApproval?.previousApprovalId).toBe(approval1.approvalId)

    // Original proposal and approval history are preserved
    expect(onB.document.versions).toHaveLength(1)
    expect(onB.document.approvals.map((entry) => entry.decision)).toEqual(['approve', 'revoke'])
    expect(onB.document.approvals[0].approvalId).toBe(approval1.approvalId)

    // Switch B -> identical A: old approval MUST NOT reactivate
    await manager.update(chat.id, { modelKey: nativeA.key })
    const backOnA = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(backOnA.canBuild).toBe(false)
    expect(backOnA.latestApproval?.status).toBe('revoked')
    expect(backOnA.latestApproval?.reason).toBe('runtime_changed')

    const v1 = backOnA.document.versions[0]
    await expect(manager.send({
      chatId: chat.id,
      text: 'build',
      attachments: [],
      plan: planDraftPath(chat.id),
      proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash, approvalId: approval1.approvalId }
    })).rejects.toThrow('approval')

    // Re-reading from a fresh repository simulates app restart
    const reloadedRepo = new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals'))
    const reloadedDoc = await reloadedRepo.get(chat.id)
    expect(reloadedDoc?.proposal.status).toBe('revoked')
    expect(reloadedDoc?.approvals.at(-1)?.reason).toBe('runtime_changed')

    // Re-approve creates a distinct new approvalId and allows Build again
    const approval2 = await approveLatest(chat.id, backOnA)
    expect(approval2.approvalId).not.toBe(approval1.approvalId)
    expect(approval2.previousApprovalId).toBe(backOnA.latestApproval!.approvalId)
    const afterReapprove = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(afterReapprove.canBuild).toBe(true)
    expect(afterReapprove.document.approvals.map((entry) => entry.decision)).toEqual(['approve', 'revoke', 'approve'])
  })

  it('does not revoke when switching models within the same runtime or re-selecting the same model', async () => {
    const { nativeA, nativeB } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)
    await approveLatest(chat.id, initial)

    // Re-select identical model
    await manager.update(chat.id, { modelKey: nativeA.key })
    const same = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(same.latestApproval?.status).toBe('approved')
    expect(same.canBuild).toBe(true)

    // Same runtime (galaxy-native) different model: NOT permanently revoked
    await manager.update(chat.id, { modelKey: nativeB.key })
    const changedModel = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(changedModel.latestApproval?.status).toBe('approved')
    expect(changedModel.canBuild).toBe(false)
    // Returning to nativeA still matches the same unrevoked same-runtime approval
    await manager.update(chat.id, { modelKey: nativeA.key })
    const restored = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(restored.latestApproval?.status).toBe('approved')
    expect(restored.canBuild).toBe(true)
  })

  it('does not revoke approvals of other independent chats', async () => {
    const { nativeA, codex } = modelsBySub()
    const chatA = createChat(nativeA.key)
    const chatB = createChat(nativeA.key)
    await approveLatest(chatA.id, await seedPlan(chatA.id))
    await approveLatest(chatB.id, await seedPlan(chatB.id))

    await manager.update(chatA.id, { modelKey: codex.key })
    const reviewA = (await manager.reviewProposal(chatA.id, planDraftPath(chatA.id)))!
    const reviewB = (await manager.reviewProposal(chatB.id, planDraftPath(chatB.id)))!
    expect(reviewA.latestApproval?.status).toBe('revoked')
    expect(reviewB.latestApproval?.status).toBe('approved')
    expect(reviewB.canBuild).toBe(true)
  })

  it('preserves consumed approvals untouched when switching runtimes later', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const review = await seedPlan(chat.id)
    const approval = await approveLatest(chat.id, review)

    const taskRepo = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))
    const gov = new ExecutionGovernance(taskRepo, runtimeCapabilityRegistry)
    const snapshot = runtimeCapabilityRegistry.observe('galaxy-native', {
      session: { id: chat.id, chat, agentId: 'main', projectPath: projectDir, doc: { engine: {} } } as never,
      turn: { permissionMode: 'ask' },
      cwd: projectDir,
      tools: [...ALL_TOOLS, ...mcpTools()]
    })
    await gov.createTask({
      proposalId: approval.proposalId,
      version: approval.version,
      contentHash: approval.contentHash,
      approvalId: approval.approvalId,
      approvalScope: approval.approvalScope
    }, snapshot)

    await manager.update(chat.id, { modelKey: codex.key })
    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.latestApproval?.approvalId).toBe(approval.approvalId)
    expect(after.latestApproval?.status).toBe('approved')
    expect(after.canBuild).toBe(false)
  })

  it('refuses runtime switching while the chat is running without revoking approval', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    await approveLatest(chat.id, await seedPlan(chat.id))
    chat.status = 'running'
    try {
      await expect(manager.update(chat.id, { modelKey: codex.key })).rejects.toThrow('Stop the chat')
      expect(chat.modelKey).toBe(nativeA.key)
      const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
      expect(after.latestApproval?.status).toBe('approved')
    } finally {
      chat.status = 'idle'
    }
  })

  it('fails closed in ProposalManager when persistence fails during revocation', async () => {
    const repo = new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals'))
    const chatId = 'c_fail_closed_switch'
    const draft = '## 任务目标\nfail closed\n'
    const path = planDraftPath(chatId)
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, draft, 'utf8')
    const pm = new ProposalManager(repo)
    const context = {
      chatId,
      projectId: 'c6-switch-project',
      scope: {
        permission: 'read-only' as const,
        projectId: 'c6-switch-project',
        chatId,
        runtimeId: 'galaxy-native' as const,
        workspace: 'local' as const,
        worktreeId: null
      }
    }
    const review = (await pm.review(context))!
    const v1 = review.document.versions[0]
    await pm.decide(context, {
      proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash },
      decision: 'approve',
      expectedApprovalId: null,
      scope: context.scope
    })
    const raw = await readFile(join(store.dataDir, 'omniharness', 'proposals', (await import('node:crypto')).createHash('sha256').update(chatId).digest('hex') + '.json'), 'utf8')
    expect(JSON.parse(raw).proposal.status).toBe('approved')

    const brokenRepo = {
      get: repo.get.bind(repo),
      transaction: async <T>(id: string, fn: (doc: never, save: (next: never) => Promise<never>) => Promise<T>) =>
        repo.transaction(id, (doc, _save) => fn(doc as never, async () => { throw new Error('disk full') }))
    } as unknown as ProposalRepository
    const brokenPm = new ProposalManager(brokenRepo)
    await expect(brokenPm.revokeUnusedForRuntimeChange(context, async () => false)).rejects.toThrow('disk full')
    expect((await repo.get(chatId))?.proposal.status).toBe('approved')
  })

  it('rejects switching to an unknown model without revoking existing approval', async () => {
    const { nativeA } = modelsBySub()
    const chat = createChat(nativeA.key)
    await approveLatest(chat.id, await seedPlan(chat.id))
    await expect(manager.update(chat.id, { modelKey: 'Unknown:missing-model' })).rejects.toThrow()
    expect(chat.modelKey).toBe(nativeA.key)
    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.latestApproval?.status).toBe('approved')
  })

  it('does not leave stale approval when approval and runtime switch occur concurrently', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)

    const results = await Promise.allSettled([
      approveLatest(chat.id, initial),
      manager.update(chat.id, { modelKey: codex.key })
    ])

    const later = (
      await manager.reviewProposal(chat.id, planDraftPath(chat.id))
    )!

    if (later.scope?.runtimeId === 'codex-app-server') {
      expect(
        later.latestApproval?.approvalScope.runtimeId === 'galaxy-native'
        && later.latestApproval?.status === 'approved'
      ).toBe(false)
      expect(later.canBuild).toBe(false)
    }

    // Valid outcomes:
    // A: approve first (fulfilled), then switch (fulfilled) -> approval revoked (runtime_changed)
    // B: switch first (fulfilled), then approve (rejected) -> no approval created
    if (results[0].status === 'fulfilled' && results[1].status === 'fulfilled') {
      expect(later.scope?.runtimeId).toBe('codex-app-server')
      expect(later.latestApproval?.status).toBe('revoked')
      expect(later.latestApproval?.reason).toBe('runtime_changed')
    } else if (results[0].status === 'rejected' && results[1].status === 'fulfilled') {
      expect(later.scope?.runtimeId).toBe('codex-app-server')
      expect(later.latestApproval).toBeNull()
    } else {
      throw new Error(`Unexpected concurrency outcome: ${JSON.stringify(results.map((r) => r.status))}`)
    }

    // Switching back to original runtime MUST NOT reactivate any old approval
    await manager.update(chat.id, { modelKey: nativeA.key })
    const back = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(back.canBuild).toBe(false)
    if (back.latestApproval) {
      expect(back.latestApproval.status).toBe('revoked')
    }
  })

  it('serializes approve paused at getDocument with a concurrent runtime switch (barrier)', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)

    let enteredGetDoc!: () => void
    const getDocEntered = new Promise<void>((resolve) => { enteredGetDoc = resolve })
    let releaseGetDoc!: () => void
    const getDocGate = new Promise<void>((resolve) => { releaseGetDoc = resolve })

    const origGet = ProposalRepository.prototype.get
    const getSpy = vi.spyOn(ProposalRepository.prototype, 'get').mockImplementation(async function (this: ProposalRepository, chatId: string) {
      if (chatId === chat.id) {
        enteredGetDoc()
        await getDocGate
      }
      return origGet.call(this, chatId)
    })

    try {
      const approvePromise = approveLatest(chat.id, initial)
      await getDocEntered
      const switchPromise = manager.update(chat.id, { modelKey: codex.key })
      releaseGetDoc()

      const [approveRes, switchRes] = await Promise.allSettled([approvePromise, switchPromise])
      expect(approveRes.status).toBe('fulfilled')
      expect(switchRes.status).toBe('fulfilled')

      const later = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
      expect(later.scope?.runtimeId).toBe('codex-app-server')
      expect(later.latestApproval?.status).toBe('revoked')
      expect(later.latestApproval?.reason).toBe('runtime_changed')
      expect(later.canBuild).toBe(false)

      // Switching back must stay revoked and persist across simulated restart
      await manager.update(chat.id, { modelKey: nativeA.key })
      const reloaded = await new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals')).get(chat.id)
      expect(reloaded?.proposal.status).toBe('revoked')
      expect(reloaded?.approvals.at(-1)?.reason).toBe('runtime_changed')
    } finally {
      releaseGetDoc()
      getSpy.mockRestore()
    }
  })

  it('rejects stale-scope approve when runtime switch runs first (reverse concurrency + barrier)', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)

    // First: unbarriered reverse order
    const [switchRes, approveRes] = await Promise.allSettled([
      manager.update(chat.id, { modelKey: codex.key }),
      approveLatest(chat.id, initial)
    ])
    expect(switchRes.status).toBe('fulfilled')
    expect(approveRes.status).toBe('rejected')
    const afterReverse = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(afterReverse.scope?.runtimeId).toBe('codex-app-server')
    expect(afterReverse.latestApproval).toBeNull()
    expect(afterReverse.canBuild).toBe(false)

    // Second: barrier inside revokeUnusedForRuntimeChange so approve collides mid-switch
    const chat2 = createChat(nativeA.key)
    const initial2 = await seedPlan(chat2.id)
    await approveLatest(chat2.id, initial2)
    const approved2 = (await manager.reviewProposal(chat2.id, planDraftPath(chat2.id)))!

    let enteredRevoke!: () => void
    const revokeEntered = new Promise<void>((resolve) => { enteredRevoke = resolve })
    let releaseRevoke!: () => void
    const revokeGate = new Promise<void>((resolve) => { releaseRevoke = resolve })

    const origRevoke = ProposalManager.prototype.revokeUnusedForRuntimeChange
    const revokeSpy = vi.spyOn(ProposalManager.prototype, 'revokeUnusedForRuntimeChange').mockImplementation(async function (this: ProposalManager, ctx, isConsumed) {
      enteredRevoke()
      await revokeGate
      return origRevoke.call(this, ctx, isConsumed)
    })

    try {
      const switch2 = manager.update(chat2.id, { modelKey: codex.key })
      await revokeEntered
      const approve2 = manager.decideProposal(chat2.id, {
        proposal: {
          proposalId: approved2.document.versions[0].proposalId,
          version: approved2.document.versions[0].version,
          contentHash: approved2.document.versions[0].contentHash
        },
        decision: 'approve',
        expectedApprovalId: approved2.latestApproval!.approvalId,
        scope: approved2.scope!
      })
      releaseRevoke()

      const [s2, a2] = await Promise.allSettled([switch2, approve2])
      expect(s2.status).toBe('fulfilled')
      expect(a2.status).toBe('rejected')

      const later2 = (await manager.reviewProposal(chat2.id, planDraftPath(chat2.id)))!
      expect(later2.scope?.runtimeId).toBe('codex-app-server')
      expect(later2.latestApproval?.status).toBe('revoked')
      expect(later2.latestApproval?.reason).toBe('runtime_changed')
      expect(later2.canBuild).toBe(false)
    } finally {
      releaseRevoke()
      revokeSpy.mockRestore()
    }
  })

  it('handles rapid concurrent A -> B -> A switching without resurrecting old approvals', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)
    const a1 = await approveLatest(chat.id, initial)

    const [toB, backA] = await Promise.allSettled([
      manager.update(chat.id, { modelKey: codex.key }),
      manager.update(chat.id, { modelKey: nativeA.key })
    ])
    expect(toB.status).toBe('fulfilled')
    expect(backA.status).toBe('fulfilled')

    const review = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(review.scope?.runtimeId).toBe('galaxy-native')
    expect(review.latestApproval?.status).toBe('revoked')
    expect(review.latestApproval?.reason).toBe('runtime_changed')
    expect(review.canBuild).toBe(false)

    const v1 = review.document.versions[0]
    await expect(manager.send({
      chatId: chat.id,
      text: 'build',
      attachments: [],
      plan: planDraftPath(chat.id),
      proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash, approvalId: a1.approvalId }
    })).rejects.toThrow('approval')

    // Also race approve(A) with B then A
    const chat2 = createChat(nativeA.key)
    const initial2 = await seedPlan(chat2.id)
    await Promise.allSettled([
      approveLatest(chat2.id, initial2),
      manager.update(chat2.id, { modelKey: codex.key }),
      manager.update(chat2.id, { modelKey: nativeA.key })
    ])
    const review2 = (await manager.reviewProposal(chat2.id, planDraftPath(chat2.id)))!
    expect(review2.scope?.runtimeId).toBe('galaxy-native')
    expect(review2.canBuild).toBe(false)
    if (review2.latestApproval) {
      expect(review2.latestApproval.status).toBe('revoked')
      expect(review2.latestApproval.reason).toBe('runtime_changed')
    }
  })

  it('serializes runtime switch and Build concurrently and prevents duplicate task creation', async () => {
    const { nativeA, codex } = modelsBySub()
    const taskRepo = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))

    // Case 1: switch enters first -> Build rejected, 0 tasks created
    const chat1 = createChat(nativeA.key)
    const r1 = await seedPlan(chat1.id)
    const a1 = await approveLatest(chat1.id, r1)
    const v1 = r1.document.versions[0]
    const [s1, b1] = await Promise.allSettled([
      manager.update(chat1.id, { modelKey: codex.key }),
      manager.send({
        chatId: chat1.id,
        text: 'build',
        attachments: [],
        plan: planDraftPath(chat1.id),
        proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash, approvalId: a1.approvalId }
      })
    ])
    expect(s1.status).toBe('fulfilled')
    expect(b1.status).toBe('rejected')
    expect(await taskRepo.list({ chatId: chat1.id })).toHaveLength(0)

    // Case 2: Build enters first (holds active turn) -> switch rejected, modelKey unchanged, exactly 1 task created
    const chat2 = createChat(nativeA.key)
    const r2 = await seedPlan(chat2.id)
    const a2 = await approveLatest(chat2.id, r2)
    const v2 = r2.document.versions[0]
    let releaseNative!: () => void
    const nativeHold = new Promise<void>((resolve) => { releaseNative = resolve })
    let enteredNative!: () => void
    const nativeEntered = new Promise<void>((resolve) => { enteredNative = resolve })
    fixture.runNativeImpl = async () => {
      enteredNative()
      await nativeHold
    }
    try {
      const [b2, b2Dup, s2] = await Promise.allSettled([
        manager.send({
          chatId: chat2.id,
          text: 'build',
          attachments: [],
          plan: planDraftPath(chat2.id),
          proposal: { proposalId: v2.proposalId, version: v2.version, contentHash: v2.contentHash, approvalId: a2.approvalId }
        }),
        manager.send({
          chatId: chat2.id,
          text: 'build',
          attachments: [],
          plan: planDraftPath(chat2.id),
          proposal: { proposalId: v2.proposalId, version: v2.version, contentHash: v2.contentHash, approvalId: a2.approvalId }
        }),
        manager.update(chat2.id, { modelKey: codex.key })
      ])
      expect(b2.status).toBe('fulfilled')
      expect(b2Dup.status).toBe('rejected')
      expect(s2.status).toBe('rejected')
      expect(chat2.modelKey).toBe(nativeA.key)
      expect(await taskRepo.list({ chatId: chat2.id })).toHaveLength(1)

      await nativeEntered
      releaseNative()
      await waitForIdle(chat2.id)
    } finally {
      releaseNative()
      fixture.runNativeImpl = null
    }
  })

  it('allows concurrent repeated switches within the same runtime without revoking approval', async () => {
    const { nativeA, nativeB } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)
    await approveLatest(chat.id, initial)

    const results = await Promise.allSettled([
      manager.update(chat.id, { modelKey: nativeA.key }),
      manager.update(chat.id, { modelKey: nativeB.key }),
      manager.update(chat.id, { modelKey: nativeA.key })
    ])
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true)
    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.latestApproval?.status).toBe('approved')
    expect(after.canBuild).toBe(true)
  })

  it('does not block or affect unrelated chats while one chat holds its lock', async () => {
    const { nativeA, codex } = modelsBySub()
    const chatA = createChat(nativeA.key)
    const chatB = createChat(nativeA.key)
    const planA = await seedPlan(chatA.id)
    await approveLatest(chatA.id, planA)
    const planB = await seedPlan(chatB.id)

    let enteredA!: () => void
    const aEntered = new Promise<void>((resolve) => { enteredA = resolve })
    let releaseA!: () => void
    const aGate = new Promise<void>((resolve) => { releaseA = resolve })

    const origRevoke = ProposalManager.prototype.revokeUnusedForRuntimeChange
    const spy = vi.spyOn(ProposalManager.prototype, 'revokeUnusedForRuntimeChange').mockImplementation(async function (this: ProposalManager, ctx, isConsumed) {
      const resolved = typeof ctx === 'function' ? ctx() : ctx
      if (resolved.chatId === chatA.id) {
        enteredA()
        await aGate
      }
      return origRevoke.call(this, ctx, isConsumed)
    })

    try {
      const updateA = manager.update(chatA.id, { modelKey: codex.key })
      await aEntered

      // chatB must complete immediately even though chatA is paused inside its lock
      const approveB = await approveLatest(chatB.id, planB)
      expect(approveB.status).toBe('approved')
      const reviewB = (await manager.reviewProposal(chatB.id, planDraftPath(chatB.id)))!
      expect(reviewB.canBuild).toBe(true)

      releaseA()
      await updateA
      const reviewA = (await manager.reviewProposal(chatA.id, planDraftPath(chatA.id)))!
      expect(reviewA.latestApproval?.status).toBe('revoked')
      const reviewBAfter = (await manager.reviewProposal(chatB.id, planDraftPath(chatB.id)))!
      expect(reviewBAfter.latestApproval?.status).toBe('approved')
      expect(reviewBAfter.canBuild).toBe(true)
    } finally {
      releaseA()
      spy.mockRestore()
    }
  })

  it('fails closed in manager.update when revocation persistence fails and releases the lock', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    await approveLatest(chat.id, await seedPlan(chat.id))

    const origTx = ProposalRepository.prototype.transaction
    const spy = vi.spyOn(ProposalRepository.prototype, 'transaction').mockImplementation(async function (this: ProposalRepository, chatId: string, operation) {
      if (chatId === chat.id) {
        return origTx.call(this, chatId, (current, _save) => operation(current, async () => {
          throw new Error('simulated disk full')
        }))
      }
      return origTx.call(this, chatId, operation)
    })

    try {
      await expect(manager.update(chat.id, { modelKey: codex.key })).rejects.toThrow('simulated disk full')
      expect(chat.modelKey).toBe(nativeA.key)
    } finally {
      spy.mockRestore()
    }

    // Lock released and original approval remains intact
    const intact = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(intact.scope?.runtimeId).toBe('galaxy-native')
    expect(intact.latestApproval?.status).toBe('approved')
    expect(intact.canBuild).toBe(true)

    // Subsequent switch succeeds normally
    await manager.update(chat.id, { modelKey: codex.key })
    const afterSwitch = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(afterSwitch.scope?.runtimeId).toBe('codex-app-server')
    expect(afterSwitch.latestApproval?.status).toBe('revoked')
    expect(afterSwitch.latestApproval?.reason).toBe('runtime_changed')
  })

  it('releases per-chat lock after errors in decideProposal, update, send and reviseProposalPermission', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const review = await seedPlan(chat.id)
    const v1 = review.document.versions[0]

    // Error in decideProposal (wrong expectedApprovalId)
    await expect(manager.decideProposal(chat.id, {
      proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash },
      decision: 'approve',
      expectedApprovalId: 'stale-id',
      scope: review.scope!
    })).rejects.toThrow()

    // Error in update (unknown model)
    await expect(manager.update(chat.id, { modelKey: 'Unknown:nope' })).rejects.toThrow()

    // Error in send (unapproved build)
    await expect(manager.send({
      chatId: chat.id,
      text: 'build',
      attachments: [],
      plan: planDraftPath(chat.id),
      proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash, approvalId: 'missing' }
    })).rejects.toThrow()

    // Error in reviseProposalPermission (stale hash)
    await expect(manager.reviseProposalPermission(
      chat.id,
      { proposalId: v1.proposalId, version: v1.version, contentHash: '0'.repeat(64) },
      'controlled-edit'
    )).rejects.toThrow()

    // After all failures, subsequent approve and switch work cleanly
    const a1 = await approveLatest(chat.id, review)
    expect(a1.status).toBe('approved')
    await manager.update(chat.id, { modelKey: codex.key })
    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.latestApproval?.status).toBe('revoked')
  })

  it('creates an independent ExecutionTask from a fresh approval after concurrent switch revocation', async () => {
    const { nativeA, codex } = modelsBySub()
    const chat = createChat(nativeA.key)
    const initial = await seedPlan(chat.id)
    const [approveRes, switchRes] = await Promise.allSettled([
      approveLatest(chat.id, initial),
      manager.update(chat.id, { modelKey: codex.key })
    ])
    expect(switchRes.status).toBe('fulfilled')
    const oldApprovalId = approveRes.status === 'fulfilled' ? approveRes.value.approvalId : null

    await manager.update(chat.id, { modelKey: nativeA.key })
    const back = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(back.canBuild).toBe(false)

    const fresh = await approveLatest(chat.id, back)
    if (oldApprovalId) expect(fresh.approvalId).not.toBe(oldApprovalId)

    const taskRepo = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))
    fixture.runNativeImpl = async () => {}
    try {
      const v1 = back.document.versions[0]
      await manager.send({
        chatId: chat.id,
        text: 'build',
        attachments: [],
        plan: planDraftPath(chat.id),
        proposal: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash, approvalId: fresh.approvalId }
      })
      const tasks = await taskRepo.list({ chatId: chat.id })
      expect(tasks).toHaveLength(1)
      expect(tasks[0].proposal.approvalId).toBe(fresh.approvalId)
      expect(tasks[0].runtimeId).toBe('galaxy-native')
      await waitForIdle(chat.id)
    } finally {
      fixture.runNativeImpl = null
    }
  })
})
