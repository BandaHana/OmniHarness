import type { RuntimeId } from './omniharness'

export type TaskStatus = 'created' | 'validating' | 'queued' | 'starting' | 'running' | 'cancelling' |
  'cancelled' | 'completed' | 'failed' | 'interrupted' | 'recovery_required'

export interface TaskSummary {
  taskId: string
  projectId: string | null
  chatId: string
  proposalVersion: number
  runtimeId: RuntimeId
  status: TaskStatus
  progress: number | null
  createdAt: string
  startedAt: string | null
  updatedAt: string
  completedAt: string | null
  failureReason: string | null
}

export interface TaskDetail extends TaskSummary {
  proposalId: string
  proposalContentHash: string
  approvalId: string
  capabilitySnapshotId: string
  runtimeSessionId: string | null
  workspaceId: string | null
  worktreePath: string | null
  baseCommit: string | null
  executionGeneration: number
  cancellationReason: string | null
}

export type ExecutionEventOrigin =
  | { eventType: 'AgentActivity'; source: 'native-agent' | 'acp-runtime'; evidence: 'reported' }
  | { eventType: 'HostExecutionEvent'; source: 'host'; evidence: 'host-recorded' }
  | { eventType: 'WorkspaceChangeEvent'; source: 'workspace-checkpoint'; evidence: 'observed' }

export type ExecutionEventDTO = ExecutionEventOrigin & {
  eventId: string
  sequence: number
  taskId: string
  runtimeId: RuntimeId
  timestamp: string
  operation: string
  filePath: string | null
  status: string
  result: string | null
  metadata: Readonly<Record<string, string | number | boolean | null>>
}

export interface ExecutionPageQuery { cursor?: string; limit?: number }
export interface TaskListQuery extends ExecutionPageQuery { projectId?: string; chatId?: string }
export interface ExecutionPage<T> { items: T[]; nextCursor: string | null }
export type ExecutionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: 'INVALID_ARGUMENT' | 'NOT_FOUND' | 'CONFLICT' | 'UNAVAILABLE'; message: string } }

export interface ExecutionApi {
  listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>>
  getTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
  listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>>
  cancelTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
}
