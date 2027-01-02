import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import type { Chat, SendInput } from '@shared/types'
import type { ProposalReview, ProposalVersion } from '@shared/proposals'
import { AcpAgents } from '@shared/acp-registry'
import { manager } from '../../../src/main/agent/manager'
import { store } from '../../../src/main/store'
import { disposeAllAcp } from '../../../src/main/engines/acp'
import { auditBridgeOperation, bridge } from '../../../src/main/services/bridge'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import { ProposalRepository } from '../../../src/main/omniharness/collaboration/proposalRepository'
import { ProposalManager } from '../../../src/main/omniharness/collaboration/proposalManager'
import { runtimeCapabilityRegistry } from '../../../src/main/omniharness/runtime/capabilityRegistry'
import { experience } from '../../../src/main/omniharness/experience'
import { projectMemory } from '../../../src/main/omniharness/memory'

const fixture = vi.hoisted(() => ({
  root: '', calls: [] as Record<string, unknown>[], prompts: [] as string[], systems: [] as string[],
  pendingWrites: new Set<Promise<void>>(),
  beforeStream: undefined as (() => Promise<void>) | undefined,
  beforeCheckpoint: undefined as (() => Promise<void>) | undefined
}))
vi.mock('../../../src/main/util', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/main/util')>()
  return {
    ...actual, writeJsonAtomic: (...args: Parameters<typeof actual.writeJsonAtomic>) => {
      const pending = actual.writeJsonAtomic(...args)
      fixture.pendingWrites.add(pending)
      void pending.then(() => fixture.pendingWrites.delete(pending), () => fixture.pendingWrites.delete(pending))
      return pending
    }
  }
})
vi.mock('node:os', async (importOriginal) => {
  const os = await importOriginal<typeof import('node:os')>()
  return { ...os, homedir: () => fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-proposal-fixture' }
})
vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))
vi.mock('../../../src/main/agent/prompt', () => ({
  gatherContext: async (session: { cwd(): Promise<string> }) => ({ cwd: await session.cwd(), skills: [] }),
  buildSystemPrompt: () => 'Proposal fixture', acpSystemPrompt: () => 'Proposal fixture',
  restrictedAcpSystemPrompt: () => 'Restricted proposal fixture', inlineMentionsBlock: () => '', runningNowBlock: () => ''
}))
vi.mock('../../../src/main/services/openrouter', async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  generateTitle: async () => 'Proposal fixture',
  streamChat: async (request: {
    messages: { role: string; content: unknown }[]; onText(text: string): void; onToolCall(call: unknown): void
  }) => {
    fixture.prompts.push(String(request.messages.findLast((message) => message.role === 'user')?.content ?? ''))
    fixture.systems.push(String(request.messages.find((message) => message.role === 'system')?.content ?? ''))
    const wait = fixture.beforeStream
    fixture.beforeStream = undefined
    await wait?.()
    const next = fixture.calls.shift()
    if (next) request.onToolCall(next)
    else request.onText('PROPOSAL_FIXTURE_DONE')
    return { content: next ? '' : 'PROPOSAL_FIXTURE_DONE', reasoningDetails: [], toolCalls: next ? [next] : [], finishReason: 'stop', usage: null }
  }
}))
vi.mock('../../../src/main/services/checkpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/main/services/checkpoints')>()
  return {
    ...actual, snapshot: async (...args: Parameters<typeof actual.snapshot>) => {
      const wait = fixture.beforeCheckpoint
      fixture.beforeCheckpoint = undefined
      await wait?.()
      return actual.snapshot(...args)
    }
  }
})

let workspace: string
let calls = 0
beforeAll(async () => {
  fixture.root = await mkdtemp(join(tmpdir(), 'omni-build-'))
  await mkdir(join(fixture.root, 'home'))
  workspace = join(fixture.root, 'project')
  await mkdir(workspace)
  workspace = await realpath(workspace)
  await writeFile(join(workspace, 'fixture.txt'), 'original\n')
  for (const args of [['init', '-q'], ['config', 'user.name', 'Fixture'], ['config', 'user.email', 'fixture@example.invalid'],
    ['add', '.'], ['commit', '-qm', 'base']]) execFileSync('git', args, { cwd: workspace })
  store.init()
  store.projects.push({ id: 'fixture', name: 'Proposal fixture', path: workspace, createdAt: Date.now(), isGit: true })
  manager.connect(() => {}, () => {})
})
afterAll(async () => {
  disposeAllAcp()
  bridge.shutdown()
  store.flushSync()
  await Promise.all([...fixture.pendingWrites])
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

function createChat(): Chat {
  const model = manager.models().find((entry) => entry.subscription === 'Default')!
  return manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'ask', workspace: 'local' })
}

function edit(patch: string) {
  fixture.calls.push({ id: 'edit-' + ++calls, type: 'function', function: { name: 'Edit', arguments: JSON.stringify({ patch }) } })
}

async function idle(chat: Chat) {
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('idle'), { timeout: 10_000 })
}

async function plan(chat: Chat, text = 'Write a plan'): Promise<ProposalReview> {
  edit('*** Begin Patch\n*** Add File: plan.md\n+---\n+name: Fixture\n+---\n+Plan v1\n*** End Patch')
  await manager.send({ chatId: chat.id, text, attachments: [], mode: 'plan' })
  await idle(chat)
  const review = await manager.reviewProposal(chat.id, planDraftPath(chat.id))
  if (!review) throw new Error('Missing proposal')
  return review
}

function latest(review: ProposalReview): ProposalVersion {
  return review.document.versions[review.document.versions.length - 1]
}

async function approve(chat: Chat, review: ProposalReview) {
  const v = latest(review)
  return manager.decideProposal(chat.id, {
    proposal: { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash },
    decision: 'approve', expectedApprovalId: review.latestApproval?.approvalId ?? null, scope: review.scope!
  })
}

function build(chat: Chat, v: ProposalVersion, approvalId: string): SendInput {
  return { chatId: chat.id, text: 'UNAPPROVED RENDERER INSTRUCTIONS', attachments: [], plan: planDraftPath(chat.id),
    proposal: { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash, approvalId } }
}

function gate() {
  let release!: () => void
  let arrived!: () => void
  const blocked = new Promise<void>((resolve) => { arrived = resolve })
  const wait = new Promise<void>((resolve) => { release = resolve })
  return { blocked, release, hook: async () => { arrived(); await wait } }
}

async function tasks(chat: Chat) {
  const result = await manager.execution.listTasks({ chatId: chat.id })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.items
}

async function taskEvents(taskId: string) {
  const result = await manager.execution.listEvents(taskId, { limit: 100 })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.items
}

