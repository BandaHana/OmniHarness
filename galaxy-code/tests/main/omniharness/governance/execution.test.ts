import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskWorkspace } from '@shared/execution'
import type { ProposalBuildBinding } from '@shared/proposals'
import type { Session } from '../../../../src/main/agent/session'
import { ExecutionTaskRepository } from '../../../../src/main/omniharness/governance/taskRepository'
import { ExecutionGovernance } from '../../../../src/main/omniharness/governance/executionGovernance'
import { createExecutionApi } from '../../../../src/main/omniharness/governance/executionApi'
import { hostExecutionEvent } from '../../../../src/main/omniharness/governance/events'
import { CapabilityRegistry } from '../../../../src/main/omniharness/runtime/capabilityRegistry'
import { CapabilityRepository } from '../../../../src/main/omniharness/runtime/capabilityRepository'

vi.mock('../../../../src/main/store', () => ({ store: {} }))

let root: string
let repository: ExecutionTaskRepository
let archive: CapabilityRepository
let registry: CapabilityRegistry
let service: ExecutionGovernance
let workspace: TaskWorkspace

function proposal(): ProposalBuildBinding {
  return { proposalId: randomUUID(), version: 2, contentHash: 'a'.repeat(64), approvalId: randomUUID(),
    approvalScope: { chatId: 'chat', projectId: 'project', runtimeId: 'galaxy-native', workspace: 'local', worktreeId: null } }
}

const session = { id: 'chat', chat: { projectId: 'project', worktree: null } } as unknown as Session

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'omni-governance-'))
  const path = join(root, 'workspace')
  await mkdir(path)
  const info = await stat(path, { bigint: true })
  workspace = { workspaceId: randomUUID(), worktreePath: await realpath(path), baseCommit: null, device: String(info.dev), inode: String(info.ino) }
  repository = new ExecutionTaskRepository(() => join(root, 'tasks'))
  archive = new CapabilityRepository(() => join(root, 'capabilities'))
  registry = new CapabilityRegistry(archive)
  service = new ExecutionGovernance(repository, registry)
})

afterEach(async () => { await rm(root, { recursive: true, force: true }) })

async function start(binding = proposal()) {
  const snapshot = registry.observe('galaxy-native')
  const record = await service.createTask(binding, snapshot)
  await service.transition(record.taskId, 'validating')
  const prepared = await service.prepare(record.taskId, workspace, binding)
  const verify = vi.fn(async () => {})
  const handle = service.open(prepared, new AbortController().signal, verify)
  await handle.start(snapshot, 'native-turn', workspace.worktreePath)
  return { taskId: record.taskId, handle, prepared, verify }
}

