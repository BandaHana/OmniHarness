import type { CapabilityClass, CapabilityRoute, CapabilityRoutes, EnforcementAuthority, RuntimeId, Verification } from '@shared/omniharness'
import type { ProposalStatus, TaskPermission } from '@shared/proposals'
import {
  TERMINAL_TASK_STATUSES,
  type ExecutionEventDTO,
  type HistoricalDurationSample,
  type ProposalStatusRecord,
  type RuntimeLifecycleStatus,
  type RuntimeStatusRecord,
  type TaskDetail,
  type TaskStatus,
  type TaskSummary
} from './contract'

export type StatusTone = 'active' | 'ok' | 'warn' | 'danger' | 'neutral'
export type TaskStatusFilter = 'all' | 'active' | 'completed' | 'failed' | 'recovery' | 'cancelled'
export type RuntimeFilter = 'all' | RuntimeId
export type EventSourceFilter = 'all' | 'host' | 'workspace' | 'agent'

export interface TaskSummaryView {
  taskId: string
  shortTaskId: string
  title: string
  projectId: string | null
  chatId: string
  proposalVersion: number
  permission: TaskPermission | null
  runtimeId: RuntimeId
  runtimeLabel: string
  status: TaskStatus
  statusLabel: string
  statusTone: StatusTone
  isActive: boolean
  isTerminal: boolean
  isFailed: boolean
  needsRecovery: boolean
  canCancel: boolean
  progress: number | null
  createdAt: string
  startedAt: string | null
  updatedAt: string
  completedAt: string | null
  failureReason: string | null
  isFixture: boolean
}

export interface TaskDetailView extends TaskSummaryView {
  proposalId: string
  proposalContentHash: string
  shortContentHash: string
  approvalId: string
  capabilitySnapshotId: string
  runtimeSessionId: string | null
  workspaceId: string | null
  worktreePath: string | null
  baseCommit: string | null
  executionGeneration: number
  cancellationReason: string | null
  terminalTimingNote: string | null
}

export interface TimelineEventView {
  eventId: string
  sequence: number
  taskId: string
  runtimeId: RuntimeId
  eventType: ExecutionEventDTO['eventType']
  source: ExecutionEventDTO['source']
  evidence: ExecutionEventDTO['evidence']
  sourceCategory: 'agent' | 'host' | 'workspace'
  sourceLabel: string
  evidenceLabel: string
  isHostVerified: boolean
  isCritical: boolean
  isFoldable: boolean
  timestamp: string
  operation: string
  operationLabel: string
  filePath: string | null
  status: string
  statusTone: StatusTone
  result: string | null
  errorDetail: string | null
  metadata: Readonly<Record<string, string | number | boolean | null>>
  denialAuthority: 'host' | 'runtime' | 'os' | 'observed' | 'reported' | null
}

export type TimelineDisplayRow =
  | { kind: 'event'; event: TimelineEventView }
  | { kind: 'folded'; groupId: string; count: number; summary: string; events: TimelineEventView[] }

export interface WorkspaceChangeView {
  verifiedObservation: true
  eventId: string
  filePath: string
  changeStatus: string
  timestamp: string
  result: string | null
}

export interface AgentMentionedFileView {
  verifiedObservation: false
  eventId: string
  filePath: string
  operation: string
  status: string
  timestamp: string
}

export interface ExtractedChangesView {
  observedChanges: WorkspaceChangeView[]
  agentReportedPaths: AgentMentionedFileView[]
}

export interface CapabilityRouteView {
  route: string
  classification: CapabilityClass
  enforcementAuthority: EnforcementAuthority
  verification: Verification
  availability: CapabilityRoute['availability']
  limitations: readonly string[]
}

export interface CapabilityGroupView {
  key: keyof CapabilityRoutes
  label: string
  routes: CapabilityRouteView[]
}

export interface RuntimeStatusView {
  runtimeId: RuntimeId
  displayName: string
  status: RuntimeLifecycleStatus
  statusLabel: string
  statusTone: StatusTone
  isRestricted: boolean
  isFailed: boolean
  isAvailable: boolean
  isUnverified: boolean
  policySummary: string
  snapshotId: string | null
  observedAt: string | null
  lastCheckedAt: string | null
  activeTaskCount: number
  errorDetail: string | null
  capabilityGroups: CapabilityGroupView[]
  capabilityNotice: string | null
  isFixture: boolean
}

