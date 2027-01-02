import type { FileDiff } from './types'
import type { TaskReviewEvidence } from './review'
import type { RuntimeId, RuntimeType } from './omniharness'
import type { ProposalBuildBinding, TaskPermission } from './proposals'

export type TaskStatus = 'created' | 'validating' | 'queued' | 'starting' | 'running' | 'cancelling' |
  'cancelled' | 'completed' | 'failed' | 'interrupted' | 'recovery_required'

export interface TaskSummary {
  taskId: string
  projectId: string | null
  chatId: string
  proposalVersion: number
  permission: TaskPermission | null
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
  | { eventType: 'AgentActivity'; source: 'native-agent' | 'acp-runtime' | 'codex-runtime' | 'claude-runtime'; evidence: 'reported' }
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

export interface TaskWorkspaceReview {
  worktreePath: string
  baseCommit: string | null
  isRepo: boolean
  diffs: FileDiff[]
  /** Optional for compatibility with older Main responses; absence means unknown evidence. */
  evidence?: TaskReviewEvidence
}

export interface ExecutionRuntimeSummary {
  runtimeId: RuntimeId
  policy: 'managed' | 'restricted'
  observedAt: string | null
  activeTaskCount: number
}

export interface ExecutionApi {
  listRuntimes(): Promise<ExecutionResult<ExecutionRuntimeSummary[]>>
  listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>>
  getTask(taskId: string): Promise<ExecutionResult<import('./b7C01').ExecutionTaskDetailView>>
  listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>>
  reviewWorkspace(taskId: string): Promise<ExecutionResult<TaskWorkspaceReview>>
  resolveWorkspaceFile(taskId: string, relativePath: string): Promise<ExecutionResult<string>>
  cancelTask(taskId: string): Promise<ExecutionResult<import('./b7C01').ExecutionTaskDetailView>>
}
export interface TaskWorkspace {
  readonly workspaceId: string
  readonly worktreePath: string
  readonly baseCommit: string | null
  readonly device: string
  readonly inode: string
}

export interface ExecutionTask {
  readonly taskId: string
  readonly projectId: string | null
  readonly chatId: string
  readonly proposal: ProposalBuildBinding
  readonly runtimeId: RuntimeId
  readonly runtimeType: RuntimeType
  readonly capabilitySnapshotId: string
  readonly capabilityFingerprint: string
  readonly executionCapabilitySnapshotId: string | null
  readonly executionCapabilityFingerprint: string | null
  readonly runtimeSessionId: string | null
  readonly workspace: TaskWorkspace | null
  readonly status: TaskStatus
  readonly executionGeneration: number
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly startedAt: string | null
  readonly completedAt: string | null
  readonly cancellationReason: string | null
  readonly failureReason: string | null
  readonly history: readonly { status: TaskStatus; at: string; generation: number; reason: string | null }[]
}
