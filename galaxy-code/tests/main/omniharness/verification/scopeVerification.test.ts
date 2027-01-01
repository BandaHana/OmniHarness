import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { ExecutionEventDTO, ExecutionTask } from '@shared/execution'
import type { ProposalDocument } from '@shared/proposals'
import { proposalContentHash } from '../../../../src/main/omniharness/collaboration/proposalModel'
import { boundProposal, historyPage, inspectScope, safeRelativePath } from '../../../../src/main/omniharness/verification/scopeVerification'

function fixture(complete = true) {
  const content = '## 预计文件或模块\n- src/a.ts\n- src/stable.ts\n' + (complete ? '- 范围完整：是\n' : '') + '## 技术假设\nNone'
  const hash = proposalContentHash(content)
  const scope = { permission: 'read-only' as const, projectId: 'project', chatId: 'chat', runtimeId: 'galaxy-native' as const, workspace: 'local' as const, worktreeId: null }
  const proposal = { proposalId: 'proposal', version: 1, contentHash: hash }
  const task = { taskId: randomUUID(), projectId: 'project', chatId: 'chat', runtimeId: 'galaxy-native',
    proposal: { ...proposal, approvalId: 'approval', approvalScope: scope },
    workspace: { workspaceId: 'workspace', worktreePath: '/project', baseCommit: null, device: '1', inode: '2' },
    createdAt: '2026-12-26T00:00:00.000Z', status: 'completed' } as ExecutionTask
  const doc = { schemaVersion: 1, proposal: { proposalId: 'proposal', projectId: 'project', chatId: 'chat', latestVersion: 2 },
    versions: [{ ...proposal, content, taskContext: { userGoal: 'Repair alpha' } },
      { proposalId: 'proposal', version: 2, contentHash: 'f'.repeat(64), content: 'other' }],
    approvals: [{ ...proposal, approvalId: 'approval', proposalVersion: 1, decision: 'approve', status: 'approved', approvalScope: scope }] } as unknown as ProposalDocument
  const common = { taskId: task.taskId, runtimeId: task.runtimeId, eventType: 'WorkspaceChangeEvent' as const,
    source: 'workspace-checkpoint' as const, evidence: 'observed' as const, operation: 'workspace.diff', timestamp: task.createdAt, result: null }
  const events: ExecutionEventDTO[] = [
    { ...common, eventId: 'summary', sequence: 1, filePath: null, status: 'observed', metadata: { beforeSnapshotId: 'cp_before', afterSnapshotId: 'cp_after', changedCount: 2, truncated: false } },
    ...['src/a.ts', 'src/other.ts'].map((filePath, i) => ({ ...common, eventId: 'change' + i, sequence: i + 2, filePath, status: 'changed', metadata: {} }))
  ]
  const evidence = { workspaceVerified: true, snapshots: async (_b: string, _a: string, paths: string[]) =>
    paths.map((path) => ({ path, before: 'old', after: path === 'src/stable.ts' ? 'old' : 'new' })) }
  return { task, doc, events, evidence }
}