export interface ProposalStatusView {
  proposalId: string
  version: number
  contentHash: string
  shortContentHash: string
  status: ProposalStatus | 'bound'
  statusLabel: string
  statusTone: StatusTone
  approvalId: string | null
  approvedRuntimeId: RuntimeId | null
  approvedRuntimeLabel: string | null
  approvedWorkspace: 'local' | 'worktree' | null
  userGoal: string | null
  requiresApproval: boolean
  isComplexTask: boolean
  updatedAt: string | null
  planPath: string | null
  isFixture: boolean
}

export interface ReportedStepView {
  label: string
  status: string
  verified: false
}

export interface ProgressView {
  elapsedMs: number | null
  currentStage: string
  measuredProgress: number | null
  progressUnavailableReason: string | null
  historicalMedianMs: number | null
  historicalSampleCount: number
  etaMs: number | null
  etaUnavailableReason: string | null
  reportedSteps: ReportedStepView[]
  reportedStepsDisclaimer: string | null
}

export interface MonitorSummary {
  total: number
  running: number
  active: number
  failed: number
  needsRecovery: number
  completed: number
  cancelled: number
}

const RUNTIME_LABELS: Record<RuntimeId, string> = {
  'galaxy-native': 'Galaxy Native',
  'opencode-acp': 'OpenCode ACP',
  'codex-app-server': 'Codex App Server',
  'claude-agent-sdk': 'Claude Agent SDK'
}

