import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../../../../src/main/agent/session'
import type { ProposalBuildBinding } from '@shared/proposals'
import { captureWorkspace, ExecutionGovernance } from '../../../../src/main/omniharness/governance/executionGovernance'
import { createExecutionApi } from '../../../../src/main/omniharness/governance/executionApi'
import { ExecutionTaskRepository } from '../../../../src/main/omniharness/governance/taskRepository'
import { CapabilityRegistry } from '../../../../src/main/omniharness/runtime/capabilityRegistry'
import { CapabilityRepository } from '../../../../src/main/omniharness/runtime/capabilityRepository'

vi.mock('../../../../src/main/store', () => ({ store: {} }))
let root: string
beforeEach(async () => { root = await realpath(await mkdtemp(join(tmpdir(), 'rs01-recovery-'))) })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

async function fixture() {
  const cwd = join(root, 'task'), other = join(root, 'active')
  await mkdir(cwd); await mkdir(other)
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git('init', '-q')
  await writeFile(join(cwd, 'new.txt'), 'task content\n')
  git('add', 'new.txt')
  await writeFile(join(other, 'new.txt'), 'other project content\n')
  const session = { cwd: async () => cwd, chat: { projectId: 'task-project', worktree: null } } as unknown as Session
  const workspace = await captureWorkspace(session)
  expect(workspace.baseCommit).toBeNull()
  const repository = new ExecutionTaskRepository(() => join(root, 'tasks'))
  const registry = new CapabilityRegistry(new CapabilityRepository(() => join(root, 'capabilities')))
  const service = new ExecutionGovernance(repository, registry)
  const proposal: ProposalBuildBinding = { proposalId: randomUUID(), version: 1, contentHash: 'a'.repeat(64), approvalId: randomUUID(),
    approvalScope: { permission: 'controlled-edit', chatId: 'task-chat', projectId: 'task-project', runtimeId: 'galaxy-native', workspace: 'local', worktreeId: null } }
  const task = await service.createTask(proposal, registry.observe('galaxy-native'))
  await service.transition(task.taskId, 'validating')
  await service.prepare(task.taskId, workspace, proposal)
  await service.recoverTasks(async () => [])
  return { cwd, other, taskId: task.taskId, repository, api: createExecutionApi(repository, id => service.cancelTask(id, 'Test')) }
}
describe('recovery uses task-bound review evidence', () => {
  it('preserves recovery actions and reviews the original project, including filtered changes', async () => {
    const { cwd, other, taskId, repository, api } = await fixture()
    await writeFile(join(cwd, 'binary.bin'), Buffer.from([0, 1, 2, 3]))
    await symlink(join(other, 'new.txt'), join(cwd, 'linked.txt'))
    const before = await repository.get(taskId)
    expect(await api.getTask(taskId)).toMatchObject({ ok: true, data: { status: 'recovery_required', recovery: { actions: ['inspect-workspace'] } } })
    const review = await api.reviewWorkspace(taskId)
    expect(review).toMatchObject({ ok: true, data: { worktreePath: cwd, baseCommit: null,
      diffs: [expect.objectContaining({ path: join(cwd, 'new.txt'), patch: expect.stringContaining('task content') })],
      evidence: { comparison: 'empty-tree', status: 'incomplete', unpreviewedPaths: ['binary.bin', 'linked.txt'] } } })
    expect(JSON.stringify(review)).not.toContain('other project content')
    expect(await repository.get(taskId)).toEqual(before)
    expect(await api.resolveWorkspaceFile(taskId, 'new.txt')).toEqual({ ok: true, data: join(cwd, 'new.txt') })
    for (const path of ['linked.txt', '../active/new.txt', join(other, 'new.txt')]) {
      expect(await api.resolveWorkspaceFile(taskId, path)).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
    }
  })
  it('does not inspect a replacement workspace at the original path', async () => {
    const { cwd, taskId, api } = await fixture()
    await rename(cwd, cwd + '-original')
    await mkdir(cwd)
    expect(await api.reviewWorkspace(taskId)).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
    expect(await api.getTask(taskId)).toMatchObject({ ok: true, data: { recovery: { actions: [] } } })
  })
})
