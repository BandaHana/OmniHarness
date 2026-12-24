import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  FileDiff,
  GitBranch,
  MessageSquare,
  RotateCw,
  ShieldCheck,
  StopCircle,
  Wrench
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { TaskDetailTab } from '../../execution/executionStore'
import type {
  EventSourceFilter,
  ExtractedChangesView,
  ProgressView,
  ProposalStatusView,
  TaskDetailView,
  TimelineDisplayRow,
  TimelineEventView
} from '../../execution/viewModels'
import { cn } from '../../lib/utils'
import { Button, CopyButton, IconButton, Segmented, Spinner } from '../ui'
import { ExecutionTimeline } from './ExecutionTimeline'
import { ProgressPanel } from './ProgressPanel'
import { ProposalStatusCard } from './ProposalStatusCard'
import { formatUtcShort, toneBadgeClass } from './statusStyles'

export function TaskDetail({
  task,
  proposal,
  progress,
  timelineRows,
  latestHostEvent,
  latestAgentEvent,
  changes,
  detailTab,
  foldLowValue,
  expandedGroupIds,
  eventSourceFilter,
  hasMoreEvents = false,
  loading = false,
  cancelling = false,
  error = null,
  cancelError = null,
  isFixture = false,
  onBack,
  onRefresh,
  onDetailTabChange,
  onOpenChat,
  onOpenDiff,
  workspaceReview,
  onCancel,
  onToggleFoldLowValue,
  onToggleGroup,
  onSourceFilterChange,
  onLoadMoreEvents
}: {
  task: TaskDetailView
  proposal: ProposalStatusView | null
  progress: ProgressView
  timelineRows: readonly TimelineDisplayRow[]
  latestHostEvent: TimelineEventView | null
  latestAgentEvent: TimelineEventView | null
  changes: ExtractedChangesView
  detailTab: TaskDetailTab
  foldLowValue: boolean
  expandedGroupIds: Readonly<Record<string, boolean>>
  eventSourceFilter: EventSourceFilter
  hasMoreEvents?: boolean
  loading?: boolean
  cancelling?: boolean
  error?: string | null
  cancelError?: string | null
  isFixture?: boolean
  onBack?: () => void
  onRefresh?: () => void
  onDetailTabChange(tab: TaskDetailTab): void
  onOpenChat?: (chatId: string) => void
  workspaceReview?: ReactNode
  onOpenDiff?: (filePath: string) => void
  onCancel?: () => void
  onToggleFoldLowValue(next: boolean): void
  onToggleGroup(groupId: string): void
  onSourceFilterChange(filter: EventSourceFilter): void
  onLoadMoreEvents?: () => void
}): ReactNode {
  const [confirmCancel, setConfirmCancel] = useState(false)

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="shrink-0 space-y-2.5 border-b border-line p-3.5">
        <div className="flex items-start gap-2">
          {onBack && (
            <IconButton label="Back to task list" size="sm" onClick={onBack} className="mt-0.5 @2xl:hidden">
              <ArrowLeft size={14} />
            </IconButton>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[13.5px] font-semibold text-fg">{task.title}</h2>
              <span className={cn('rounded border px-1.5 py-0.5 text-[11px] font-medium', toneBadgeClass(task.statusTone))}>
                {task.statusLabel}
              </span>
              {task.isFixture && (
                <span className="rounded border border-line bg-hover px-1.5 py-0.5 text-[10.5px] text-subtle">
                  Fixture
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-muted">
              <span>{task.runtimeLabel}</span>
              <span className="text-subtle">·</span>
              <span>Proposal v{task.proposalVersion}</span>
              <span className="text-subtle">·</span>
              <span>Gen {task.executionGeneration}</span>
              <span className="text-subtle">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-subtle" title={task.taskId}>
                {task.shortTaskId}
                <CopyButton text={task.taskId} label="Copy task ID" size={11} />
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onRefresh && (
              <IconButton label="Refresh task" size="sm" disabled={loading} onClick={onRefresh}>
                {loading ? <Spinner size={12} /> : <RotateCw size={13} />}
              </IconButton>
            )}
            {onOpenChat && (
              <Button size="sm" variant="secondary" onClick={() => onOpenChat(task.chatId)}>
                <MessageSquare size={12.5} />
                Open Chat
              </Button>
            )}
            {task.canCancel && onCancel && !confirmCancel && (
              <Button size="sm" variant="danger" disabled={cancelling} onClick={() => setConfirmCancel(true)}>
                <StopCircle size={12.5} />
                Cancel Task
              </Button>
            )}
            {task.canCancel && onCancel && confirmCancel && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={cancelling} onClick={() => setConfirmCancel(false)}>
                  Keep
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={cancelling}
                  onClick={() => {
                    setConfirmCancel(false)
                    onCancel()
                  }}
                >
                  {cancelling ? 'Cancelling…' : 'Confirm Cancel'}
                </Button>
              </div>
            )}
          </div>
        </div>

        {task.status === 'cancelling' && (
          <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12px] text-fg">
            <Spinner size={13} className="mt-0.5 text-warn" />
            <span>
              Cancellation accepted and authorization invalidated. Waiting for subsequent reads to confirm completion.
              {task.cancellationReason ? ` (${task.cancellationReason})` : ''}
            </span>
          </div>
        )}

        {cancelError && (
          <div role="alert" className="rounded-lg border border-danger/30 bg-danger/8 px-3 py-2 text-[12px] text-danger">
            Cancel failed: {cancelError}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-danger/30 bg-danger/8 px-3 py-2 text-[12px] text-danger">
            {error}
          </div>
        )}

        <Segmented<TaskDetailTab>
          size="sm"
          value={detailTab}
          onChange={onDetailTabChange}
          options={[
            { value: 'overview', label: 'Overview' },
            { value: 'execution', label: 'Execution' },
            { value: 'changes', label: `Changes (${changes.observedChanges.length})` }
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
        {detailTab === 'overview' && (
          <div className="space-y-3">
            {task.failureReason && (
              <div
                className={cn(
                  'flex items-start gap-2 rounded-xl border p-3 text-[12px]',
                  task.needsRecovery ? 'border-warn/30 bg-warn/8 text-fg' : 'border-danger/30 bg-danger/8 text-fg'
                )}
              >
                {task.needsRecovery ? (
                  <Wrench size={14} className="mt-0.5 shrink-0 text-warn" />
                ) : (
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-danger" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {task.needsRecovery ? 'Recovery review required' : 'Task failure reason'}
                  </div>
                  <p className="selectable mt-0.5 whitespace-pre-wrap break-words text-muted">{task.failureReason}</p>
                  {task.needsRecovery && (
                    <p className="mt-1 text-[11.5px] text-subtle">
                      Inspect workspace changes before starting a new Build with fresh approval.
                    </p>
                  )}
                </div>
              </div>
            )}

            <ProgressPanel progress={progress} />

            {proposal && (
              <ProposalStatusCard
                proposal={proposal}
                onOpenChat={onOpenChat ? () => onOpenChat(task.chatId) : undefined}
              />
            )}

            <section className="rounded-xl border border-line bg-elev p-3.5" aria-label="Workspace and runtime binding">
              <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
                <GitBranch size={14} className="shrink-0 text-muted" />
                <span>Runtime &amp; Workspace Binding</span>
              </div>
              <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2 text-[11.5px] @md:grid-cols-2">
                <div>
                  <dt className="text-subtle">Runtime</dt>
                  <dd className="text-fg">{task.runtimeLabel} <span className="font-mono text-subtle">({task.runtimeId})</span></dd>
                </div>
                <div>
                  <dt className="text-subtle">Capability Snapshot</dt>
                  <dd className="selectable font-mono text-muted">{task.capabilitySnapshotId}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Runtime Session</dt>
                  <dd className="selectable font-mono text-muted">{task.runtimeSessionId ?? 'Not yet bound'}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Workspace ID</dt>
                  <dd className="selectable font-mono text-muted">{task.workspaceId ?? 'Not yet bound'}</dd>
                </div>
                <div className="@md:col-span-2">
                  <dt className="text-subtle">Worktree Path</dt>
                  <dd className="selectable break-all font-mono text-muted">{task.worktreePath ?? 'Project local workspace'}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Base Commit</dt>
                  <dd className="selectable font-mono text-muted">{task.baseCommit ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Execution Generation</dt>
                  <dd className="tabular-nums text-fg">{task.executionGeneration}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Created</dt>
                  <dd className="text-muted">{formatUtcShort(task.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Started</dt>
                  <dd className="text-muted">{formatUtcShort(task.startedAt)}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Updated</dt>
                  <dd className="text-muted">{formatUtcShort(task.updatedAt)}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Completed</dt>
                  <dd className="text-muted">{formatUtcShort(task.completedAt)}</dd>
                </div>
              </dl>
              {task.terminalTimingNote && (
                <p className="mt-2.5 border-t border-line pt-2 text-[11px] text-subtle">
                  {task.terminalTimingNote}
                </p>
              )}
            </section>
          </div>
        )}

        {detailTab === 'execution' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
              <div className="rounded-xl border border-line-strong bg-elev p-3">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-fg">
                  <ShieldCheck size={13.5} className="text-ok" />
                  <span>Latest Host-Verified Event</span>
                </div>
                {latestHostEvent ? (
                  <div className="mt-1.5 text-[12px]">
                    <div className="font-medium text-fg">{latestHostEvent.operationLabel} · {latestHostEvent.status}</div>
                    <div className="mt-0.5 text-[11.5px] text-muted">{latestHostEvent.result ?? latestHostEvent.evidenceLabel}</div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11.5px] text-subtle">No host-recorded events yet.</div>
                )}
              </div>

              <div className="rounded-xl border border-dashed border-line-strong bg-bg p-3">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                  <Bot size={13.5} className="text-subtle" />
                  <span>Latest Agent Self-Report (Unverified)</span>
                </div>
                {latestAgentEvent ? (
                  <div className="mt-1.5 text-[12px]">
                    <div className="font-medium text-fg">{latestAgentEvent.operationLabel} · {latestAgentEvent.status}</div>
                    <div className="mt-0.5 text-[11.5px] text-muted">{latestAgentEvent.result ?? latestAgentEvent.evidenceLabel}</div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11.5px] text-subtle">No agent-reported activity yet.</div>
                )}
              </div>
            </div>

            <ExecutionTimeline
              rows={timelineRows}
              expandedGroupIds={expandedGroupIds}
              foldLowValue={foldLowValue}
              sourceFilter={eventSourceFilter}
              hasMore={hasMoreEvents}
              loading={loading}
              onToggleFoldLowValue={onToggleFoldLowValue}
              onToggleGroup={onToggleGroup}
              onSourceFilterChange={onSourceFilterChange}
              onLoadMore={onLoadMoreEvents}
            />
          </div>
        )}

        {detailTab === 'changes' && (
          <div className="space-y-3">
            <section className="rounded-xl border border-line bg-elev p-3.5" aria-label="Workspace-observed file changes">
              <div className="flex flex-wrap items-center gap-2">
                <FileDiff size={14} className="shrink-0 text-link" />
                <span className="text-[12.5px] font-medium text-fg">Workspace-Observed Changes</span>
                <span className="rounded border border-link/30 bg-link/8 px-1.5 py-0.5 text-[10.5px] text-link">
                  Checkpoint observed
                </span>
                {onOpenDiff && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="ml-auto"
                    disabled={isFixture}
                    title={isFixture ? 'Git Diff opens real repository changes when connected to live workspace.' : 'Open Git Diff view'}
                    onClick={() => onOpenDiff('')}
                  >
                    Open Git Diff
                  </Button>
                )}
              </div>
              <p className="mt-1 text-[11.5px] text-subtle">
                Snapshot diffs confirm a file changed between checkpoints, without attributing the change to a host approval or specific agent call.
              </p>

              {changes.observedChanges.length === 0 ? (
                <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-5 text-center text-[12px] text-muted">
                  No workspace checkpoint changes recorded for this task.
                </div>
              ) : (
                <div className="mt-3 space-y-1.5">
                  {changes.observedChanges.map((change) => (
                    <div
                      key={change.eventId}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-[12px]"
                    >
                      <span className="rounded border border-link/30 bg-link/8 px-1.5 py-0.5 text-[10.5px] text-link">
                        {change.changeStatus}
                      </span>
                      <span className="selectable min-w-0 flex-1 truncate font-mono text-fg" title={change.filePath}>
                        {change.filePath}
                      </span>
                      <span className="font-mono text-[10.5px] text-subtle">{formatUtcShort(change.timestamp)}</span>
                      {onOpenDiff && !isFixture && (
                        <Button size="sm" variant="ghost" onClick={() => onOpenDiff(change.filePath)}>
                          View
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {workspaceReview}

            <section className="rounded-xl border border-dashed border-line-strong bg-bg p-3.5" aria-label="Agent-reported file paths">
              <div className="flex items-center gap-2">
                <Bot size={14} className="shrink-0 text-subtle" />
                <span className="text-[12.5px] font-medium text-muted">Agent-Reported Paths (Not Workspace-Verified)</span>
              </div>
              {changes.agentReportedPaths.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-subtle">No paths reported by agent activity events.</p>
              ) : (
                <div className="mt-2 space-y-1">
                  {changes.agentReportedPaths.map((entry) => (
                    <div key={entry.eventId} className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
                      <span className="font-mono text-fg">{entry.filePath}</span>
                      <span className="text-subtle">{entry.operation}</span>
                      <span className="text-subtle">{entry.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
