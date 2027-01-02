import type { RuntimeId } from './omniharness'

export type TaskPermission = 'read-only' | 'controlled-edit'
export function isTaskPermission(value: unknown): value is TaskPermission {
  return value === 'read-only' || value === 'controlled-edit'
}

export type ApprovalStatus = 'approved' | 'rejected' | 'revoked' | 'superseded'
export type ProposalStatus = 'awaiting-approval' | ApprovalStatus
export type ApprovalRevocationReason = 'runtime_changed' | 'revision_started' | 'user_revoked'

export interface ProposalRef {
  readonly proposalId: string
  readonly version: number
  readonly contentHash: string
}

export interface IntentProposal {
  readonly proposalId: string
  readonly projectId: string | null
  readonly chatId: string
  readonly createdAt: string
  readonly latestVersion: number
  readonly status: ProposalStatus
}

export interface ProposalVersion extends ProposalRef {
  readonly content: string
  readonly permission: TaskPermission
  /** Legacy records require a new explicit permission review. */
  readonly permissionUnconfirmed?: true
  readonly parentVersion: number | null
  readonly createdAt: string
  readonly createdByRuntime: RuntimeId | 'user' | 'legacy'
  readonly taskContext: {
    readonly sourceUserItemId: string | null
    readonly userGoal: string
  }
}

/** B3 authorizes this complete proposal for a selected runtime/workspace policy.
 * File and operation scopes are additionally governed in later batches. */
export interface ApprovalScope {
  readonly permission: TaskPermission
  readonly permissionUnconfirmed?: true
  readonly projectId: string | null
  readonly chatId: string
  readonly runtimeId: RuntimeId
  readonly workspace: 'local' | 'worktree'
  readonly worktreeId: string | null
  readonly configurationFingerprint?: string
}

export interface ApprovalRecord extends ProposalRef {
  readonly approvalId: string
  readonly proposalVersion: number
  readonly decision: 'approve' | 'reject' | 'revoke' | 'supersede'
  readonly status: ApprovalStatus
  readonly decidedAt: string
  readonly approvedAt: string | null
  readonly approvedBy: 'local-user' | 'system'
  readonly approvalScope: ApprovalScope
  readonly previousApprovalId: string | null
  readonly reason?: ApprovalRevocationReason
}

export interface ProposalBuildRequest extends ProposalRef {
  readonly approvalId: string
}

/** Immutable, main-issued binding. ExecutionTask can reference it in B4. */
export interface ProposalBuildBinding extends ProposalBuildRequest {
  readonly approvalScope: ApprovalScope
  readonly executionWorktreeId?: string | null
}

export interface ProposalDocument {
  readonly schemaVersion: 1
  readonly proposal: IntentProposal
  readonly versions: readonly ProposalVersion[]
  readonly approvals: readonly ApprovalRecord[]
}

export interface ProposalReview {
  readonly document: ProposalDocument
  readonly scope: ApprovalScope | null
  readonly draftMatches: boolean
  readonly draftError?: string
  readonly latestApproval: ApprovalRecord | null
  readonly canBuild: boolean
}

export interface ProposalDecisionInput {
  readonly proposal: ProposalRef
  readonly decision: 'approve' | 'reject' | 'revoke'
  readonly expectedApprovalId: string | null
  readonly scope: ApprovalScope
}
