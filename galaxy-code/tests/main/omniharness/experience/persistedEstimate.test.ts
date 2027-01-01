import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const state = vi.hoisted(() => ({ root: '' }))
vi.mock('../../../../src/main/store', () => ({ store: { get dataDir() { return state.root } } }))
import { ExecutionTaskRepository } from '../../../../src/main/omniharness/governance/taskRepository'
import { experience } from '../../../../src/main/omniharness/experience'

const now = Date.parse('2026-12-26T12:00:00Z')
const hash = 'a'.repeat(64)
const workspace = { workspaceId: 'ws', worktreePath: '/fixture', baseCommit: null, device: '1', inode: '2' }
let repo: ExecutionTaskRepository
beforeEach(async () => {
  state.root = await mkdtemp(join(tmpdir(), 'luna-estimate-'))
  repo = new ExecutionTaskRepository(() => join(state.root, 'omniharness', 'tasks'))
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(async () => { vi.useRealTimers(); await rm(state.root, { recursive: true, force: true }) })

async function create(projectId: string, runtimeId: 'galaxy-native' | 'opencode-acp', start: number, duration?: number) {
  vi.setSystemTime(start)
  const chatId = randomUUID()
  let t = await repo.create({ projectId, chatId, runtimeId, runtimeType: runtimeId === 'galaxy-native' ? 'native' : 'acp',
    capabilitySnapshotId: randomUUID(), capabilityFingerprint: hash,
    proposal: { proposalId: randomUUID(), version: 1, contentHash: hash, approvalId: randomUUID(),
      approvalScope: { permission: 'controlled-edit', projectId, chatId, runtimeId, workspace: 'local', worktreeId: null } } })
  t = await repo.transition(t.taskId, t.revision, 'validating')
  t = await repo.transition(t.taskId, t.revision, 'starting', null, { workspace })
  t = await repo.transition(t.taskId, t.revision, 'running', null, { runtimeSessionId: 'session',
    executionCapabilitySnapshotId: randomUUID(), executionCapabilityFingerprint: hash })
  if (duration !== undefined) {
    vi.setSystemTime(start + duration)
    t = await repo.transition(t.taskId, t.revision, 'completed')
  }
  return t
}
describe('persisted host estimate inputs', () => {
  it('uses only same-project/runtime completed lifecycle records and binds the generation', async () => {
    for (const duration of [60000, 90000, 120000]) await create('p', 'galaxy-native', now - 600000, duration)
    await create('other', 'galaxy-native', now - 600000, 180000)
    await create('p', 'opencode-acp', now - 600000, 180000)
    const active = await create('p', 'galaxy-native', now - 10000)
    vi.setSystemTime(now)
    expect(await experience.estimate(active.taskId, active.executionGeneration)).toMatchObject({
      taskId: active.taskId, generation: active.executionGeneration, kind: 'historical', sampleCount: 3
    })
    expect(await experience.estimate(active.taskId, active.executionGeneration + 1)).toMatchObject({ kind: 'unknown', remaining: null })
    const cancelled = await repo.transition(active.taskId, active.revision, 'cancelling')
    expect(await experience.estimate(active.taskId, cancelled.executionGeneration)).toMatchObject({ kind: 'unknown', remaining: null })
  })
})
