import type { GalaxyApi } from './api'
import type {
  ExecutionApi,
  ExecutionEventDTO,
  ExecutionPage,
  ExecutionResult,
  ExecutionRuntimeSummary,
  TaskDetail,
  TaskSummary
} from './execution'
import type { CapabilityRoute, CapabilityRoutes, CapabilitySnapshot } from './omniharness'
import type { ProposalRef, ProposalStatus, ProposalVersion } from './proposals'
import type { AgentMode, PermissionMode } from './types'

/** C01 projections and future IPC signatures. No new methods are registered by this file. */
export type ExpectedFile =
  | { readonly kind: 'path'; readonly relativePath: string }
  | { readonly kind: 'module'; readonly label: string }
  | { readonly kind: 'unknown'; readonly reason: string }

export interface IntentSummary {
  readonly goal: string | null
  readonly expectedOutcome: string | null
  readonly steps: readonly string[] | null
  readonly expectedFiles: readonly ExpectedFile[] | null
  readonly assumptions: readonly string[] | null
  readonly uncertainties: readonly string[] | null
  readonly previousMisunderstanding?: string | null
  readonly correctionCategory?: CorrectionCategory | null
}

export interface IntentPreview {
  readonly version: ProposalVersion
  /** A read-only projection of sections of version.content. */
  readonly summary: IntentSummary
  readonly previewMarkdown: string | null
}

export type CorrectionCategory =
  | 'misunderstanding'
  | 'goal-mismatch'
  | 'missing-requirement'
  | 'outcome-change'

export interface CorrectionRequest {
  readonly chatId: string
  readonly expected: ProposalRef
  readonly category: CorrectionCategory
  readonly text: string
}

export type CorrectionReceipt = { readonly accepted: true }

export type BuildBlocker =
  | 'approval-required'
  | 'approval-consumed'
  | 'rejected'
  | 'revoked'
  | 'superseded'
  | 'scope-changed'
  | 'draft-changed'
  | 'busy'
  | 'unknown'

export interface ProposalVersionSummary {
  readonly ref: ProposalRef
  readonly parentVersion: number | null
  readonly createdAt: string
  readonly status: ProposalStatus
}

export interface ProposalReviewState {
  readonly governed: boolean
  readonly latest: {
    readonly ref: ProposalRef
    readonly status: ProposalStatus
    /** Null means no known proposal-level blocker. Main still checks admission at Build. */
    readonly buildBlocker: BuildBlocker | null
  } | null
  /** Historical references projected from Main's persisted proposal. */
  readonly versions?: readonly ProposalVersionSummary[]
  /** Null means Main found no current plan path available for explicit review. */
  readonly planPath?: string | null
  readonly correctionMode: 'native-plan' | 'codex-plan' | 'claude-plan' | 'switch-to-native' | 'unavailable'
}

type C01ErrorCode = Extract<ExecutionResult<never>, { ok: false }>['error']['code']
  | 'STALE_PROPOSAL'
  | 'BUSY'
  | 'RUNTIME_UNSUPPORTED'

export type C01Result<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: { readonly code: C01ErrorCode; readonly message: string } }

export type CapabilitySnapshotReference = CapabilitySnapshot['capabilitySnapshotId']
export type CapabilityRouteSummary = Pick<CapabilityRoute,
  'route' | 'classification' | 'executionOwner' | 'enforcementAuthority' |
  'availability' | 'phase' | 'enforcement' | 'verification' | 'limitations'> & {
  readonly category: keyof CapabilityRoutes
}
export type CapabilityObservation = Pick<CapabilitySnapshot, 'observedAt'> & {
  readonly routes: readonly CapabilityRouteSummary[]
}

export type RuntimeStatus = Readonly<ExecutionRuntimeSummary> & {
  readonly controls?: {
    readonly modes: readonly AgentMode[]
    readonly permissionModes: readonly PermissionMode[]
  } | null
  readonly currentCapability?: {
    readonly snapshotId: CapabilitySnapshotReference
    readonly routes: readonly CapabilityRouteSummary[]
  } | null
}

export type ExecutionFailureCode =
  | 'PROPOSAL_CHANGED'
  | 'RUNTIME_UNAVAILABLE'
  | 'WORKSPACE_UNAVAILABLE'
  | 'TERMINATION_UNCONFIRMED'
  | 'UNKNOWN'

export type ExecutionTaskSummaryView = Readonly<TaskSummary> & {
  readonly projectName?: string | null
  readonly chatTitle?: string | null
  readonly userGoal?: string | null
  /** Main maps an available diagnosis to an allowlisted code. */
  readonly failureCode?: ExecutionFailureCode | null
}

export type RecoveryAction = 'inspect-workspace' | 'review-proposal' | 'revise-proposal'

export interface RecoveryState {
  readonly termination: 'confirmed' | 'unconfirmed' | 'unknown'
  readonly actions: readonly RecoveryAction[]
}

export type ExecutionTaskDetailView = Readonly<TaskDetail> & ExecutionTaskSummaryView & {
  /** The version or approval bound at task creation remains in TaskDetail. */
  readonly proposalState?: {
    readonly boundApproval: 'confirmed' | 'unavailable'
    readonly versionRelation: 'current' | 'superseded' | 'unknown'
    readonly currentStateForBoundVersion: ProposalStatus | null
  } | null
  readonly executionCapabilitySnapshotId?: CapabilitySnapshotReference | null
  readonly admissionCapability?: CapabilityObservation | null
  readonly executionCapability?: CapabilityObservation | null
  readonly recovery?: RecoveryState | null
}

export type ProgressSnapshot = Readonly<Pick<TaskSummary, 'status' | 'startedAt' | 'completedAt'>>
export type EvidenceReference = Readonly<Pick<ExecutionEventDTO, 'taskId' | 'eventId'>>
export type WorkspaceChangeObservation = Readonly<Extract<ExecutionEventDTO, { eventType: 'WorkspaceChangeEvent' }>>
export type ProposalComparison = Awaited<ReturnType<GalaxyApi['proposals']['compare']>>

export interface ProposalComparisonRequest {
  readonly chatId: string
  /** Both references must have the same proposalId in this chat. */
  readonly from: ProposalRef
  readonly to: ProposalRef
}

/** Opt in only when an adapter implements these methods. GalaxyApi is unchanged in C01. */
type ExistingProposalApi = GalaxyApi['proposals']

export interface C01ProposalApi extends ExistingProposalApi {
  getPreview(chatId: string, proposal: ProposalRef): Promise<C01Result<IntentPreview>>
  getReviewState(chatId: string): Promise<C01Result<ProposalReviewState>>
  compareRefs(input: ProposalComparisonRequest): Promise<C01Result<ProposalComparison>>
  revise(input: CorrectionRequest): Promise<C01Result<CorrectionReceipt>>
}

export interface C01ExecutionApi extends Omit<ExecutionApi, 'listRuntimes' | 'listTasks' | 'getTask' | 'cancelTask'> {
  listRuntimes(): Promise<ExecutionResult<RuntimeStatus[]>>
  listTasks(query?: Parameters<ExecutionApi['listTasks']>[0]): Promise<ExecutionResult<ExecutionPage<ExecutionTaskSummaryView>>>
  getTask(taskId: string): Promise<ExecutionResult<ExecutionTaskDetailView>>
  cancelTask(taskId: string): Promise<ExecutionResult<ExecutionTaskDetailView>>
}
