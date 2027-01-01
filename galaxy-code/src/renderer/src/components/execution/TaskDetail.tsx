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
import { useT } from '../../lib/i18n'
import { cn } from '../../lib/utils'
import { Button, CopyButton, IconButton, Segmented, Spinner } from '../ui'
import { ExecutionTimeline } from './ExecutionTimeline'
import type { TaskEstimate, TaskEvidenceProjection } from '@shared/executionExperience'
import { ProgressPanel } from './ProgressPanel'
import { TaskPermissionInfo } from '../TaskPermissionControl'
import { ProposalStatusCard } from './ProposalStatusCard'
import { formatUtcShort, isAbnormalTone, toneBadgeClass, toneDotClass, toneTextClass } from './statusStyles'

function recoveryReasonZh(reason: string): string {
  return reason
    .replace('Host restarted. No execution was resumed.', '应用已重启，任务未自动续跑。')
    .replace('Stored runtime session has no live host authorization.', '先前会话的宿主授权已失效。')
    .replace('Previous runtime termination is unconfirmed.', '应用无法确认先前的运行进程是否已退出。')
    .replace('Chat or runtime session is unavailable.', '对话或运行会话不可用。')
}

function taskStatusLabelZh(status: string, fallback: string): string {
  switch (status) {
    case 'created': return '已创建'
    case 'validating': return '校验中'
    case 'queued': return '排队中'
    case 'starting': return '启动中'
    case 'running': return '运行中'
    case 'cancelling': return '取消中'
    case 'cancelled': return '已取消'
    case 'completed': return '已完成'
    case 'failed': return '已失败'
    case 'interrupted': return '已中断'
    case 'recovery_required': return '需恢复核查'
    default: return fallback
  }
}