describe('Plan / Build through actual ChatManager and engines', () => {
  it('projects persisted historical approvals without changing them and searches within the project', async () => {
    const first = createChat()
    const firstReview = await plan(first, 'Experience cobalt search')
    const firstApproval = await approve(first, firstReview)
    await manager.send(build(first, latest(firstReview), firstApproval.approvalId))
    await idle(first)
    const second = createChat()
    const secondReview = await plan(second, 'Experience cobalt search')
    const secondApproval = await approve(second, secondReview)
    await manager.send(build(second, latest(secondReview), secondApproval.approvalId))
    await idle(second)
    const [task] = await tasks(first)
    const repository = manager['governance'].repository
    const before = await repository.get(task.taskId)
    const projection = await experience.projection(task.taskId, await manager.experienceScope(task.taskId))
    expect(projection).toMatchObject({ taskId: task.taskId, approval: { id: firstApproval.approvalId, historical: 'approved', admission: 'consumed' },
      capability: { bound: { runtimeId: 'galaxy-native' } } })
    expect((await experience.estimate(task.taskId, before.executionGeneration)).remaining).toBeNull()
    expect(await experience.estimate(task.taskId, 999)).toMatchObject({ kind: 'unknown', reason: '任务代次已变化。' })
    const page = await experience.search('fixture', { query: 'Experience cobalt', limit: 1 })
    expect(page.items).toHaveLength(1)
    expect(page.nextCursor).not.toBeNull()
    const next = await experience.search('fixture', { query: 'Experience cobalt', limit: 1, cursor: page.nextCursor! })
    expect(next.items[0].id).not.toBe(page.items[0].id)
    store.projects.push({ id: 'experience-other', name: 'Other', path: workspace, createdAt: Date.now(), isGit: true })
    expect((await experience.search('experience-other', { query: 'Experience cobalt' })).items).toEqual([])
    expect(await repository.get(task.taskId)).toEqual(before)
    await manager.decideProposal(first.id, { proposal: latest(firstReview), decision: 'revoke',
      expectedApprovalId: firstApproval.approvalId, scope: firstReview.scope! })
    expect((await experience.projection(task.taskId, await manager.experienceScope(task.taskId))).approval.admission).toBe('revoked')
  })

  it('creates a fresh unapproved cross-runtime handoff only after confirmation', async () => {
    const source = createChat()
    const sourceReview = await plan(source)
    const approval = await approve(source, sourceReview)
    await manager.send(build(source, latest(sourceReview), approval.approvalId))
    await idle(source)
    const [task] = await tasks(source)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
    const target = manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false,
      fast: false, permissionMode: 'ask', workspace: 'worktree' })
    const request = { taskId: task.taskId, targetChatId: target.id, permission: 'read-only' as const, targetTask: '核查目标', expectedResult: '核查报告', memory: [] }
    const repository = manager['governance'].repository
    const originalGet = repository.get.bind(repository)
    for (const status of ['running', 'recovery_required', 'interrupted'] as const) {
      const lookup = vi.spyOn(repository, 'get').mockImplementation(async (id) => {
        const record = await originalGet(id)
        return id === task.taskId ? { ...record, status } : record
      })
      try { await expect(manager.previewHandoff(source.id, request)).rejects.toThrow('尚未安全结束') }
      finally { lookup.mockRestore() }
    }
    store.projects.push({ id: 'handoff-other', name: 'Other', path: workspace, createdAt: Date.now(), isGit: true })
    const other = manager.create({ projectId: 'handoff-other', modelKey: model.key, effort: null, ultra: false,
      fast: false, permissionMode: 'ask', workspace: 'worktree' })
    await expect(manager.previewHandoff(source.id, { ...request, targetChatId: other.id })).rejects.toThrow()
    const cancelled = await manager.previewHandoff(source.id, request)
    manager.cancelHandoff(source.id, cancelled.token)
    await expect(manager.confirmHandoff(source.id, cancelled.token)).rejects.toThrow()
    expect(await manager.reviewProposal(target.id, planDraftPath(target.id))).toBeNull()
    expect(await tasks(target)).toHaveLength(0)
    const preview = await manager.previewHandoff(source.id, request)
    const result = await manager.confirmHandoff(source.id, preview.token)
    const review = (await manager.reviewProposal(target.id, result.planPath))!
    const frozen = latest(review).content
    const marker = '\n\n## 交接来源与待核对事项\n'
    const evidence = JSON.parse(frozen.slice(frozen.lastIndexOf(marker) + marker.length))
    expect(evidence.source).not.toHaveProperty('workspace')
    expect(evidence.target.workspace).toBe('worktree (prepared at Build)')
    expect(evidence.target.configuration).toBe(preview.brief.target.configuration)
    expect(preview.brief.target.workspace).toContain(workspace)
    expect(review.document.proposal.proposalId).not.toBe(approval.proposalId)
    expect(review.latestApproval).toBeNull()
    expect(review.canBuild).toBe(false)
    await expect(manager.send(build(target, latest(review), approval.approvalId))).rejects.toThrow()
    expect(await tasks(target)).toHaveLength(0)
    const newApproval = await approve(target, review)
    expect(newApproval.approvalId).not.toBe(approval.approvalId)
    expect((await manager.getProposalReviewState(target.id)).buildBlocker).not.toBe('approval-consumed')
    expect(await tasks(target)).toHaveLength(0)
    const proposals = new ProposalManager(new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals')))
    const v = latest(review)
    const context = { chatId: target.id, projectId: target.projectId, scope: review.scope!, knownProposalId: v.proposalId }
    const requestRef = { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash, approvalId: newApproval.approvalId }
    const created = await proposals.withApproved(context, requestRef, (entry) =>
      manager['governance'].createTask(entry.binding, runtimeCapabilityRegistry.observe('opencode-acp')))
    expect(created).toMatchObject({ chatId: target.id, runtimeId: 'opencode-acp', status: 'created', proposal: { approvalId: newApproval.approvalId } })
    expect(created.taskId).not.toBe(task.taskId)
    await expect(manager.confirmHandoff(source.id, preview.token)).rejects.toThrow()
  })

  it('prepares a blank restricted workspace explicitly and rejects changed identity or revoked memory', async () => {
    const source = createChat()
    const sourceReview = await plan(source, 'Review the fixture file')
    const approval = await approve(source, sourceReview)
    await manager.send(build(source, latest(sourceReview), approval.approvalId))
    await idle(source)
    const [task] = await tasks(source)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
    const target = manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false,
      fast: false, permissionMode: 'ask', workspace: 'worktree' })
    const edit = await projectMemory.prepare('fixture', source.id, { action: 'add', content: 'Check the fixture file.' })
    await projectMemory.confirm('fixture', source.id, edit.token)
    const memory = (await projectMemory.view('fixture')).entries.at(-1)!
    const request = { taskId: task.taskId, targetChatId: target.id, permission: 'read-only' as const, targetTask: '核查目标', expectedResult: '核查报告', memory: [{ id: memory.id, revision: memory.revision }] }
    expect((await manager.handoffTargets(source.id)).find((t) => t.chatId === target.id)?.needsWorkspacePreparation).toBe(true)
    await expect(manager.previewHandoff(source.id, request)).rejects.toThrow()
    await expect(manager.prepareHandoffWorkspace(source.id, request)).rejects.toThrow()
    expect(target.worktree).toBeNull()
    await projectMemory.sharing('fixture', 'opencode-acp', true)
    await expect(manager.prepareHandoffWorkspace(source.id, { ...request, memory: [{ ...request.memory[0], revision: 999 }] })).rejects.toThrow()
    expect(target.worktree).toBeNull()
    const preparations = await Promise.allSettled([
      manager.prepareHandoffWorkspace(source.id, request), manager.prepareHandoffWorkspace(source.id, request)
    ])
    expect(preparations.map((p) => p.status)).toEqual(['fulfilled', 'rejected'])
    const worktree = target.worktree!
    expect(worktree.restricted).toBeDefined()
    expect(manager['session'](target.id).doc.items).toHaveLength(0)
    const original = await readFile(join(workspace, 'fixture.txt'), 'utf8')
    try {
      await writeFile(join(workspace, 'fixture.txt'), 'uncommitted source content\n')
      expect(await readFile(join(worktree.path, 'fixture.txt'), 'utf8')).not.toBe('uncommitted source content\n')
      const preview = await manager.previewHandoff(source.id, request)
      expect(preview.brief.context).toContain('Re-read the relevant files in your target workspace')
      expect(preview.brief.context).toContain('Uncommitted changes may not have been copied or synchronized')
      expect(preview.brief.memory[0].content).toBe(memory.content)
      execFileSync('git', ['switch', '--detach'], { cwd: worktree.path, stdio: 'pipe' })
      await expect(manager.confirmHandoff(source.id, preview.token)).rejects.toThrow()
      await expect(manager.memoryRecipient(target.id)).rejects.toThrow()
      execFileSync('git', ['switch', worktree.branch], { cwd: worktree.path, stdio: 'pipe' })
      const valid = await manager.previewHandoff(source.id, request)
      await manager.confirmHandoff(source.id, valid.token)
      const recipient = await manager.memoryRecipient(target.id)
      const required = [{ ...request.memory[0], digest: createHash('sha256').update(memory.content).digest('hex') }]
      const send = vi.fn(async (text: string) => text)
      execFileSync('git', ['switch', '--detach'], { cwd: worktree.path, stdio: 'pipe' })
      await expect(projectMemory.dispatch(recipient, 'turn', null, null, send, async () => {
        try { await manager.memoryRecipient(target.id); return true } catch { return false }
      }, required)).rejects.toThrow()
      expect(send).not.toHaveBeenCalled()
      execFileSync('git', ['switch', worktree.branch], { cwd: worktree.path, stdio: 'pipe' })
      await projectMemory.revoke('fixture', target.id, 'opencode-acp')
      await expect(projectMemory.dispatch(recipient, 'turn', null, null, send, async () => true, required)).rejects.toThrow()
      expect(send).not.toHaveBeenCalled()
    } finally { await writeFile(join(workspace, 'fixture.txt'), original) }
  })

  it('attaches only explicitly shared project memory to the next Native turn', async () => {
    const chat = createChat()
    const edit = await projectMemory.prepare('fixture', chat.id, { action: 'add', content: 'Use the fixture formatter.' })
    await projectMemory.confirm('fixture', chat.id, edit.token)
    const item = (await projectMemory.view('fixture')).entries.at(-1)!
    const target = await manager.memoryGrantRecipient(chat.id)
    await projectMemory.sharing('fixture', 'galaxy-native', true)
    await projectMemory.grant(target, [{ id: item.id, revision: item.revision }])
    await manager.send({ chatId: chat.id, text: 'First turn', attachments: [] })
    await idle(chat)
    expect(fixture.systems.at(-1)).toContain(item.content)
    await manager.send({ chatId: chat.id, text: 'Second turn', attachments: [] })
    await idle(chat)
    expect(fixture.systems.at(-1)).not.toContain(item.content)
    expect((await projectMemory.view('fixture')).audits.at(-1)).toMatchObject({
      recipient: { projectId: 'fixture', chatId: chat.id, runtimeId: 'galaxy-native' }, state: 'attached'
    })
  })
  it('captures a Native Plan and admits only the approved frozen full content', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const v1 = latest(review)
    expect(review.document.proposal.status).toBe('awaiting-approval')
    expect(v1.createdByRuntime).toBe('galaxy-native')
    expect(v1.content).toContain('name: Fixture')
    expect(chat.proposalId).toBe(v1.proposalId)
    const before = fixture.prompts.length
    await expect(manager.send({ chatId: chat.id, text: 'Build', attachments: [], plan: planDraftPath(chat.id) })).rejects.toThrow('exact approved')
    await expect(manager.send(build(chat, v1, 'fake'))).rejects.toThrow('active approval')
    await expect(manager.send({ chatId: chat.id, text: 'Build without version', attachments: [] })).rejects.toThrow('versioned proposal')
    expect(fixture.prompts).toHaveLength(before)
    const a1 = await approve(chat, review)
    await manager.send(build(chat, v1, a1.approvalId))
    await idle(chat)
    expect(fixture.prompts.at(-1)).toContain(v1.content)
    expect(fixture.prompts.at(-1)).not.toContain('UNAPPROVED RENDERER')
    const item = manager.items(chat.id).findLast((entry) => entry.kind === 'user')
    expect(item?.kind === 'user' && item.proposal).toMatchObject({ proposalId: v1.proposalId, version: 1, contentHash: v1.contentHash, approvalId: a1.approvalId })
  })

  it('binds an actual Native edit to a task and stores separate evidence, while preventing duplicate Build', async () => {
    const chat = createChat()
    const initial = await plan(chat)
    const review = (await manager.reviseProposalPermission(chat.id, latest(initial), 'controlled-edit'))!
    const approved = await approve(chat, review)
    edit('*** Begin Patch\n*** Add File: governed-edit.txt\n+approved bytes\n*** End Patch')
    await manager.send(build(chat, latest(review), approved.approvalId))
    await vi.waitFor(() => expect(chat.status).toBe('awaiting'))
    const [task] = await tasks(chat)
    expect(task).toMatchObject({ status: 'running', runtimeId: 'galaxy-native', proposalVersion: 2 })
    const decision = manager.items(chat.id).findLast((item) => item.kind === 'tool' && item.approval)
    if (decision?.kind !== 'tool' || !decision.approval) throw new Error('Missing host approval')
    manager.approve(chat.id, decision.approval.id, 'allow')
    await idle(chat)
    expect(await readFile(join(workspace, 'governed-edit.txt'), 'utf8')).toContain('approved bytes')
    expect((await tasks(chat))[0]).toMatchObject({ taskId: task.taskId, status: 'completed' })
    expect(await manager.execution.getTask(task.taskId)).toMatchObject({ ok: true, data: {
      approvalId: approved.approvalId, proposalContentHash: latest(review).contentHash, runtimeSessionId: expect.any(String),
      workspaceId: expect.any(String), baseCommit: expect.any(String)
    } })
    const events = await taskEvents(task.taskId)
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ eventType: 'AgentActivity', source: 'native-agent', operation: 'tool.Edit', status: 'requested' }),
      expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'allowed' }),
      expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'completed' }),
      expect.objectContaining({ eventType: 'WorkspaceChangeEvent', filePath: 'governed-edit.txt', status: 'changed' })
    ]))
    await expect(manager.send(build(chat, latest(review), approved.approvalId))).rejects.toThrow('already has')
    const again = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(again.canBuild).toBe(false)
    const second = await approve(chat, again)
    await manager.send(build(chat, latest(again), second.approvalId))
    await idle(chat)
    expect(new Set((await tasks(chat)).map(({ taskId }) => taskId)).size).toBe(2)
  })

  it('reads Git changes and files from the persisted task workspace after another task starts', async () => {
    const other = await mkdtemp(join(fixture.root, 'other-project-'))
    await writeFile(join(other, 'fixture.txt'), 'other workspace\n')
    store.projects.push({ id: 'other', name: 'Other', path: other, createdAt: Date.now(), isGit: false })
    const first = createChat()
    const firstPlan = await plan(first)
    const firstApproval = await approve(first, firstPlan)
    await manager.send(build(first, latest(firstPlan), firstApproval.approvalId))
    await idle(first)
    const [task] = await tasks(first)

    const second = manager.create({ projectId: 'other', modelKey: first.modelKey, effort: null, ultra: false, fast: false,
      permissionMode: 'ask', workspace: 'local' })
    const secondPlan = await plan(second)
    const secondApproval = await approve(second, secondPlan)
    await manager.send(build(second, latest(secondPlan), secondApproval.approvalId))
    await idle(second)

    try {
      await writeFile(join(workspace, 'fixture.txt'), 'only in the first workspace\n')
      await writeFile(join(workspace, 'task-review-untracked.txt'), 'untracked review evidence\n')
      await symlink(join(other, 'fixture.txt'), join(workspace, 'linked.txt'))
      const diff = await manager.execution.reviewWorkspace(task.taskId)
      expect(diff).toMatchObject({ ok: true, data: {
        worktreePath: workspace, isRepo: true, diffs: expect.arrayContaining([
          expect.objectContaining({ path: join(workspace, 'fixture.txt'), gitSource: 'tracked', patch: expect.stringContaining('only in the first workspace') }),
          expect.objectContaining({ path: join(workspace, 'task-review-untracked.txt'), gitSource: 'untracked', patch: expect.stringContaining('untracked review evidence') })
        ])
      } })
      if (diff.ok) expect(diff.data.diffs.some((entry) => entry.path === join(workspace, 'linked.txt'))).toBe(false)
      const file = await manager.execution.resolveWorkspaceFile(task.taskId, 'fixture.txt')
      expect(file).toEqual({ ok: true, data: join(workspace, 'fixture.txt') })
      await expect(manager.execution.resolveWorkspaceFile(task.taskId, 'linked.txt')).resolves.toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
      await expect(manager.execution.resolveWorkspaceFile(task.taskId, '../other.txt')).resolves.toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
      const moved = workspace + '-moved'
      await rename(workspace, moved)
      try {
        await mkdir(workspace)
        await expect(manager.execution.reviewWorkspace(task.taskId)).resolves.toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
        await expect(manager.execution.resolveWorkspaceFile(task.taskId, 'fixture.txt')).resolves.toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
      } finally {
        await rm(workspace, { recursive: true })
        await rename(moved, workspace)
      }
    } finally {
      await rm(join(workspace, 'linked.txt'), { force: true })
      await writeFile(join(workspace, 'fixture.txt'), 'original\n')
    }
  })

  it('cancels a queued task through the typed API without making a runtime call', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const approved = await approve(chat, review)
    const stream = gate()
    fixture.beforeStream = stream.hook
    await manager.send({ chatId: chat.id, text: 'Read-only blocker', attachments: [], mode: 'ask' })
    await stream.blocked
    const before = fixture.prompts.length
    try {
      await manager.send(build(chat, latest(review), approved.approvalId))
      const [task] = await tasks(chat)
      expect(task.status).toBe('queued')
      expect(await manager.execution.cancelTask(task.taskId)).toMatchObject({ ok: true, data: {
        status: 'cancelled', startedAt: null, executionGeneration: expect.any(Number)
      } })
      expect(chat.queued).toEqual([])
    } finally { stream.release() }
    await idle(chat)
    expect(fixture.prompts).toHaveLength(before)
  })

  it('rejects a waiting tool when the approved draft changes before the host operation', async () => {
    const chat = createChat()
    const initial = await plan(chat)
    const review = (await manager.reviseProposalPermission(chat.id, latest(initial), 'controlled-edit'))!
    const approved = await approve(chat, review)
    edit('*** Begin Patch\n*** Add File: stale-operation.txt\n+should never appear\n*** End Patch')
    await manager.send(build(chat, latest(review), approved.approvalId))
    await vi.waitFor(() => expect(chat.status).toBe('awaiting'))
    const decision = manager.items(chat.id).findLast((item) => item.kind === 'tool' && item.approval)
    if (decision?.kind !== 'tool' || !decision.approval) throw new Error('Missing host approval')
    await writeFile(planDraftPath(chat.id), 'Draft revised while tool is waiting')
    manager.approve(chat.id, decision.approval.id, 'allow')
    await idle(chat)
    await expect(readFile(join(workspace, 'stale-operation.txt'))).rejects.toThrow('ENOENT')
    const [task] = await tasks(chat)
    expect(task.status).toBe('cancelled')
    expect(await taskEvents(task.taskId)).toEqual(expect.arrayContaining([
      expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'denied', metadata: expect.objectContaining({ reason: 'task-authorization' }) })
    ]))
  })

  it('creates a new full version through an actual Native Plan correction and rejects the old approval', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const v1 = latest(review)
    const a1 = await approve(chat, review)
    edit('*** Begin Patch\n*** Update File: plan.md\n@@\n-Plan v1\n+Plan v2 with a corrected goal\n*** End Patch')
    await manager.send({ chatId: chat.id, text: 'Correct the goal', attachments: [], mode: 'plan' })
    await idle(chat)
    const next = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(next.document.versions).toHaveLength(2)
    expect(next.document.versions[v1.version - 1]).toEqual(v1)
    expect(latest(next)).toMatchObject({ version: 2, parentVersion: 1 })
    expect(next.document.approvals.at(-1)?.status).toBe('superseded')
    await expect(manager.send(build(chat, v1, a1.approvalId))).rejects.toThrow('stale')
    await expect(manager.send(build(chat, latest(next), a1.approvalId))).rejects.toThrow('active approval')
    expect(next.canBuild).toBe(false)
  })

  it('serializes two correction submissions and exposes the generated frozen v2 summary through Main Preview', async () => {
    const chat = createChat()
    const initial = await plan(chat, '原始目标：保留现有问候文案，只调整标题')
    const v1 = latest(initial)
    const v1Text = v1.content
    const v1Hash = v1.contentHash
    edit('*** Begin Patch\n*** Update File: plan.md\n@@\n-Plan v1\n+## 任务目标\n+保留现有问候文案，只调整标题\n+\n+## 预期结果\n+标题更新，原文案不变\n+\n+## 主要步骤\n+- 修改标题\n+\n+## 预计文件或模块\n+- 未知：尚未确认\n+\n+## 技术假设\n+- 沿用现有组件\n+\n+## 不确定性\n+- 未知\n+\n+## 前次理解错误\n+此前误以为需要重写问候文案\n+\n+## 纠错类别\n+misunderstanding\n*** End Patch')
    const request = { chatId: chat.id, expected: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash }, category: 'misunderstanding' as const, text: '我只要求改标题，不要重写问候文案。' }
    const accepted = await Promise.allSettled([manager.reviseProposal(request), manager.reviseProposal(request)])
    expect(accepted.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    await idle(chat)
    const state = await manager.getProposalReviewState(chat.id)
    const v2ref = state.latest!.ref
    const preview = await manager.getProposalPreview(chat.id, v2ref)
    expect(preview?.summary).toMatchObject({ previousMisunderstanding: '此前误以为需要重写问候文案', correctionCategory: 'misunderstanding', expectedOutcome: '标题更新，原文案不变' })
    const stored = await new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals')).get(chat.id)
    expect(stored?.versions[0].content).toBe(v1Text)
    expect(stored?.versions[0].contentHash).toBe(v1Hash)
    expect(stored?.versions).toHaveLength(2)
    await expect(manager.send(build(chat, stored!.versions[1], 'unapproved-v2'))).rejects.toThrow()
    await expect(manager.send(build(chat, stored!.versions[1], 'old-approval'))).rejects.toThrow()
  })

  it('rejects stale refs and draft changes before a correction turn starts', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const v1 = latest(review)
    const base = { chatId: chat.id, expected: { proposalId: v1.proposalId, version: v1.version, contentHash: v1.contentHash }, category: 'missing-requirement' as const, text: '保留快捷键行为。' }
    await expect(manager.reviseProposal({ ...base, expected: { ...base.expected, contentHash: '0'.repeat(64) } })).rejects.toThrow(/stale/i)
    await writeFile(planDraftPath(chat.id), `${v1.content}\nunsaved drift`)
    await expect(manager.reviseProposal(base)).rejects.toThrow(/draft changed/i)
    expect(chat.status).toBe('idle')
  })

  it('does not restore an old approval when correction generation fails or is cancelled', async () => {
    const failedChat = createChat()
    const failedPlan = await plan(failedChat)
    const failedV1 = latest(failedPlan)
    const failedApproval = await approve(failedChat, failedPlan)
    await manager.reviseProposal({ chatId: failedChat.id, expected: failedV1, category: 'goal-mismatch', text: '目标应保留原布局。' })
    await idle(failedChat)
    const afterFailure = (await manager.reviewProposal(failedChat.id, planDraftPath(failedChat.id)))!
    expect(afterFailure.document.versions).toHaveLength(1)
    expect(afterFailure.latestApproval?.status).toBe('revoked')
    await expect(manager.send(build(failedChat, failedV1, failedApproval.approvalId))).rejects.toThrow()

    const cancelledChat = createChat()
    const cancelledPlan = await plan(cancelledChat)
    const cancelledV1 = latest(cancelledPlan)
    await approve(cancelledChat, cancelledPlan)
    const blocked = gate()
    fixture.beforeStream = blocked.hook
    await manager.reviseProposal({ chatId: cancelledChat.id, expected: cancelledV1, category: 'outcome-change', text: '结果应保留分页行为。' })
    await blocked.blocked
    await manager.stop(cancelledChat.id)
    blocked.release()
    await idle(cancelledChat)
    const afterCancel = (await manager.reviewProposal(cancelledChat.id, planDraftPath(cancelledChat.id)))!
    expect(afterCancel.document.versions).toHaveLength(1)
    expect(afterCancel.latestApproval?.status).toBe('revoked')
    await expect(manager.send(build(cancelledChat, cancelledV1, afterCancel.latestApproval!.approvalId))).rejects.toThrow()
  })

  it('revalidates after worktree/checkpoint preparation and refuses draft mutation before engine startup', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const a1 = await approve(chat, review)
    const before = fixture.prompts.length
    const checkpoint = gate()
    fixture.beforeCheckpoint = checkpoint.hook
    await manager.send(build(chat, latest(review), a1.approvalId))
    await checkpoint.blocked
    await writeFile(planDraftPath(chat.id), 'Changed after the approved Build request')
    checkpoint.release()
    await vi.waitFor(() => expect(chat.status).toBe('error'))
    expect(chat.error).toContain('changed after review')
    expect(fixture.prompts).toHaveLength(before)
  })

  it('checks queued approval again after a new draft is captured', async () => {
    const chat = createChat()
    const review = await plan(chat)
    const a1 = await approve(chat, review)
    const stream = gate()
    fixture.beforeStream = stream.hook
    await manager.send({ chatId: chat.id, text: 'Read-only question', attachments: [], mode: 'ask' })
    await stream.blocked
    await manager.send(build(chat, latest(review), a1.approvalId))
    expect(chat.queued).toHaveLength(1)
    const before = fixture.prompts.length
    await writeFile(planDraftPath(chat.id), 'New draft while the request is queued')
    stream.release()
    await vi.waitFor(() => expect(chat.status).toBe('error'))
    expect(chat.error).toContain('stale')
    expect(fixture.prompts).toHaveLength(before)
  })

  it('revokes a running Build while its Native write is awaiting operation approval', async () => {
    const chat = createChat()
    const initial = await plan(chat)
    const review = (await manager.reviseProposalPermission(chat.id, latest(initial), 'controlled-edit'))!
    const v = latest(review)
    const a1 = await approve(chat, review)
    edit('*** Begin Patch\n*** Add File: revoked.txt\n+should not exist\n*** End Patch')
    await manager.send(build(chat, v, a1.approvalId))
    await vi.waitFor(() => expect(chat.status).toBe('awaiting'))
    await manager.decideProposal(chat.id, {
      proposal: { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash },
      decision: 'revoke', expectedApprovalId: a1.approvalId, scope: a1.approvalScope
    })
    await idle(chat)
    await expect(readFile(join(workspace, 'revoked.txt'))).rejects.toThrow()
    const [cancelled] = await tasks(chat)
    expect(cancelled.status).toBe('cancelled')
    expect(await manager.execution.getTask(cancelled.taskId)).toMatchObject({ ok: true, data: { executionGeneration: 3 } })
    await expect(manager.send(build(chat, v, a1.approvalId))).rejects.toThrow('active approval')
  })

  it('captures a reviewed manual revision during an active Build, cancels the old authorization and preserves the old content', async () => {
    const chat = createChat()
    const initial = await plan(chat)
    const review = (await manager.reviseProposalPermission(chat.id, latest(initial), 'controlled-edit'))!
    const v1 = latest(review)
    const a1 = await approve(chat, review)
    edit('*** Begin Patch\n*** Add File: superseded.txt\n+should not exist\n*** End Patch')
    await manager.send(build(chat, v1, a1.approvalId))
    await vi.waitFor(() => expect(chat.status).toBe('awaiting'))
    await writeFile(planDraftPath(chat.id), 'Corrected while running\n')
    const next = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(next.document.versions[v1.version - 1]).toEqual(v1)
    expect(next.document.proposal.latestVersion).toBe(3)
    expect(next.document.proposal.status).toBe('awaiting-approval')
    expect(next.document.approvals.at(-1)?.status).toBe('superseded')
    await idle(chat)
    await expect(readFile(join(workspace, 'superseded.txt'))).rejects.toThrow()
    await expect(manager.send(build(chat, latest(next), a1.approvalId))).rejects.toThrow('active approval')
  })

  it('rejects an old chat raw Plan path but allows explicit legacy import, and protects corrupt history', async () => {
    const chat = createChat()
    const path = planDraftPath(chat.id)
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, 'Legacy complete proposal\n')
    await expect(manager.send({ chatId: chat.id, text: 'Legacy build', attachments: [], plan: path })).rejects.toThrow()
    const other = createChat()
    await expect(manager.reviewProposal(other.id, path)).rejects.toThrow('belong')
    const review = (await manager.reviewProposal(chat.id, path))!
    const a1 = await approve(chat, review)
    expect(latest(review).createdByRuntime).toBe('legacy')
    const repository = new ProposalRepository(join(store.dataDir, 'omniharness', 'proposals'))
    const file = repository.file(chat.id)
    const data = JSON.parse(await readFile(file, 'utf8'))
    data.versions[0].content = 'tampered'
    await writeFile(file, JSON.stringify(data))
    await expect(manager.send(build(chat, latest(review), a1.approvalId))).rejects.toThrow('corrupt')
  })

  it('does not inherit Build authorization through a fork or side chat with proposal context', async () => {
    const chat = createChat()
    const review = await plan(chat)
    await approve(chat, review)
    const fork = manager.fork(chat.id)
    const side = manager.create({ projectId: chat.projectId, modelKey: chat.modelKey, effort: null, ultra: false,
      fast: false, permissionMode: 'ask', workspace: 'local', side: true, parentChatId: chat.id })
    expect(fork.requiresOwnProposal).toBe(true)
    expect(side.requiresOwnProposal).toBe(true)
    const before = fixture.prompts.length
    for (const other of [fork, side]) {
      await expect(manager.send({ chatId: other.id, text: 'Continue approved work', attachments: [] })).rejects.toThrow('versioned proposal')
    }
    expect(fixture.prompts).toHaveLength(before)
    const own = await plan(fork)
    expect(own.document.proposal.proposalId).not.toBe(review.document.proposal.proposalId)
    expect(own.canBuild).toBe(false)
  })

  it.runIf(process.platform === 'darwin')('delivers an independently approved handoff and selected memory to the restricted ACP fixture', async () => {
    const source = createChat()
    const sourceReview = await plan(source, 'Review the fixture file before continuing')
    const sourceApproval = await approve(source, sourceReview)
    await manager.send(build(source, latest(sourceReview), sourceApproval.approvalId))
    await idle(source)
    const [sourceTask] = await tasks(source)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const args = agent.Args
    const binary = store.settings.accounts.opencode.binaryPath
    const original = await readFile(join(workspace, 'fixture.txt'), 'utf8')
    agent.Args = ['-e', `
      const rl = require('node:readline').createInterface({input:process.stdin})
      const send = m => process.stdout.write(JSON.stringify({jsonrpc:'2.0',...m})+'\\n')
      let cwd
      rl.on('line',line=>{
        const m=JSON.parse(line)
        if(m.method==='initialize') send({id:m.id,result:{protocolVersion:1,agentCapabilities:{mcpCapabilities:{http:true}}}})
        if(m.method==='session/new'){cwd=m.params.cwd;send({id:m.id,result:{sessionId:'handoff-fixture'}})}
        if(m.method==='session/prompt'){
          send({method:'session/update',params:{sessionId:'handoff-fixture',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({cwd,prompt:m.params.prompt})}}}})
          send({id:m.id,result:{stopReason:'end_turn'}})
        }
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    try {
      const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
      const target = manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false,
        fast: false, permissionMode: 'ask', workspace: 'worktree' })
      const edit = await projectMemory.prepare('fixture', source.id, { action: 'add', content: 'HANDOFF_MEMORY_FIXTURE_MARKER' })
      await projectMemory.confirm('fixture', source.id, edit.token)
      const memory = (await projectMemory.view('fixture')).entries.at(-1)!
      await projectMemory.sharing('fixture', 'opencode-acp', true)
      const request = { taskId: sourceTask.taskId, targetChatId: target.id, permission: 'read-only' as const, targetTask: '核查目标', expectedResult: '核查报告', memory: [{ id: memory.id, revision: memory.revision }] }
      await writeFile(join(workspace, 'fixture.txt'), 'uncommitted source content for handoff\n')
      await manager.prepareHandoffWorkspace(source.id, request)
      const tree = target.worktree!
      expect(await readFile(join(tree.path, 'fixture.txt'), 'utf8')).toBe(original)
      const preview = await manager.previewHandoff(source.id, request)
      const handoff = await manager.confirmHandoff(source.id, preview.token)
      const review = (await manager.reviewProposal(target.id, handoff.planPath))!
      expect(review.latestApproval).toBeNull()
      expect(latest(review).proposalId).not.toBe(sourceApproval.proposalId)
      const frozen = latest(review).content
      const marker = '\n\n## 交接来源与待核对事项\n'
      const evidence = JSON.parse(frozen.slice(frozen.lastIndexOf(marker) + marker.length))
      expect(evidence.source).not.toHaveProperty('workspace')
      expect(evidence.instructions).toContain('OpenCode (opencode-acp)')
      await expect(manager.send(build(target, latest(review), sourceApproval.approvalId))).rejects.toThrow()
      expect(await tasks(target)).toHaveLength(0)
      const approval = await approve(target, review)
      expect(approval.approvalId).not.toBe(sourceApproval.approvalId)
      await manager.send(build(target, latest(review), approval.approvalId))
      await idle(target)
      const [task] = await tasks(target)
      expect(task).toMatchObject({ status: 'completed', runtimeId: 'opencode-acp' })
      expect((await manager['governance'].repository.get(task.taskId)).proposal.approvalId).toBe(approval.approvalId)
      const output = manager.items(target.id).findLast((entry) => entry.kind === 'assistant')
      if (output?.kind !== 'assistant') throw new Error('Missing ACP response')
      const reported = JSON.parse(output.text) as { cwd: string; prompt: { text: string }[] }
      expect(reported.cwd).toBe(tree.path)
      expect(reported.prompt[0].text).toContain('HANDOFF_MEMORY_FIXTURE_MARKER')
      const prompt = reported.prompt.map((part) => part.text).join('\n')
      expect(prompt).not.toContain('Follow this frozen complete proposal')
      expect(prompt).toContain(frozen)
      expect(prompt).toContain('OpenCode (opencode-acp) is the current target Runtime.')
      expect(prompt).toContain('Current target task: 核查目标')
      expect(prompt).toContain('Expected result: 核查报告')
      expect(prompt).toContain('Approved permission: read-only')
      expect(prompt).toContain('The source proposal is historical context. Only the current target task and expected result define this execution.')
      expect(prompt).toContain('Do not use shell or external tools.')
      expect(prompt).toContain('Do not read the source workspace or external directories')
      expect(prompt).toContain('For read-only tasks, never modify files')
      expect((await projectMemory.view('fixture')).audits.at(-1)).toMatchObject({ state: 'attached', taskId: task.taskId,
        recipient: { chatId: target.id, runtimeId: 'opencode-acp' }, entries: [{ id: memory.id, revision: memory.revision }] })
    } finally {
      disposeAllAcp()
      agent.Args = args
      store.settings.accounts.opencode.binaryPath = binary
      await writeFile(join(workspace, 'fixture.txt'), original)
    }
  }, 15_000)

  it.runIf(process.platform === 'darwin')('allows unrelated Native work without a proposal, and enforces Restricted ACP for an approved Build', async () => {
    const ordinary = createChat()
    await manager.send({ chatId: ordinary.id, text: 'Ordinary work', attachments: [] })
    await idle(ordinary)
    const chat = createChat()
    const review = await plan(chat)
    const nativeApproval = await approve(chat, review)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const args = agent.Args
    const binary = store.settings.accounts.opencode.binaryPath
    agent.Args = ['-e', `
      const rl = require('node:readline').createInterface({input:process.stdin})
      const send=m=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...m})+'\\n')
      let init, cwd
      rl.on('line',line=>{
        const m=JSON.parse(line)
        if(m.method==='initialize'){init=m.params.clientCapabilities;send({id:m.id,result:{protocolVersion:1,agentCapabilities:{mcpCapabilities:{http:true}}}})}
        if(m.method==='session/new'){cwd=m.params.cwd;send({id:m.id,result:{sessionId:'fixture'}})}
        if(m.method==='session/prompt'){
          send({method:'session/update',params:{sessionId:'fixture',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({init,cwd,prompt:m.params.prompt[0].text})}}}})
          send({id:m.id,result:{stopReason:'end_turn'}})
        }
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    try {
      const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
      await manager.update(chat.id, { modelKey: model.key })
      await expect(manager.send(build(chat, latest(review), nativeApproval.approvalId))).rejects.toThrow('approval')
      const acpReview = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
      const acpApproval = await approve(chat, acpReview)
      await manager.send(build(chat, latest(acpReview), acpApproval.approvalId))
      await idle(chat)
      expect(chat.worktree?.restricted?.runtimeId).toBe('opencode-acp')
      const output = manager.items(chat.id).findLast((entry) => entry.kind === 'assistant')
      if (output?.kind !== 'assistant') throw new Error('Missing ACP response')
      const reported = JSON.parse(output.text)
      expect(reported.init.fs.writeTextFile).toBe(false)
      expect(reported.cwd).toBe(chat.worktree!.path)
      expect(reported.prompt).toContain(latest(acpReview).content)
      expect(reported.prompt).not.toContain('UNAPPROVED RENDERER')
      expect(reported.cwd).not.toBe(workspace)
      const item = manager.items(chat.id).findLast((entry) => entry.kind === 'user')
      expect(item?.kind === 'user' && item.proposal?.executionWorktreeId).toBe(chat.worktree!.restricted!.workspaceId)
      await expect(manager.send({ chatId: chat.id, text: 'Plan again', attachments: [], mode: 'plan' })).rejects.toThrow('Galaxy Native')
    } finally {
      disposeAllAcp()
      agent.Args = args
      store.settings.accounts.opencode.binaryPath = binary
    }
  }, 15_000)
  it.runIf(process.platform === 'darwin')('revokes a governed ACP Bridge connection and records uncertainty after a cancellation timeout', async () => {
    const chat = createChat()
    await plan(chat)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const originalArgs = agent.Args
    const originalBinary = store.settings.accounts.opencode.binaryPath
    agent.Args = ['-e', `
      const fs = require('node:fs')
      const rl = require('node:readline').createInterface({input: process.stdin})
      const reply = (data) => process.stdout.write(JSON.stringify({jsonrpc:'2.0', ...data}) + '\\n')
      let bridge
      rl.on('line', (line) => {
        const m = JSON.parse(line)
        if (m.method === 'initialize') reply({id:m.id,result:{protocolVersion:1,agentCapabilities:{mcpCapabilities:{http:true}}}})
        if (m.method === 'session/new') {
          bridge = m.params.mcpServers[0].url
          reply({id:m.id,result:{sessionId:'cancel-fixture'}})
        }
        if (m.method === 'session/prompt') {
          fs.writeFileSync(require('node:path').join(process.env.TMPDIR, 'task-bridge-fixture.txt'), bridge)
          reply({method:'session/update',params:{sessionId:'cancel-fixture',update:{sessionUpdate:'tool_call',toolCallId:'reported-1',kind:'edit',status:'completed'}}})
        }
        if (m.method === 'session/cancel') fs.writeFileSync(require('node:path').join(process.env.TMPDIR, 'task-cancel-fixture.txt'), 'cancel observed')
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    try {
      await manager.update(chat.id, { modelKey: manager.models().find((entry) => entry.subscription === agent.DisplayName)!.key })
      const review = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
      const approved = await approve(chat, review)
      await manager.send(build(chat, latest(review), approved.approvalId))
      await vi.waitFor(() => expect(chat.worktree).not.toBeNull(), { timeout: 10_000 })
      const stateRoot = join(store.dataDir, 'omniharness', 'runtime-state')
      const readPrivateMarker = async (name: string): Promise<string> => {
        for (const state of await readdir(stateRoot)) {
          const value = await readFile(join(stateRoot, state, 'tmp', name), 'utf8').catch(() => null)
          if (value !== null) return value
        }
        throw new Error('Fixture marker not yet available.')
      }
      let url = ''
      await vi.waitFor(async () => {
        url = await readPrivateMarker('task-bridge-fixture.txt')
        expect(url).toMatch(/^http:/)
      }, { timeout: 10_000 })
      const [task] = await tasks(chat)
      const call = (name: string) => fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { todos: [] } } })
      })
      const allowed = await call('TodoWrite')
      expect(await allowed.text()).toContain('"isError":true')
      const forbidden = await call('Edit')
      expect(await forbidden.text()).toContain('"isError":true')
      expect(await manager.execution.cancelTask(task.taskId)).toMatchObject({ ok: true, data: { status: 'cancelling' } })
      await vi.waitFor(async () => expect(await readPrivateMarker('task-cancel-fixture.txt')).toBe('cancel observed'))
      const stale = await call('TodoWrite')
      expect(stale.status === 404 || (await stale.text()).includes('"isError":true')).toBe(true)
      await idle(chat)
      expect((await tasks(chat))[0]).toMatchObject({ status: 'recovery_required' })
      expect(await taskEvents(task.taskId)).toEqual(expect.arrayContaining([
        expect.objectContaining({ eventType: 'AgentActivity', source: 'acp-runtime', operation: 'acp.tool.edit' }),
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'acp.cancel', status: 'timeout' }),
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'acp.process', status: 'closed' })
      ]))
    } finally {
      disposeAllAcp()
      agent.Args = originalArgs
      store.settings.accounts.opencode.binaryPath = originalBinary
    }
  }, 20_000)

  it.runIf(process.platform === 'darwin')('enforces controlled Edit and a later read-only revision through the real ACP bridge', async () => {
    const chat = createChat()
    await plan(chat)
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const originalArgs = agent.Args
    const originalBinary = store.settings.accounts.opencode.binaryPath
    agent.Args = ['-e', `
      const fs = require('node:fs')
      const path = require('node:path')
      const rl = require('node:readline').createInterface({ input: process.stdin })
      const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
      const marker = path.join(process.env.TMPDIR, '${chat.id}')
      let bridge
      rl.on('line', line => {
        const m = JSON.parse(line)
        if (m.id === 9001 && m.error) fs.writeFileSync(marker + '.native-denied', JSON.stringify(m.error))
        if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } } } })
        if (m.method === 'session/new') {
          bridge = m.params.mcpServers[0].url
          send({ id: m.id, result: { sessionId: 'edit-fixture' } })
        }
        if (m.method === 'session/prompt') {
          fs.writeFileSync(marker + '.url', bridge)
          send({ id: 9001, method: 'fs/write_text_file', params: { sessionId: 'edit-fixture', path: 'forbidden-native.txt', content: 'forbidden' } })
          let sent = false
          const timer = setInterval(() => {
            if (!sent && fs.existsSync(marker + '.request')) {
              sent = true
              const patch = fs.readFileSync(marker + '.request', 'utf8')
              void fetch(bridge, {
                method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'Edit', arguments: { patch } } })
              }).then(r => r.text()).then(text => fs.writeFileSync(marker + '.response', text))
                .catch(() => fs.writeFileSync(marker + '.response', 'fixture request failed'))
            }
            if (!fs.existsSync(marker + '.done')) return
            clearInterval(timer)
            send({ id: m.id, result: { stopReason: 'end_turn' } })
          }, 25)
        }
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    const stateRoot = join(store.dataDir, 'omniharness', 'runtime-state')
    const marker = async (previous = ''): Promise<{ url: string; done: string }> => {
      for (const state of await readdir(stateRoot)) {
        const path = join(stateRoot, state, 'tmp', chat.id)
        const url = await readFile(path + '.url', 'utf8').catch(() => '')
        if (url.startsWith('http:') && url !== previous) return { url, done: path + '.done' }
      }
      throw new Error('ACP fixture bridge not yet available.')
    }
    const call = async (fixture: { done: string }, patch: string): Promise<string> => {
      const base = fixture.done.slice(0, -'.done'.length)
      await writeFile(base + '.request', patch)
      let response = ''
      await vi.waitFor(async () => {
        response = await readFile(base + '.response', 'utf8')
        expect(response).toContain('isError')
      }, { timeout: 10000 })
      return response
    }
    try {
      await manager.update(chat.id, { modelKey: manager.models().find((entry) => entry.subscription === agent.DisplayName)!.key })
      const initial = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
      const editable = (await manager.reviseProposalPermission(chat.id, latest(initial), 'controlled-edit'))!
      const approval = await approve(chat, editable)
      await manager.send(build(chat, latest(editable), approval.approvalId))
      let first!: { url: string; done: string }
      await vi.waitFor(async () => { first = await marker() }, { timeout: 10000 })
      await vi.waitFor(async () => {
        expect(await readFile(first.done.slice(0, -'.done'.length) + '.native-denied', 'utf8')).toContain('Method not supported')
      }, { timeout: 10000 })
      await expect(readFile(join(chat.worktree!.path, 'forbidden-native.txt'))).rejects.toThrow('ENOENT')
      expect(runtimeCapabilityRegistry.latest('opencode-acp')?.hostApprovalCapability).toEqual(expect.arrayContaining([
        expect.objectContaining({ route: 'acp.bridge.gate', availability: 'enabled', enforcement: 'pre-operation' })
      ]))
      const patch = '*** Begin Patch\n*** Add File: acp-governed-edit.txt\n+approved ACP edit\n*** End Patch'
      const response = call(first, patch)
      await vi.waitFor(() => expect(chat.status).toBe('awaiting'), { timeout: 7000 })
      const item = manager.items(chat.id).findLast((entry): entry is ToolItem => entry.kind === 'tool' && entry.name === 'Edit' && entry.status === 'awaiting')
      if (!item?.approval) throw new Error('Missing ACP host Edit approval.')
      await expect(readFile(join(chat.worktree!.path, 'acp-governed-edit.txt'))).rejects.toThrow('ENOENT')
      manager.approve(chat.id, item.approval.id, 'allow')
      expect(await response).toContain('"isError":false')
      expect(await readFile(join(chat.worktree!.path, 'acp-governed-edit.txt'), 'utf8')).toContain('approved ACP edit')
      await writeFile(first.done, '')
      await idle(chat)
      const [editTask] = await tasks(chat)
      expect(editTask).toMatchObject({ status: 'completed', permission: 'controlled-edit' })
      expect(await taskEvents(editTask.taskId)).toEqual(expect.arrayContaining([
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'allowed' }),
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'completed' }),
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'acp.fs.write_text_file', status: 'denied',
          metadata: expect.objectContaining({ taskId: editTask.taskId, generation: expect.any(Number),
            permissionScope: 'controlled-edit', authority: 'host', reason: 'native-write-disabled' }) })
      ]))

      const readonly = (await manager.reviseProposalPermission(chat.id, latest(editable), 'read-only'))!
      const readonlyApproval = await approve(chat, readonly)
      await expect(manager.send(build(chat, latest(readonly), approval.approvalId))).rejects.toThrow()
      await manager.send(build(chat, latest(readonly), readonlyApproval.approvalId))
      let second!: { url: string; done: string }
      await vi.waitFor(async () => { second = await marker(first.url) }, { timeout: 10000 })
      const denied = await call(second, '*** Begin Patch\n*** Add File: forbidden-acp.txt\n+forbidden\n*** End Patch')
      expect(denied).toContain('"isError":true')
      expect(chat.status).not.toBe('awaiting')
      await expect(readFile(join(chat.worktree!.path, 'forbidden-acp.txt'))).rejects.toThrow('ENOENT')
      await writeFile(second.done, '')
      await idle(chat)
      const readTask = (await tasks(chat)).find((task) => task.proposalVersion === latest(readonly).version)!
      expect(readTask).toMatchObject({ status: 'completed', permission: 'read-only' })
      expect(await taskEvents(readTask.taskId)).toEqual(expect.arrayContaining([
        expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'acp.bridge', status: 'denied',
          metadata: expect.objectContaining({ taskId: readTask.taskId, generation: expect.any(Number),
            permissionScope: 'read-only', authority: 'host', reason: 'bridge-authorization', requestedOperation: 'Edit' }) })
      ]))
      expect(auditBridgeOperation('Bash')).toBe('Bash')
      expect(auditBridgeOperation('/private/secret')).toBe('unknown')
    } finally {
      disposeAllAcp()
      agent.Args = originalArgs
      store.settings.accounts.opencode.binaryPath = originalBinary
    }
  }, 30000)

})
