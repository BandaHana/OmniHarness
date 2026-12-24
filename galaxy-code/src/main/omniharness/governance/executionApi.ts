import { z } from 'zod'
import type { ExecutionApi, ExecutionPage, ExecutionResult, ExecutionTask, TaskDetail, TaskSummary } from '@shared/execution'
import { ExecutionTaskRepository, TaskConflictError, TaskNotFoundError } from './taskRepository'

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
    proposalVersion: task.proposal.version, progress: null }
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

export function createExecutionApi(repository: ExecutionTaskRepository, cancel: (taskId: string) => Promise<ExecutionTask>): ExecutionApi {
  return {
    listTasks: (query = {}) => result(async () => {
      const input = taskQuery.parse(query)
      return page((await repository.list(input)).map(summary), input, (task) => task.taskId)
    }),
    getTask: (taskId) => result(async () => detail(await repository.get(uuid.parse(taskId)))),
    listEvents: (taskId, query = {}) => result(async () => {
      const input = pageQuery.parse(query)
      return page(await repository.events(uuid.parse(taskId)), input, (event) => event.eventId)
    }),
    cancelTask: (taskId) => result(async () => detail(await cancel(uuid.parse(taskId))))
  }
}
