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

const fixture = vi.hoisted(() => ({ root: '' }))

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
})