describe('read-only scope verification', () => {
  it('uses the task-approved v1 even if v2 is latest and classifies four states', async () => {
    const { task, doc, events, evidence } = fixture()
    const result = await inspectScope(task, doc, events, evidence)
    expect(result.proposal?.version).toBe(1)
    expect(result.rows.map((r) => [r.path, r.classification])).toEqual([
      ['src/a.ts', 'expected'], ['src/stable.ts', 'unchanged'], ['src/other.ts', 'unexpected']
    ])
    expect(result.rows.every((r) => r.evidence)).toBe(true)
  })
  it('keeps undeclared paths uncertain when scope is incomplete', async () => {
    const { task, doc, events, evidence } = fixture(false)
    expect((await inspectScope(task, doc, events, evidence)).rows.at(-1)?.classification).toBe('uncertain')
  })
  it('rejects altered content, mismatched approval or scope and unverified workspace', async () => {
    const { task, doc, events, evidence } = fixture()
    expect(boundProposal({ ...task, proposal: { ...task.proposal, approvalId: 'other' } }, doc)).toBeNull()
    const altered = structuredClone(doc)
    ;(altered.versions[0] as { content: string }).content += 'tampered'
    expect(boundProposal(task, altered)).toBeNull()
    expect((await inspectScope(task, doc, events, { ...evidence, workspaceVerified: false })).rows.every((r) => r.classification === 'uncertain')).toBe(true)
  })
  it('does not treat foreign, agent-reported or unavailable evidence as changes', async () => {
    const { task, doc, events, evidence } = fixture()
    const foreign = events.map((e) => ({ ...e, taskId: 'foreign' }))
    expect((await inspectScope(task, doc, foreign, evidence)).coverage).toBe('unknown')
    const reported: ExecutionEventDTO[] = events.map((e) => ({ ...e, eventType: 'AgentActivity', source: 'native-agent', evidence: 'reported' }))
    expect((await inspectScope(task, doc, reported, evidence)).coverage).toBe('unknown')
    const unavailable: ExecutionEventDTO = { ...events[0], eventType: 'HostExecutionEvent', source: 'host', evidence: 'host-recorded', sequence: 4, status: 'unavailable' }
    expect((await inspectScope(task, doc, [...events, unavailable], evidence)).coverage).toBe('unknown')
  })
  it('keeps missing or truncated snapshots uncertain and does not infer file creation', async () => {
    const { task, doc, events, evidence } = fixture()
    const truncated = [{ ...events[0], metadata: { ...events[0].metadata, truncated: true } }, ...events.slice(1)]
    const result = await inspectScope(task, doc, truncated, { ...evidence, snapshots: async (_b, _a, paths) => paths.map((path) => ({ path, before: null, after: 'new' })) })
    expect(result.coverage).toBe('partial')
    expect(result.rows.every((r) => r.classification === 'uncertain')).toBe(true)
    expect((await inspectScope(task, doc, events, { ...evidence, snapshots: async () => { throw Error('missing') } })).rows.every((r) => r.classification === 'uncertain')).toBe(true)
  })
  it('rejects ambiguous or escaping paths', () => {
    for (const path of ['../a.ts', '/a.ts', 'src/../a.ts', 'src\\a.ts', 'module', 'C:/a.ts']) expect(safeRelativePath(path)).toBeNull()
    expect(safeRelativePath('./src/a.ts')).toBe('src/a.ts')
  })
  it('filters project and title before pagination and rejects stale cursors', async () => {
    const { task, doc } = fixture()
    const other = { ...task, taskId: randomUUID(), projectId: 'other' }
    const second = { ...task, taskId: randomUUID(), chatId: 'second' }
    const secondDoc = structuredClone(doc)
    ;(secondDoc.proposal as { chatId: string }).chatId = 'second'
    ;(secondDoc.approvals[0].approvalScope as { chatId: string }).chatId = 'second'
    const secondTask = { ...second, proposal: { ...second.proposal, approvalScope: { ...second.proposal.approvalScope, chatId: 'second' } } }
    const read = async (chat: string) => chat === 'second' ? secondDoc : doc
    const page = await historyPage([task, other, secondTask], 'project', { title: 'alpha', limit: 1 }, read)
    expect(page.items).toHaveLength(1)
    expect(page.nextCursor).not.toBeNull()
    expect((await historyPage([task, other, secondTask], 'project', { title: 'alpha', limit: 1, cursor: page.nextCursor! }, read)).items).toHaveLength(1)
    expect((await historyPage([task], 'project', { title: 'missing' }, read)).items).toHaveLength(0)
    await expect(historyPage([task], 'project', { cursor: randomUUID() }, read)).rejects.toThrow('cursor')
  })
})
