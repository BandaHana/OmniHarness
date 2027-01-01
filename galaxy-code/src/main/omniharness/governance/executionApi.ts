import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, resolve, sep } from 'node:path'
import { readTaskReview } from '../../services/review'
import { verifyTaskWorkspace } from './executionGovernance'
import { z } from 'zod'
import { RUNTIME_IDS } from '@shared/omniharness'
import type { ExecutionTaskDetailView, RecoveryAction } from '@shared/b7C01'
import type { ProposalDocument } from '@shared/proposals'
import { boundProposal } from '../verification/scopeVerification'
import type { ExecutionApi, ExecutionPage, ExecutionResult, ExecutionTask, TaskDetail, TaskSummary } from '@shared/execution'
import { runtimeCapabilityRegistry } from '../runtime/capabilityRegistry'
import { ExecutionTaskRepository, isTerminalTask, TaskConflictError, TaskNotFoundError } from './taskRepository'

const uuid = z.uuid()
const pageFields = { limit: z.number().int().min(1).max(100).default(30), cursor: uuid.optional() }
const pageQuery = z.strictObject(pageFields)
const taskQuery = z.strictObject({
  ...pageFields, chatId: z.string().min(1).max(200).optional(), projectId: z.string().min(1).max(200).optional()
})

class InvalidCursor extends Error {}

function page<T>(items: readonly T[], query: z.output<typeof pageQuery>, key: (item: T) => string): ExecutionPage<T> {
  const index = query.cursor ? items.findIndex((item) => key(item) === query.cursor) : -1
  if (query.cursor && index < 0) throw new InvalidCursor()
  const results = items.slice(index + 1, index + 1 + query.limit)
  return { items: results, nextCursor: index + 1 + results.length < items.length ? key(results.at(-1)!) : null }
}

function summary(task: ExecutionTask): TaskSummary {
  const { taskId, projectId, chatId, runtimeId, status, createdAt, updatedAt, startedAt, completedAt, failureReason } = task
  return { taskId, projectId, chatId, runtimeId, status, createdAt, updatedAt, startedAt, completedAt, failureReason,
    proposalVersion: task.proposal.version, permission: task.proposal.approvalScope.permissionUnconfirmed ? null : task.proposal.approvalScope.permission, progress: null }
}

function detail(task: ExecutionTask): TaskDetail {
  return { ...summary(task), proposalId: task.proposal.proposalId, proposalContentHash: task.proposal.contentHash,
    approvalId: task.proposal.approvalId, capabilitySnapshotId: task.capabilitySnapshotId, runtimeSessionId: task.runtimeSessionId,
    workspaceId: task.workspace?.workspaceId ?? null, worktreePath: task.workspace?.worktreePath ?? null,
    baseCommit: task.workspace?.baseCommit ?? null, executionGeneration: task.executionGeneration, cancellationReason: task.cancellationReason }
}

async function result<T>(operation: () => Promise<T>): Promise<ExecutionResult<T>> {
  try { return { ok: true, data: await operation() } }
  catch (error) {
    if (error instanceof z.ZodError || error instanceof InvalidCursor) return { ok: false, error: { code: 'INVALID_ARGUMENT', message: 'Invalid execution query or cursor.' } }
    if (error instanceof TaskNotFoundError) return { ok: false, error: { code: 'NOT_FOUND', message: error.message } }
    if (error instanceof TaskConflictError) return { ok: false, error: { code: 'CONFLICT', message: error.message } }
    return { ok: false, error: { code: 'UNAVAILABLE', message: 'Execution storage or service is unavailable.' } }
  }
}

async function verifiedWorkspace(task: ExecutionTask) {
  if (!task.workspace) throw new TaskConflictError('This execution task has no bound workspace.')
  try {
    await verifyTaskWorkspace(task.workspace, task.workspace.worktreePath)
  } catch {
    throw new TaskConflictError('The workspace bound to this execution task is unavailable or has changed.')
  }
  return task.workspace
}

/** Recovery is a read-only projection. Lifecycle evidence cannot prove external process exit. */
async function recoveryDetail(task: ExecutionTask, readProposal?: (chatId: string) => Promise<ProposalDocument | null>): Promise<ExecutionTaskDetailView> {
  if (task.status !== 'interrupted' && task.status !== 'recovery_required') return detail(task)
  const started = !!task.startedAt || task.history.some(e => ['starting', 'running', 'cancelling'].includes(e.status))
  const termination = started ? 'unconfirmed' : task.status === 'interrupted' ? 'confirmed' : 'unknown'
  const actions: RecoveryAction[] = []
  if (task.workspace) {
    try { await verifiedWorkspace(task); actions.push('inspect-workspace') } catch { /* identity unavailable */ }
  }
  if (readProposal) {
    try {
      const document = await readProposal(task.chatId)
      const bound = boundProposal(task, document)
      if (bound && document) {
        actions.push('review-proposal')
        if (document.proposal.latestVersion === task.proposal.version) actions.push('revise-proposal')
      }
    } catch { /* unavailable evidence */ }
  }
  return { ...detail(task), recovery: { termination, actions } }
}

export function createExecutionApi(repository: ExecutionTaskRepository, cancel: (taskId: string) => Promise<ExecutionTask>,
  readProposal?: (chatId: string) => Promise<ProposalDocument | null>): ExecutionApi {
  return {
    listRuntimes: () => result(async () => {
      const active = (await repository.list()).filter((task) => !isTerminalTask(task))
      return RUNTIME_IDS.map((runtimeId) => ({
        runtimeId,
        policy: runtimeId === 'opencode-acp' ? 'restricted' : 'managed',
        observedAt: runtimeCapabilityRegistry.latest(runtimeId)?.observedAt ?? null,
        activeTaskCount: active.filter((task) => task.runtimeId === runtimeId).length
      }))
    }),
    listTasks: (query = {}) => result(async () => {
      const input = taskQuery.parse(query)
      return page((await repository.list(input)).map(summary), input, (task) => task.taskId)
    }),
    getTask: (taskId) => result(async () => recoveryDetail(await repository.get(uuid.parse(taskId)), readProposal)),
    listEvents: (taskId, query = {}) => result(async () => {
      const input = pageQuery.parse(query)
      return page(await repository.events(uuid.parse(taskId)), input, (event) => event.eventId)
    }),
    reviewWorkspace: (taskId) => result(async () => {
      const task = await repository.get(uuid.parse(taskId))
      const { worktreePath, baseCommit } = await verifiedWorkspace(task)
      const review = await readTaskReview(worktreePath, baseCommit)
      await verifiedWorkspace(task)
      return { ...review, worktreePath, baseCommit }
    }),
    resolveWorkspaceFile: (taskId, relativePath) => result(async () => {
      const input = z.string().min(1).max(4096).parse(relativePath)
      const task = await repository.get(uuid.parse(taskId))
      const { worktreePath } = await verifiedWorkspace(task)
      const target = resolve(worktreePath, input)
      const prefix = worktreePath.endsWith(sep) ? worktreePath : worktreePath + sep
      if (isAbsolute(input) || input.split(sep).includes('..') || !target.startsWith(prefix) || target === worktreePath) {
        throw new TaskConflictError('File path is outside the execution workspace.')
      }
      const valid = await realpath(target).then(async (path) => path === target && (await stat(path)).isFile()).catch(() => false)
      if (!valid) throw new TaskConflictError('The file in the execution workspace is missing or has changed.')
      await verifiedWorkspace(task)
      return target
    }),
    cancelTask: (taskId) => result(async () => recoveryDetail(await cancel(uuid.parse(taskId)), readProposal))
  }
}