const TASK_STATUS_META: Record<TaskStatus, { label: string; tone: StatusTone }> = {
  created: { label: 'Created', tone: 'neutral' },
  validating: { label: 'Validating', tone: 'active' },
  queued: { label: 'Queued', tone: 'neutral' },
  starting: { label: 'Starting', tone: 'active' },
  running: { label: 'Running', tone: 'active' },
  cancelling: { label: 'Cancelling', tone: 'warn' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  completed: { label: 'Completed', tone: 'ok' },
  failed: { label: 'Failed', tone: 'danger' },
  interrupted: { label: 'Interrupted', tone: 'warn' },
  recovery_required: { label: 'Recovery Required', tone: 'warn' }
}

const RUNTIME_STATUS_META: Record<RuntimeLifecycleStatus, { label: string; tone: StatusTone }> = {
  available: { label: 'Available', tone: 'ok' },
  starting: { label: 'Starting', tone: 'active' },
  running: { label: 'Running', tone: 'active' },
  stopping: { label: 'Stopping', tone: 'warn' },
  stopped: { label: 'Stopped', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  restricted: { label: 'Restricted', tone: 'warn' },
  unverified: { label: 'Unverified', tone: 'neutral' }
}

const PROPOSAL_STATUS_META: Record<ProposalStatus | 'bound', { label: string; tone: StatusTone }> = {
  'awaiting-approval': { label: 'Awaiting Approval', tone: 'warn' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'danger' },
  revoked: { label: 'Revoked', tone: 'warn' },
  superseded: { label: 'Superseded', tone: 'neutral' },
  bound: { label: 'Bound to Approval', tone: 'ok' }
}

const CAPABILITY_GROUP_LABELS: { key: keyof CapabilityRoutes; label: string }[] = [
  { key: 'fileReadCapability', label: 'File Read' },
  { key: 'fileWriteCapability', label: 'File Write' },
  { key: 'hostApprovalCapability', label: 'Host Approval' },
  { key: 'externalToolControl', label: 'External Tools' },
  { key: 'eventReportingCapability', label: 'Event Reporting' },
  { key: 'sessionResumeCapability', label: 'Session Resume' },
  { key: 'workspaceIsolationCapability', label: 'Workspace Isolation' }
]

const OPERATION_LABELS: Record<string, string> = {
  'task.created': 'Task created',
  'task.start': 'Task started',
  'task.cancel': 'Cancellation requested',
  'task.complete': 'Host run returned',
  'task.fail': 'Task failed',
  'task.interrupt': 'Task interrupted',
  'agent.start': 'Agent started task',
  'agent.analysis': 'Agent analysis',
  'agent.plan': 'Agent plan update',
  'agent.message': 'Agent message',
  'agent.complete': 'Agent reported completion',
  'agent.heartbeat': 'Agent heartbeat',
  'tool.read': 'Read file',
  'tool.grep': 'Search code',
  'tool.glob': 'Find files',
  'tool.list': 'List directory',
  'tool.edit': 'Edit file',
  'tool.call': 'Tool call',
  'permission.request': 'Permission requested',
  'permission.allow': 'Host allowed operation',
  'permission.deny': 'Host denied operation',
  'fs.write_text_file': 'Direct ACP file write',
  'fs.read_text_file': 'Direct ACP file read',
  'workspace.diff': 'Workspace file diff',
  'workspace.snapshot': 'Workspace checkpoint',
  'verify.command': 'Verification command',
  'runtime.error': 'Runtime error'
}

const FOLDABLE_AGENT_OPERATIONS = new Set([
  'agent.analysis',
  'agent.heartbeat',
  'tool.read',
  'tool.grep',
  'tool.glob',
  'tool.list'
])

const CRITICAL_STATUSES = new Set([
  'denied',
  'failed',
  'error',
  'cancelled',
  'interrupted',
  'recovery_required',
  'awaiting-approval',
  'allowed',
  'approved',
  'rejected',
  'revoked'
])

const ERROR_STATUSES = new Set(['failed', 'error', 'denied', 'interrupted', 'recovery_required'])
const TERMINAL_SET = new Set<TaskStatus>(TERMINAL_TASK_STATUSES)
const MIN_HISTORICAL_SAMPLES = 3

export function runtimeLabel(runtimeId: RuntimeId): string {
  return RUNTIME_LABELS[runtimeId] ?? runtimeId
}

export function shortId(id: string, length = 12): string {
  return id.length <= length ? id : `${id.slice(0, length)}…`
}

export function shortHash(hash: string): string {
  return hash.length <= 12 ? hash : hash.slice(0, 12)
}

export function isTerminalStatus(status: TaskStatus): boolean {
  return TERMINAL_SET.has(status)
}

export function mapTaskSummary(
  task: TaskSummary,
  options: { title?: string; isFixture?: boolean } = {}
): TaskSummaryView {
  const meta = TASK_STATUS_META[task.status] ?? { label: task.status, tone: 'neutral' as StatusTone }
  const isTerminal = isTerminalStatus(task.status)
  const isActive = !isTerminal
  const isFailed = task.status === 'failed' || task.status === 'interrupted'
  const needsRecovery = task.status === 'recovery_required' || task.status === 'interrupted'
  const canCancel = isActive && task.status !== 'cancelling'
  const defaultTitle = `${runtimeLabel(task.runtimeId)} · Proposal v${task.proposalVersion}`
  const progress =
    typeof task.progress === 'number' && Number.isFinite(task.progress) && task.progress >= 0 && task.progress <= 100
      ? Math.round(task.progress)
      : null

  return {
    taskId: task.taskId,
    shortTaskId: shortId(task.taskId, 14),
    title: options.title?.trim() || defaultTitle,
    projectId: task.projectId,
    chatId: task.chatId,
    proposalVersion: task.proposalVersion,
    permission: task.permission ?? null,
    runtimeId: task.runtimeId,
    runtimeLabel: runtimeLabel(task.runtimeId),
    status: task.status,
    statusLabel: meta.label,
    statusTone: meta.tone,
    isActive,
    isTerminal,
    isFailed,
    needsRecovery,
    canCancel,
    progress,
    createdAt: task.createdAt,
    startedAt: task.startedAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
    failureReason: task.failureReason,
    isFixture: options.isFixture === true
  }
}

export function mapTaskDetail(
  task: TaskDetail,
  options: { title?: string; isFixture?: boolean } = {}
): TaskDetailView {
  const base = mapTaskSummary(task, options)
  return {
    ...base,
    proposalId: task.proposalId,
    proposalContentHash: task.proposalContentHash,
    shortContentHash: shortHash(task.proposalContentHash),
    approvalId: task.approvalId,
    capabilitySnapshotId: task.capabilitySnapshotId,
    runtimeSessionId: task.runtimeSessionId,
    workspaceId: task.workspaceId,
    worktreePath: task.worktreePath,
    baseCommit: task.baseCommit,
    executionGeneration: task.executionGeneration,
    cancellationReason: task.cancellationReason,
    terminalTimingNote: task.completedAt
      ? 'completedAt records when the terminal status was persisted, not confirmation that all external runtime processes have exited.'
      : null
  }
}

function eventStatusTone(status: string): StatusTone {
  const normalized = status.toLowerCase()
  if (normalized === 'failed' || normalized === 'error') return 'danger'
  if (normalized === 'denied' || normalized === 'awaiting-approval' || normalized === 'interrupted' || normalized === 'recovery_required' || normalized === 'cancelling') return 'warn'
  if (normalized === 'completed' || normalized === 'allowed' || normalized === 'approved') return 'ok'
  if (normalized === 'started' || normalized === 'running' || normalized === 'requested' || normalized === 'changed' || normalized === 'observed') return 'active'
  return 'neutral'
}

export function mapTimelineEvent(event: ExecutionEventDTO): TimelineEventView {
  const sourceCategory =
    event.eventType === 'HostExecutionEvent'
      ? 'host'
      : event.eventType === 'WorkspaceChangeEvent'
        ? 'workspace'
        : 'agent'

  const sourceLabel =
    sourceCategory === 'host'
      ? 'Host Verified'
      : sourceCategory === 'workspace'
        ? 'Workspace Observed'
        : 'Agent Report'

  const evidenceLabel =
    sourceCategory === 'host'
      ? 'Host-recorded'
      : sourceCategory === 'workspace'
        ? 'Checkpoint observed'
        : 'Unverified self-report'

  const statusNormalized = event.status.toLowerCase()
  const isError = ERROR_STATUSES.has(statusNormalized)
  const isKnownFoldableOp = FOLDABLE_AGENT_OPERATIONS.has(event.operation)
  const isCritical =
    sourceCategory !== 'agent' ||
    CRITICAL_STATUSES.has(statusNormalized) ||
    event.operation === 'agent.start' ||
    event.operation === 'agent.complete' ||
    event.operation === 'runtime.error' ||
    !isKnownFoldableOp

  const isFoldable = sourceCategory === 'agent' && isKnownFoldableOp && !isCritical
  const rawError = event.metadata.error
  const errorDetail =
    typeof rawError === 'string' && rawError.trim().length > 0
      ? rawError
      : isError && event.result
        ? event.result
        : null

  const denied = statusNormalized === 'denied' || event.operation === 'permission.deny'
  // Only a host-recorded event can establish host or OS enforcement.
  const authority = event.metadata.authority
  const denialAuthority = !denied ? null
    : sourceCategory === 'workspace' ? 'observed'
      : sourceCategory === 'agent' ? 'reported'
        : authority === 'host' ? 'host'
          : authority === 'os' ? 'os'
            : authority === 'runtime' ? 'runtime' : 'reported'

  return {
    eventId: event.eventId,
    sequence: event.sequence,
    taskId: event.taskId,
    runtimeId: event.runtimeId,
    eventType: event.eventType,
    source: event.source,
    evidence: event.evidence,
    sourceCategory,
    sourceLabel,
    evidenceLabel,
    isHostVerified: sourceCategory === 'host',
    isCritical,
    isFoldable,
    timestamp: event.timestamp,
    operation: event.operation,
    operationLabel: event.operation === 'permission.deny' && sourceCategory !== 'host'
      ? 'Reported denial' : OPERATION_LABELS[event.operation] ?? event.operation,
    filePath: event.filePath,
    status: event.status,
    statusTone: eventStatusTone(event.status),
    result: event.result,
    errorDetail,
    denialAuthority,
    metadata: event.metadata
  }
}

export function sortTasks<T extends Pick<TaskSummary, 'createdAt' | 'taskId'>>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt)
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff
    if (b.createdAt !== a.createdAt) return b.createdAt.localeCompare(a.createdAt)
    return b.taskId.localeCompare(a.taskId)
  })
}