export function TaskDetail({
  task,
  proposal,
  progress,
  estimate,
  projection,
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
  recoveryPanel,
  onCancel,
  onToggleFoldLowValue,
  onToggleGroup,
  onSourceFilterChange,
  onLoadMoreEvents
}: {
  task: TaskDetailView
  proposal: ProposalStatusView | null
  progress: ProgressView
  estimate?: TaskEstimate | null
  projection?: TaskEvidenceProjection | null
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
  recoveryPanel?: ReactNode
  onOpenDiff?: (filePath: string) => void
  onCancel?: () => void
  onToggleFoldLowValue(next: boolean): void
  onToggleGroup(groupId: string): void
  onSourceFilterChange(filter: EventSourceFilter): void
  onLoadMoreEvents?: () => void
}): ReactNode {
  const [confirmCancel, setConfirmCancel] = useState(false)
  const t = useT()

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
              {isAbnormalTone(task.statusTone) ? (
                <span className={cn('rounded border px-1.5 py-0.5 text-[11px] font-medium', toneBadgeClass(task.statusTone))}>
                  {t(task.statusLabel, taskStatusLabelZh(task.status, task.statusLabel))}
                </span>
              ) : (
                <span className={cn('inline-flex items-center gap-1.5 text-[11.5px]', toneTextClass(task.statusTone))}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', toneDotClass(task.statusTone))} />
                  {t(task.statusLabel, taskStatusLabelZh(task.status, task.statusLabel))}
                </span>
              )}
              {task.isFixture && (
                <span className="rounded border border-line bg-hover px-1.5 py-0.5 text-[10.5px] text-subtle">
                  Fixture
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
              <span>{task.runtimeLabel}</span>
              <span className="text-subtle">·</span>
              <span>Proposal v{task.proposalVersion}</span>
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
                {t('Open Chat', '打开会话')}
              </Button>
            )}
            {task.canCancel && onCancel && !confirmCancel && (
              <Button size="sm" variant="danger" disabled={cancelling} onClick={() => setConfirmCancel(true)}>
                <StopCircle size={12.5} />
                {t('Cancel Task', '取消任务')}
              </Button>
            )}
            {task.canCancel && onCancel && confirmCancel && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={cancelling} onClick={() => setConfirmCancel(false)}>
                  {t('Keep', '继续保留')}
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
                  {cancelling ? t('Cancelling…', '正在取消…') : t('Confirm Cancel', '确认取消')}
                </Button>
              </div>
            )}
          </div>
        </div>

        {task.status === 'cancelling' && (
          <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12px] text-fg">
            <Spinner size={13} className="mt-0.5 text-warn" />
            <span>
              {t(
                'Cancellation accepted and authorization invalidated. Waiting for subsequent reads to confirm completion.',
                '已接受取消请求，后续操作授权已失效，正在等待确认结束。'
              )}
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
            { value: 'overview', label: t('Overview', '概览') },
            { value: 'execution', label: t('Execution', '时间线') },
            { value: 'changes', label: `${t('Changes', '变更与核对')} (${changes.observedChanges.length})` }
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
                    {task.needsRecovery ? t('Recovery review required', '需要恢复核查') : t('Task failure reason', '任务失败原因')}
                  </div>
                  <p className="selectable mt-0.5 whitespace-pre-wrap break-words text-muted">{task.needsRecovery ? t(task.failureReason, recoveryReasonZh(task.failureReason)) : task.failureReason}</p>
                  {task.needsRecovery && (
                    <p className="mt-1 text-[11.5px] text-subtle">
                      {t('Inspect workspace changes before starting a new Build with fresh approval.', '请先检查工作区变化，重新审批后再启动新任务。')}
                    </p>
                  )}
                </div>
              </div>
            )}

            {recoveryPanel}
            <ProgressPanel completed={task.status === 'completed'} progress={progress} estimate={estimate?.taskId === task.taskId && estimate.generation === task.executionGeneration ? estimate : null} fixture={isFixture} />
            {proposal && (
              <ProposalStatusCard
                proposal={proposal}
              />
            )}

            <section className="rounded-xl border border-line bg-elev p-3.5" aria-label={t('Workspace and runtime binding', '工作区与 Runtime 绑定')}>
              <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
                <GitBranch size={14} className="shrink-0 text-muted" />
                <span>{t('Runtime & Workspace', '运行环境与工作区')}</span>
              </div>
              <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2 text-[11.5px] @md:grid-cols-2">
                <div>
                  <dt className="text-subtle">Runtime</dt>
                  <dd className="text-fg">{task.runtimeLabel}</dd>
                </div>
                <div className="min-h-[36px]">
                  <dt className="text-subtle">{t('Approval status', '批准状态')}</dt>
                  <dd className="truncate text-fg">
                    {!isFixture && projection && projection.taskId === task.taskId && projection.generation === task.executionGeneration
                      ? `v${projection.approval.version} · ${projection.approval.admission}`
                      : !isFixture
                        ? <span className="text-subtle">{t('Unavailable', '暂不可用')}</span>
                        : `v${task.proposalVersion}`}
                  </dd>
                </div>
                <div className="@md:col-span-2">
                  <dt className="text-subtle">{t('Worktree Path', '工作区路径')}</dt>
                  <dd className="selectable break-all font-mono text-muted">{task.worktreePath ?? t('Project local workspace', '项目本地工作区')}</dd>
                </div>
              </dl>

              <div className="mt-3 border-t border-line pt-2.5">
                <TaskPermissionInfo permission={task.permission} />
              </div>

              <details className="mt-3 border-t border-line pt-2.5 text-[11.5px]">
                <summary className="cursor-pointer select-none text-subtle hover:text-fg">
                  {t('Technical & audit details', '技术与审计详情')}
                </summary>
                <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2 @md:grid-cols-2">
                  <div>
                    <dt className="text-subtle">{t('Task ID', '任务 ID')}</dt>
                    <dd className="flex items-center gap-1 font-mono text-muted" title={task.taskId}>
                      <span className="selectable truncate">{task.taskId}</span>
                      <CopyButton text={task.taskId} label="Copy task ID" size={11} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Execution Generation', '执行代际')}</dt>
                    <dd className="tabular-nums text-fg">{task.executionGeneration}</dd>
                  </div>
                  {!isFixture && projection && projection.taskId === task.taskId && projection.generation === task.executionGeneration && (
                    <>
                      <div>
                        <dt className="text-subtle">{t('Bound approval', '历史批准记录')}</dt>
                        <dd className="text-fg">v{projection.approval.version} · {projection.approval.historical}</dd>
                      </div>
                      <div>
                        <dt className="text-subtle">{t('Approval ID', '批准 ID')}</dt>
                        <dd className="selectable truncate font-mono text-muted" title={projection.approval.id}>{projection.approval.id}</dd>
                      </div>
                      <div>
                        <dt className="text-subtle">{t('Task-bound snapshot', '任务绑定快照')}</dt>
                        <dd className="selectable font-mono text-muted">{projection.capability.bound ? projection.capability.bound.policyVersion : t('Unknown', '未知')}</dd>
                      </div>
                      <div>
                        <dt className="text-subtle">{t('Latest observed policy', '最近观察策略')}</dt>
                        <dd className="selectable font-mono text-muted">{projection.capability.latestObserved ? projection.capability.latestObserved.policyVersion : t('Unknown', '未知')}</dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt className="text-subtle">{t('Capability Snapshot', '能力快照')}</dt>
                    <dd className="selectable truncate font-mono text-muted">{task.capabilitySnapshotId}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Runtime Session', 'Runtime 会话')}</dt>
                    <dd className="selectable truncate font-mono text-muted">{task.runtimeSessionId ?? t('Not yet bound', '尚未绑定')}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Workspace ID', '工作区 ID')}</dt>
                    <dd className="selectable truncate font-mono text-muted">{task.workspaceId ?? t('Not yet bound', '尚未绑定')}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Base Commit', '基线提交')}</dt>
                    <dd className="selectable font-mono text-muted">{task.baseCommit ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Created', '创建时间')}</dt>
                    <dd className="text-muted">{formatUtcShort(task.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Started', '开始时间')}</dt>
                    <dd className="text-muted">{formatUtcShort(task.startedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Updated', '更新时间')}</dt>
                    <dd className="text-muted">{formatUtcShort(task.updatedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">{t('Completed', '终态时间')}</dt>
                    <dd className="text-muted">{formatUtcShort(task.completedAt)}</dd>
                  </div>
                </dl>
                {task.terminalTimingNote && (
                  <p className="mt-2.5 border-t border-line pt-2 text-[11px] text-subtle">
                    {t(
                      task.terminalTimingNote,
                      '终态时间仅记录状态持久化时刻，不代表所有外部 Runtime 进程均已确认退出。'
                    )}
                  </p>
                )}
              </details>
            </section>
          </div>
        )}

        {detailTab === 'execution' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 divide-y divide-line overflow-hidden rounded-lg border border-line bg-elev @md:grid-cols-2 @md:divide-x @md:divide-y-0">
              <div className="min-w-0 p-3">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-fg">
                  <ShieldCheck size={13.5} className="shrink-0 text-ok" />
                  <span>{t('Latest Host-Verified Event', '最新宿主已验证事件')}</span>
                </div>
                {latestHostEvent ? (
                  <div className="mt-1.5 text-[12px]">
                    <div className="truncate font-medium text-fg">{latestHostEvent.operationLabel} · {latestHostEvent.status}</div>
                    <div className="mt-0.5 truncate text-[11.5px] text-muted">{latestHostEvent.result ?? latestHostEvent.evidenceLabel}</div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11.5px] text-subtle">{t('No host-recorded events yet.', '暂无宿主记录事件。')}</div>
                )}
              </div>

              <div className="min-w-0 bg-bg/50 p-3">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                  <Bot size={13.5} className="shrink-0 text-subtle" />
                  <span>{t('Latest Agent Self-Report (Unverified)', '最新 Agent 自报（未验证）')}</span>
                </div>
                {latestAgentEvent ? (
                  <div className="mt-1.5 text-[12px]">
                    <div className="truncate font-medium text-fg">{latestAgentEvent.operationLabel} · {latestAgentEvent.status}</div>
                    <div className="mt-0.5 truncate text-[11.5px] text-muted">{latestAgentEvent.result ?? latestAgentEvent.evidenceLabel}</div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11.5px] text-subtle">{t('No agent-reported activity yet.', '暂无 Agent 自报活动。')}</div>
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
            <section className="rounded-xl border border-line bg-elev p-3.5" aria-label={t('Workspace-observed file changes', '工作区观测到的文件变化')}>
              <div className="flex flex-wrap items-center gap-2">
                <FileDiff size={14} className="shrink-0 text-link" />
                <span className="text-[12.5px] font-medium text-fg">{t('Workspace-Observed Changes', '工作区观测变化')}</span>
                {onOpenDiff && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="ml-auto"
                    disabled={isFixture}
                    title={isFixture ? t('Git Diff opens real repository changes when connected to live workspace.', '连接真实工作区后可查看 Git Diff。') : t('Open Git Diff view', '打开 Git Diff 视图')}
                    onClick={() => onOpenDiff('')}
                  >
                    {t('Open Git Diff', '查看 Git Diff')}
                  </Button>
                )}
              </div>
              <p className="mt-1 text-[11.5px] text-subtle">
                {t(
                  'Snapshot diffs confirm a file changed between checkpoints, without attributing the change to a host approval or specific agent call.',
                  '对比检查点快照得出的文件变化。'
                )}
              </p>

              {changes.observedChanges.length === 0 ? (
                <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-5 text-center text-[12px] text-muted">
                  {t('No workspace checkpoint changes recorded for this task.', '没有记录到文件变化。')}
                </div>
              ) : (
                <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg">
                  {changes.observedChanges.map((change) =>
                    onOpenDiff && !isFixture ? (
                      <button
                        key={change.eventId}
                        type="button"
                        onClick={() => onOpenDiff(change.filePath)}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-[12px] transition-colors hover:bg-hover"
                      >
                        <span className="shrink-0 font-mono text-[11px] font-medium text-link">{change.changeStatus}</span>
                        <span className="min-w-0 flex-1 truncate font-mono text-fg" title={change.filePath}>
                          {change.filePath}
                        </span>
                        <span className="shrink-0 font-mono text-[10.5px] text-subtle">{formatUtcShort(change.timestamp)}</span>
                      </button>
                    ) : (
                      <div
                        key={change.eventId}
                        className="flex flex-wrap items-center gap-2.5 px-3 py-2 text-[12px]"
                      >
                        <span className="shrink-0 font-mono text-[11px] font-medium text-link">{change.changeStatus}</span>
                        <span className="selectable min-w-0 flex-1 truncate font-mono text-fg" title={change.filePath}>
                          {change.filePath}
                        </span>
                        <span className="shrink-0 font-mono text-[10.5px] text-subtle">{formatUtcShort(change.timestamp)}</span>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>

            {workspaceReview}

            <section className="rounded-xl border border-dashed border-line-strong bg-bg p-3.5" aria-label={t('Agent-reported file paths', 'Agent 自报文件路径')}>
              <div className="flex items-center gap-2">
                <Bot size={14} className="shrink-0 text-subtle" />
                <span className="text-[12.5px] font-medium text-muted">{t('Agent-Reported Paths (Not Workspace-Verified)', 'Agent 自报路径（未经工作区核验）')}</span>
              </div>
              {changes.agentReportedPaths.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-subtle">{t('No paths reported by agent activity events.', 'Agent 活动事件未上报文件路径。')}</p>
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
