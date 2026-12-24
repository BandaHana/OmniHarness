import type { CapabilitySnapshot, RuntimeId } from '@shared/omniharness'
import type { ProposalStatus } from '@shared/proposals'

/**
 * Temporary read-only renderer mirror of Agent A's published contract:
 * docs/contracts/EXECUTION_UI_CONTRACT.md v1 (galaxy-code/src/shared/execution.ts on agent-a-core).
 *
 * Replace these mirrored declarations with `import type ... from '@shared/execution'`
 * once Agent A and Agent B branches are integrated. Do not modify backend authority here.
 */

export type TaskStatus =
  | 'created'
  | 'validating'
  | 'queued'
  | 'starting'
  | 'running'
  | 'cancelling'
  | 'cancelled'
  | 'completed'
  | 'failed'
  | 'interrupted'
  | 'recovery_required'

export const TERMINAL_TASK_STATUSES: readonly TaskStatus[] = [
  'cancelled',
  'completed',
  'failed',
  'interrupted',
  'recovery_required'
]

export const ACTIVE_TASK_STATUSES: readonly TaskStatus[] = [
  'created',
  'validating',
  'queued',
  'starting',
  'running',
  'cancelling'
]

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

export interface ExecutionPageQuery {
  cursor?: string
  limit?: number
}

export interface TaskListQuery extends ExecutionPageQuery {
  projectId?: string
  chatId?: string
}

export interface ExecutionPage<T> {
  items: T[]
  nextCursor: string | null
}

export type ExecutionErrorCode = 'INVALID_ARGUMENT' | 'NOT_FOUND' | 'CONFLICT' | 'UNAVAILABLE'

export type ExecutionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ExecutionErrorCode; message: string } }

export interface ExecutionApi {
  listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>>
  getTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
  listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>>
  cancelTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
}

/**
 * Frontend consumer DTOs pending backend IPC contracts beyond EXECUTION_UI_CONTRACT.md v1.
 * These are strictly presentation inputs and never replace authoritative backend records.
 */

export type RuntimeLifecycleStatus =
  | 'available'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'stopped'
  | 'failed'
  | 'restricted'
  | 'unverified'

export interface RuntimeStatusRecord {
  runtimeId: RuntimeId
  displayName: string
  status: RuntimeLifecycleStatus
  policySummary: string
  capabilitySnapshot: CapabilitySnapshot | null
  lastCheckedAt: string | null
  activeTaskCount: number
  errorDetail: string | null
  isFixture: boolean
}

export interface ProposalStatusRecord {
  proposalId: string
  version: number
  contentHash: string
  status: ProposalStatus
  approvalId: string | null
  approvedRuntimeId: RuntimeId | null
  approvedWorkspace: 'local' | 'worktree' | null
  userGoal: string
  requiresApproval: boolean
  isComplexTask: boolean
  updatedAt: string
  planPath: string | null
  isFixture: boolean
}

export interface HistoricalDurationSample {
  runtimeId: RuntimeId
  durationMs: number
}