describe('Execution task storage and lifecycle', () => {
  it('serializes duplicate approvals, assigns UUIDs and keeps multiple tasks per chat', async () => {
    const binding = proposal()
    const snapshot = registry.observe('galaxy-native')
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => service.createTask(binding, snapshot)))
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    const other = await service.createTask(proposal(), snapshot)
    const reopened = new ExecutionTaskRepository(() => join(root, 'tasks'))
    const sameChat = await reopened.list({ chatId: binding.approvalScope.chatId })
    expect(new Set(sameChat.map((task) => task.taskId)).size).toBe(2)
    expect(other.taskId).not.toBe(other.chatId)
    expect((await reopened.get(other.taskId)).proposal).toEqual(other.proposal)
  })

  it('atomically commits lifecycle events, rejects concurrent stale revisions and terminal restart', async () => {
    const initial = await service.createTask(proposal(), registry.observe('galaxy-native'))
    const competing = await Promise.allSettled([
      repository.transition(initial.taskId, initial.revision, 'queued'),
      repository.transition(initial.taskId, initial.revision, 'validating')
    ])
    expect(competing.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    const current = await service.finish(initial.taskId, false, true, false, 'User cancelled')
    expect(current.status).toBe('cancelled')
    await expect(repository.transition(current.taskId, current.revision, 'running')).rejects.toThrow('transition')
    expect((await repository.events(current.taskId)).map((event) => event.status)).toEqual(['created', 'queued', 'cancelling', 'cancelled'])
  })

  it('refuses task persistence failure and detects corruption', async () => {
    const task = await service.createTask(proposal(), registry.observe('galaxy-native'))
    const failing = new ExecutionTaskRepository(() => join(root, 'tasks'), async () => { throw new Error('disk failure') })
    await expect(failing.transition(task.taskId, task.revision, 'queued')).rejects.toThrow('disk failure')
    expect((await repository.get(task.taskId)).status).toBe('created')
    const file = repository.file(task.taskId)
    const record = JSON.parse(await readFile(file, 'utf8'))
    record.task.proposal.contentHash = 'b'.repeat(64)
    await writeFile(file, JSON.stringify(record))
    await expect(repository.get(task.taskId)).rejects.toThrow('invalid')
  })

  it('refuses a different proposal or worktree and cannot change bound workspace', async () => {
    const binding: ProposalBuildBinding = { ...proposal(), executionWorktreeId: 'worktree',
      approvalScope: { ...proposal().approvalScope, workspace: 'worktree', worktreeId: 'worktree' } }
    const task = await service.createTask(binding, registry.observe('galaxy-native'))
    await service.transition(task.taskId, 'validating')
    await expect(service.prepare(task.taskId, workspace, binding)).rejects.toThrow('binding mismatch')
    const fixed = { ...workspace, workspaceId: 'worktree' }
    await expect(service.prepare(task.taskId, fixed, { ...binding, contentHash: 'b'.repeat(64) })).rejects.toThrow('binding mismatch')
    const prepared = await service.prepare(task.taskId, fixed, binding)
    await expect(repository.transition(task.taskId, prepared.revision, 'running', null, { workspace })).rejects.toThrow('only be set once')
  })

  it('binds task start to an intact capability snapshot and authorizes the generation only once', async () => {
    const { taskId, handle, prepared, verify } = await start()
    await expect(handle.start(registry.observe('galaxy-native'), 'duplicate', workspace.worktreePath)).rejects.toThrow('status')
    expect(() => service.open(prepared, new AbortController().signal, async () => {})).toThrow('twice')
    await expect(handle.validate(session, workspace.worktreePath, 'opencode-acp')).rejects.toThrow('authorized runtime')
    await expect(handle.validate(session, root, 'galaxy-native')).rejects.toThrow('workspace identity')
    await handle.validate(session, workspace.worktreePath, 'galaxy-native')
    expect(verify).toHaveBeenCalled()
    const task = await repository.get(taskId)
    const historic = await new CapabilityRepository(() => join(root, 'capabilities')).get(task.capabilitySnapshotId)
    expect(historic.runtimeId).toBe('galaxy-native')
    expect(Object.isFrozen(historic.hostConfiguration)).toBe(true)
    await writeFile(archive.file(task.capabilitySnapshotId), '{}')
    await expect(handle.validate(session, workspace.worktreePath, 'galaxy-native')).rejects.toThrow('integrity')
  })

  it('invalidates operations immediately while a cancellation races a pending approval check', async () => {
    const { taskId, handle, verify } = await start()
    let release!: () => void
    const wait = new Promise<void>((resolve) => { release = resolve })
    verify.mockImplementationOnce(async () => wait)
    const stale = handle.validate(session, workspace.worktreePath, 'galaxy-native')
    const denied = expect(stale).rejects.toThrow('authorized')
    await vi.waitFor(() => expect(verify).toHaveBeenCalledTimes(3))
    const cancellation = service.cancelTask(taskId, 'User cancelled')
    expect(() => handle.assertActive()).toThrow('authorized')
    expect((await cancellation).status).toBe('cancelling')
    release()
    await denied
    const task = await service.finish(taskId, false, true, true, 'Direct result unknown')
    expect(task.status).toBe('recovery_required')
    expect(task.executionGeneration).toBeGreaterThan(handle.generation)
    await expect(handle.validate(session, workspace.worktreePath, 'galaxy-native')).rejects.toThrow('authorized')
  })

  it('invalidates queued tasks on recovery and keeps uncertain runtime tasks for review', async () => {
    const { taskId } = await start()
    const queued = await service.createTask(proposal(), registry.observe('galaxy-native'))
    await service.transition(queued.taskId, 'queued')
    const startingBinding = proposal()
    const starting = await service.createTask(startingBinding, registry.observe('galaxy-native'))
    await service.transition(starting.taskId, 'validating')
    await service.prepare(starting.taskId, workspace, startingBinding)
    const cancelling = await service.createTask(proposal(), registry.observe('galaxy-native'))
    await service.cancelTask(cancelling.taskId, 'Stopped')
    const recovered = new ExecutionGovernance(repository, registry)
    await recovered.recoverTasks(async () => [])
    expect((await repository.get(queued.taskId)).status).toBe('interrupted')
    for (const id of [taskId, starting.taskId, cancelling.taskId]) {
      expect((await repository.get(id)).status).toBe('recovery_required')
    }
    await expect(recovered.transition(taskId, 'running')).rejects.toThrow('invalid')
  })

  it('recovers a readable task when another record is corrupt and reports missing evidence', async () => {
    const { taskId } = await start()
    const corrupted = await service.createTask(proposal(), registry.observe('galaxy-native'))
    await writeFile(repository.file(corrupted.taskId), 'not JSON')
    await rm(workspace.worktreePath, { recursive: true })
    const recovered = new ExecutionGovernance(repository, registry)
    const skipped = vi.fn()
    await recovered.recoverTasks(async () => ['Approval is no longer valid.'], skipped)
    expect(skipped).toHaveBeenCalledWith(corrupted.taskId + '.json')
    const record = await repository.get(taskId)
    expect(record.status).toBe('recovery_required')
    expect(record.failureReason).toContain('Approval is no longer valid.')
    expect(record.failureReason).toContain('Workspace missing')
    expect(await readFile(repository.file(corrupted.taskId), 'utf8')).toBe('not JSON')
  })

  it('records distinct sources, returns stable pages and validates IPC inputs', async () => {
    const { taskId, handle } = await start()
    await handle.record({ eventType: 'AgentActivity', source: 'native-agent', evidence: 'reported',
      operation: 'tool.Edit', status: 'requested', result: null, filePath: null, metadata: {} })
    await handle.record(hostExecutionEvent('tool.Edit', 'allowed'))
    await repository.append(taskId, [{ eventType: 'WorkspaceChangeEvent', source: 'workspace-checkpoint', evidence: 'observed',
      operation: 'workspace.diff', status: 'changed', result: null, filePath: 'file.txt', metadata: {} }])
    const api = createExecutionApi(repository, async (id) => service.cancelTask(id, 'Test'))
    const list = await api.listTasks({ chatId: 'chat', limit: 1 })
    expect(list).toMatchObject({ ok: true, data: { items: [{ taskId, status: 'running', progress: null }] } })
    const first = await api.listEvents(taskId, { limit: 4 })
    if (!first.ok || !first.data.nextCursor) throw new Error('Missing page cursor')
    const second = await api.listEvents(taskId, { cursor: first.data.nextCursor })
    expect(second).toMatchObject({ ok: true, data: { items: [
      { eventType: 'AgentActivity', sequence: 5 }, { eventType: 'HostExecutionEvent', sequence: 6 },
      { eventType: 'WorkspaceChangeEvent', sequence: 7, filePath: 'file.txt' }
    ], nextCursor: null } })
    expect(await api.listEvents(taskId, { cursor: randomUUID() })).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } })
    expect(await api.getTask('../invalid')).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } })
    expect(await api.getTask(randomUUID())).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(await api.cancelTask(taskId)).toMatchObject({ ok: true, data: { status: 'cancelling' } })
  })
})
