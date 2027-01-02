import { z } from 'zod'
import type { ExecutionTask, ExecutionEventDTO } from '@shared/execution'
import type { ProposalDocument } from '@shared/proposals'
import type { ScopeRow, ScopeVerification, TaskEvidencePage, TaskEvidenceQuery } from '@shared/scopeVerification'
import { sameScope, proposalContentHash } from '../collaboration/proposalModel'

export function safeRelativePath(value: string): string | null {
  const path = value.replace(/^\.\//, '')
  if (!path || path.length > 1024 || path.startsWith('/') || path.includes('\\') ||
      !/^[\p{L}\p{N}_.@ /-]+$/u.test(path) || path.split('/').some((p) => !p || p === '.' || p === '..') ||
      !/\.[a-zA-Z0-9]+$/.test(path)) return null
  return path
}
function section(content: string, heading: string): string[] | null {
  const lines = content.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === '## ' + heading)
  if (start < 0) return null
  const end = lines.findIndex((line, i) => i > start && /^##\s/.test(line))
  return lines.slice(start + 1, end < 0 ? undefined : end).map((l) => l.replace(/^\s*[-*+]\s+/, '').trim()).filter(Boolean)
}
function pathLine(line: string): string | null {
  return safeRelativePath(line.replace(/^'(.*)'$/, '$1').replace(/^\x60(.*)\x60$/, '$1'))
}
export function boundProposal(task: ExecutionTask, doc: ProposalDocument | null) {
  if (!doc || doc.proposal.chatId !== task.chatId || doc.proposal.projectId !== task.projectId ||
      doc.proposal.proposalId !== task.proposal.proposalId) return null
  const v = doc.versions.find((e) => e.version === task.proposal.version && e.contentHash === task.proposal.contentHash)
  const a = doc.approvals.find((e) => e.approvalId === task.proposal.approvalId)
  if (!v || proposalContentHash(v.content) !== v.contentHash || !a || a.decision !== 'approve' || a.status !== 'approved' || a.proposalId !== v.proposalId ||
      a.proposalVersion !== v.version || a.contentHash !== v.contentHash || a.approvalScope.projectId !== task.projectId || a.approvalScope.chatId !== task.chatId || a.approvalScope.runtimeId !== task.runtimeId || !sameScope(a.approvalScope, task.proposal.approvalScope)) return null
  return { version: v, approval: a }
}
export interface SnapshotPath { path: string; before: string | null; after: string | null }
export interface ScopeEvidence {
  workspaceVerified: boolean
  snapshots: (before: string, after: string, paths: string[]) => Promise<SnapshotPath[]>
}
export async function inspectScope(task: ExecutionTask, doc: ProposalDocument | null, events: readonly ExecutionEventDTO[], evidence: ScopeEvidence): Promise<ScopeVerification> {
  const result: ScopeVerification = { taskId: task.taskId, workspaceId: task.workspace?.workspaceId ?? null, proposal: null,
    approvalId: null, expectedPaths: [], complete: false, coverage: 'unknown', rows: [], notes: [] }
  const bound = boundProposal(task, doc)
  if (!bound) { result.notes.push('无法验证任务绑定的批准方案。'); return result }
  const { version, approval } = bound
  result.proposal = { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash }
  result.approvalId = approval.approvalId
  const lines = section(version.content, '预计文件或模块')
  const declarations = lines ?? []
  const expected = new Set<string>()
  let unknown = !lines || !lines.length
  let complete = false
  for (const line of declarations) {
    if (line === '范围完整：是') { complete = true; continue }
    const path = pathLine(line)
    if (path) expected.add(path); else unknown = true
  }
  complete = complete && !unknown && expected.size > 0
  const exclusions = new Set((section(version.content, '范围排除') ?? []).flatMap((line) => {
    const p = pathLine(line); return p ? [p] : []
  }))
  result.expectedPaths = [...expected]
  result.complete = complete
  if (!complete) result.notes.push('批准的路径清单不完整，或未明确声明完整。')
  if (!task.workspace || !evidence.workspaceVerified) {
    result.notes.push('无法验证任务绑定的工作区身份。')
    result.rows = [...expected].map((path) => ({ path, classification: 'uncertain', reason: '工作区证据不可用。', evidence: null }))
    if (!result.rows.length) result.rows.push({ path: null, classification: 'uncertain', reason: '没有已验证的范围或工作区证据。', evidence: null })
    return result
  }
  const own = events.filter((e) => e.taskId === task.taskId && e.runtimeId === task.runtimeId &&
    e.eventType === 'WorkspaceChangeEvent' && e.source === 'workspace-checkpoint' && e.evidence === 'observed')
  const latestComparison = [...events].reverse().find((e) => e.taskId === task.taskId && e.runtimeId === task.runtimeId &&
    e.operation === 'workspace.diff' && e.filePath === null &&
    (e.source === 'workspace-checkpoint' || e.source === 'host'))
  const summary = latestComparison && own.includes(latestComparison) && latestComparison.status === 'observed' &&
    typeof latestComparison.metadata.beforeSnapshotId === 'string' && typeof latestComparison.metadata.afterSnapshotId === 'string' ? latestComparison : null
  if (!summary) {
    result.notes.push('没有检查点比较记录。运行时自报不能证明实际变更。')
    result.rows = [...expected].map((path) => ({ path, classification: 'uncertain', reason: '没有检查点比较。', evidence: null }))
    if (!result.rows.length) result.rows.push({ path: null, classification: 'uncertain', reason: '没有检查点比较。', evidence: null })
    return result
  }
  const before = String(summary.metadata.beforeSnapshotId), after = String(summary.metadata.afterSnapshotId)
  const changed = new Map<string, ExecutionEventDTO>()
  let partial = summary.metadata.truncated !== false
  for (const e of own) {
    if (e.sequence <= summary.sequence || e.operation !== 'workspace.diff' || e.status !== 'changed' || !e.filePath) continue
    const path = safeRelativePath(e.filePath)
    if (!path) { partial = true; continue }
    changed.set(path, e)
  }
  if (typeof summary.metadata.changedCount !== 'number' || summary.metadata.changedCount !== changed.size) partial = true
  const paths = [...new Set([...expected, ...changed.keys()])]
  let snapshots: SnapshotPath[]
  try { snapshots = await evidence.snapshots(before, after, paths) }
  catch { snapshots = []; partial = true; result.notes.push('检查点清单不可用。') }
  const byPath = new Map(snapshots.map((s) => [s.path, s]))
  result.coverage = partial ? 'partial' : 'checkpoint'
  result.notes.push('检查点不包含跳过、无法读取或过大的文件。运行时自报不作为证据。无法据此确定重命名或操作类型。')
  if (partial) result.notes.push('记录的变更清单不完整。')
  for (const path of paths) {
    const event = changed.get(path)
    const snapshot = byPath.get(path)
    const ref = (event ?? summary) && snapshot ? { eventId: (event ?? summary).eventId, observedAt: (event ?? summary).timestamp, beforeSnapshotId: before, afterSnapshotId: after } : null
    let row: ScopeRow
    if (event && snapshot && snapshot.before && snapshot.after && snapshot.before !== snapshot.after) {
      const classification = expected.has(path) ? 'expected' : complete || exclusions.has(path) ? 'unexpected' : 'uncertain'
      row = { path, classification, reason: classification === 'expected' ? '路径与批准声明一致，且两次检查点的内容不同。' :
        classification === 'unexpected' ? '宿主观察到变更，路径不在明确完整的预计清单内，或已被明确排除。' : '观察到变更，但批准范围不完整。', evidence: ref }
    } else if (!event && !partial && snapshot?.before && snapshot.before === snapshot.after) {
      row = { path, classification: 'unchanged', reason: '两次检查点的文件内容一致。', evidence: ref }
    } else row = { path, classification: 'uncertain', reason: '现有检查点无法确定此路径是否变化。', evidence: ref }
    result.rows.push(row)
  }
  if (!result.rows.length) result.rows.push({ path: null, classification: 'uncertain', reason: '没有可核对的明确路径。', evidence: null })
  return result
}

export async function historyPage(tasks: readonly ExecutionTask[], projectId: string, query: TaskEvidenceQuery,
  read: (chatId: string) => Promise<ProposalDocument | null>): Promise<TaskEvidencePage> {
  const input = z.strictObject({ title: z.string().max(200).optional(), cursor: z.uuid().optional(), limit: z.number().int().min(1).max(100).default(30) }).parse(query)
  const items = []
  for (const task of tasks.filter((t) => t.projectId === projectId)) {
    const bound = boundProposal(task, await read(task.chatId).catch(() => null))
    const title = bound?.version.taskContext.userGoal.trim() || null
    if (input.title && !title?.toLocaleLowerCase().includes(input.title.toLocaleLowerCase())) continue
    items.push({ taskId: task.taskId, chatId: task.chatId, title, status: task.status, createdAt: task.createdAt,
      proposal: { proposalId: task.proposal.proposalId, version: task.proposal.version, contentHash: task.proposal.contentHash } })
  }
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.taskId.localeCompare(a.taskId))
  const index = input.cursor ? items.findIndex((t) => t.taskId === input.cursor) : -1
  if (input.cursor && index < 0) throw new Error('History cursor is no longer available.')
  const page = items.slice(index + 1, index + 1 + input.limit)
  return { items: page, nextCursor: index + 1 + page.length < items.length ? page.at(-1)!.taskId : null }
}