export function filterTasks(
  tasks: readonly TaskSummaryView[],
  filters: { statusFilter: TaskStatusFilter; runtimeFilter: RuntimeFilter; query: string }
): TaskSummaryView[] {
  const needle = filters.query.trim().toLowerCase()
  return tasks.filter((task) => {
    if (filters.runtimeFilter !== 'all' && task.runtimeId !== filters.runtimeFilter) return false
    if (filters.statusFilter === 'active' && !task.isActive) return false
    if (filters.statusFilter === 'completed' && task.status !== 'completed') return false
    if (filters.statusFilter === 'failed' && !task.isFailed) return false
    if (filters.statusFilter === 'recovery' && !task.needsRecovery) return false
    if (filters.statusFilter === 'cancelled' && task.status !== 'cancelled' && task.status !== 'cancelling') return false
    if (needle) {
      const haystack = `${task.title} ${task.taskId} ${task.chatId} ${task.runtimeLabel} v${task.proposalVersion} ${task.statusLabel} ${task.failureReason ?? ''}`.toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    return true
  })
}

export function summarizeMonitor(tasks: readonly TaskSummaryView[]): MonitorSummary {
  let running = 0
  let active = 0
  let failed = 0
  let needsRecovery = 0
  let completed = 0
  let cancelled = 0
  for (const task of tasks) {
    if (task.status === 'running') running++
    if (task.isActive) active++
    if (task.isFailed) failed++
    if (task.needsRecovery) needsRecovery++
    if (task.status === 'completed') completed++
    if (task.status === 'cancelled') cancelled++
  }
  return { total: tasks.length, running, active, failed, needsRecovery, completed, cancelled }
}

export function sortTimelineEvents(events: readonly ExecutionEventDTO[]): ExecutionEventDTO[] {
  return [...events].sort((a, b) => {
    if (a.sequence !== b.sequence) return a.sequence - b.sequence
    const timeDiff = Date.parse(a.timestamp) - Date.parse(b.timestamp)
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff
    if (a.timestamp !== b.timestamp) return a.timestamp.localeCompare(b.timestamp)
    return a.eventId.localeCompare(b.eventId)
  })
}

export function buildTimelineDisplayRows(
  events: readonly TimelineEventView[],
  options: {
    foldLowValue: boolean
    expandedGroupIds: Readonly<Record<string, boolean>>
    sourceFilter: EventSourceFilter
  }
): TimelineDisplayRow[] {
  const filtered = options.sourceFilter === 'all'
    ? events
    : events.filter((event) => event.sourceCategory === options.sourceFilter)

  if (!options.foldLowValue) {
    return filtered.map((event) => ({ kind: 'event', event }))
  }

  const rows: TimelineDisplayRow[] = []
  let buffer: TimelineEventView[] = []

  const flush = (): void => {
    if (buffer.length === 0) return
    if (buffer.length === 1) {
      rows.push({ kind: 'event', event: buffer[0] })
    } else {
      const first = buffer[0]
      const last = buffer[buffer.length - 1]
      const groupId = `fold:${first.eventId}:${last.eventId}`
      if (options.expandedGroupIds[groupId]) {
        rows.push({
          kind: 'folded',
          groupId,
          count: buffer.length,
          summary: `${buffer.length} low-value agent events expanded (#${first.sequence}–#${last.sequence})`,
          events: buffer
        })
      } else {
        rows.push({
          kind: 'folded',
          groupId,
          count: buffer.length,
          summary: `${buffer.length} low-value agent events folded (#${first.sequence}–#${last.sequence})`,
          events: buffer
        })
      }
    }
    buffer = []
  }

  for (const event of filtered) {
    if (event.isFoldable) {
      buffer.push(event)
    } else {
      flush()
      rows.push({ kind: 'event', event })
    }
  }
  flush()
  return rows
}

export function extractWorkspaceChanges(events: readonly ExecutionEventDTO[]): ExtractedChangesView {
  const observedChanges: WorkspaceChangeView[] = []
  const agentReportedPaths: AgentMentionedFileView[] = []

  for (const event of sortTimelineEvents(events)) {
    if (!event.filePath) continue
    if (event.eventType === 'WorkspaceChangeEvent') {
      observedChanges.push({
        verifiedObservation: true,
        eventId: event.eventId,
        filePath: event.filePath,
        changeStatus: event.status,
        timestamp: event.timestamp,
        result: event.result
      })
    } else if (event.eventType === 'AgentActivity') {
      agentReportedPaths.push({
        verifiedObservation: false,
        eventId: event.eventId,
        filePath: event.filePath,
        operation: event.operation,
        status: event.status,
        timestamp: event.timestamp
      })
    }
  }

  return { observedChanges, agentReportedPaths }
}

export function mapRuntimeStatus(record: RuntimeStatusRecord): RuntimeStatusView {
  const meta = RUNTIME_STATUS_META[record.status] ?? { label: record.status, tone: 'neutral' as StatusTone }
  const capabilityGroups: CapabilityGroupView[] = record.capabilitySnapshot
    ? CAPABILITY_GROUP_LABELS.map(({ key, label }) => ({
        key,
        label,
        routes: record.capabilitySnapshot![key].map((route) => ({
          route: route.route,
          classification: route.classification,
          enforcementAuthority: route.enforcementAuthority,
          verification: route.verification,
          availability: route.availability,
          limitations: route.limitations
        }))
      })).filter((group) => group.routes.length > 0)
    : []

  const capabilityNotice = record.capabilitySnapshot
    ? null
    : 'No backend capability snapshot available. Capabilities remain unverified and are not inferred from the runtime name.'

  return {
    runtimeId: record.runtimeId,
    displayName: record.displayName,
    status: record.status,
    statusLabel: meta.label,
    statusTone: meta.tone,
    isRestricted: record.status === 'restricted',
    isFailed: record.status === 'failed',
    isAvailable: record.status === 'available',
    isUnverified: record.status === 'unverified',
    policySummary: record.policySummary,
    snapshotId: record.capabilitySnapshot?.capabilitySnapshotId ?? null,
    observedAt: record.capabilitySnapshot?.observedAt ?? null,
    lastCheckedAt: record.lastCheckedAt,
    activeTaskCount: record.activeTaskCount,
    errorDetail: record.errorDetail,
    capabilityGroups,
    capabilityNotice,
    isFixture: record.isFixture
  }
}

export function mapProposalStatus(
  record: ProposalStatusRecord | null,
  fallbackTask?: TaskDetail
): ProposalStatusView | null {
  if (record) {
    const meta = PROPOSAL_STATUS_META[record.status] ?? { label: record.status, tone: 'neutral' as StatusTone }
    return {
      proposalId: record.proposalId,
      version: record.version,
      contentHash: record.contentHash,
      shortContentHash: shortHash(record.contentHash),
      status: record.status,
      statusLabel: meta.label,
      statusTone: meta.tone,
      approvalId: record.approvalId,
      approvedRuntimeId: record.approvedRuntimeId,
      approvedRuntimeLabel: record.approvedRuntimeId ? runtimeLabel(record.approvedRuntimeId) : null,
      approvedWorkspace: record.approvedWorkspace,
      userGoal: record.userGoal,
      requiresApproval: record.requiresApproval,
      isComplexTask: record.isComplexTask,
      updatedAt: record.updatedAt,
      planPath: record.planPath,
      isFixture: record.isFixture
    }
  }
  if (!fallbackTask) return null
  return {
    proposalId: fallbackTask.proposalId,
    version: fallbackTask.proposalVersion,
    contentHash: fallbackTask.proposalContentHash,
    shortContentHash: shortHash(fallbackTask.proposalContentHash),
    status: 'bound',
    statusLabel: 'Historical binding · current status unknown',
    statusTone: 'neutral',
    approvalId: fallbackTask.approvalId,
    approvedRuntimeId: fallbackTask.runtimeId,
    approvedRuntimeLabel: runtimeLabel(fallbackTask.runtimeId),
    approvedWorkspace: null,
    userGoal: null,
    requiresApproval: true,
    isComplexTask: true,
    updatedAt: fallbackTask.updatedAt,
    planPath: null,
    isFixture: false
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid]
}

function extractReportedSteps(events: readonly ExecutionEventDTO[]): ReportedStepView[] {
  const steps: ReportedStepView[] = []
  for (const event of sortTimelineEvents(events)) {
    if (event.eventType !== 'AgentActivity') continue
    if (event.operation === 'agent.plan' && typeof event.metadata.step === 'string' && event.metadata.step.trim()) {
      steps.push({
        label: event.metadata.step.trim(),
        status: event.status,
        verified: false
      })
    }
  }
  return steps
}

export function computeProgressView(
  task: Pick<TaskSummary, 'status' | 'runtimeId' | 'progress' | 'startedAt' | 'completedAt'>,
  events: readonly ExecutionEventDTO[],
  historySamples: readonly HistoricalDurationSample[] = [],
  nowMs: number = Date.now()
): ProgressView {
  const startedMs = task.startedAt ? Date.parse(task.startedAt) : NaN
  const completedMs = task.completedAt ? Date.parse(task.completedAt) : NaN
  const elapsedMs = Number.isFinite(startedMs)
    ? Math.max(0, (Number.isFinite(completedMs) ? completedMs : nowMs) - startedMs)
    : null

  const sorted = sortTimelineEvents(events)
  const latestHost = [...sorted].reverse().find((event) => event.eventType === 'HostExecutionEvent')
  const latestAgent = [...sorted].reverse().find((event) => event.eventType === 'AgentActivity')
  const stageSource = latestHost ?? latestAgent
  const stageMeta = TASK_STATUS_META[task.status] ?? { label: task.status, tone: 'neutral' as StatusTone }
  const currentStage = stageSource
    ? `${stageMeta.label} · ${OPERATION_LABELS[stageSource.operation] ?? stageSource.operation}`
    : stageMeta.label

  const measuredProgress =
    typeof task.progress === 'number' && Number.isFinite(task.progress) && task.progress >= 0 && task.progress <= 100
      ? Math.round(task.progress)
      : null

  const validSamples = historySamples
    .filter((sample) => sample.runtimeId === task.runtimeId && Number.isFinite(sample.durationMs) && sample.durationMs > 0)
    .map((sample) => sample.durationMs)

  const historicalMedianMs = validSamples.length >= MIN_HISTORICAL_SAMPLES ? median(validSamples) : null

  let etaMs: number | null = null
  let etaUnavailableReason: string | null = null
  if (task.status !== 'running') {
    etaUnavailableReason = 'Estimated time remaining unavailable (task is not actively running).'
  } else if (measuredProgress === null || measuredProgress <= 0 || measuredProgress >= 100) {
    etaUnavailableReason = 'Estimated time remaining unavailable (insufficient measured progress or historical data).'
  } else if (elapsedMs === null || elapsedMs <= 0) {
    etaUnavailableReason = 'Estimated time remaining unavailable (elapsed runtime not yet recorded).'
  } else if (historicalMedianMs === null) {
    etaUnavailableReason = 'Estimated time remaining unavailable (insufficient historical runtime samples).'
  } else {
    const projectedTotal = Math.round((elapsedMs / measuredProgress) * 100)
    const blendedTotal = Math.round((projectedTotal + historicalMedianMs) / 2)
    etaMs = Math.max(0, blendedTotal - elapsedMs)
  }

  const reportedSteps = extractReportedSteps(sorted)

  return {
    elapsedMs,
    currentStage,
    measuredProgress,
    progressUnavailableReason:
      measuredProgress === null ? 'Measured progress is not yet reported by the backend.' : null,
    historicalMedianMs,
    historicalSampleCount: validSamples.length,
    etaMs,
    etaUnavailableReason,
    reportedSteps,
    reportedStepsDisclaimer:
      reportedSteps.length > 0
        ? 'Agent-reported plan steps do not represent host-verified completion.'
        : null
  }
}
