import type { CapabilitySnapshot, RuntimeId } from '@shared/omniharness'
import type { ProposalStatus } from '@shared/proposals'

import type { ExecutionResult, TaskStatus } from '@shared/execution'
export type {
  ExecutionApi, ExecutionEventDTO, ExecutionEventOrigin, ExecutionPage, ExecutionPageQuery,
  ExecutionResult, TaskListQuery, TaskStatus, TaskSummary
} from '@shared/execution'

export type TaskDetail = import('@shared/b7C01').ExecutionTaskDetailView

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

export type ExecutionErrorCode = Extract<ExecutionResult<never>, { ok: false }>['error']['code']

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
