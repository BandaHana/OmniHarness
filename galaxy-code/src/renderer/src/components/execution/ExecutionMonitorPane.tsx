import type { TaskEstimate, TaskEvidenceProjection } from '@shared/executionExperience'
import type { TaskWorkspaceReview } from '@shared/execution'
import { DiffView } from '../DiffView'
import { TaskWorkspaceReviewSummary } from './TaskWorkspaceReviewSummary'
import { FlaskConical, RotateCw, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useT } from '../../lib/i18n'
import { formatRelativeDisplayPath } from '../../lib/textFormat'
import {
  useExecutionStore,
  startExecutionMonitorPolling,
  type DataSourcePreference,
  type ExecutionMonitorTab,
  type TaskDetailTab
} from '../../execution/executionStore'
import { FIXTURE_ALL_RUNTIME_STATES, FIXTURE_HISTORY_SAMPLES, FIXTURE_NOTICE, FIXTURE_TASK_TITLES } from '../../execution/fixtures'
import {
  buildTimelineDisplayRows,
  computeProgressView,
  extractWorkspaceChanges,
  filterTasks,
  mapProposalStatus,
  mapRuntimeStatus,
  mapTaskDetail,
  mapTaskSummary,
  mapTimelineEvent,
  sortTimelineEvents,
  summarizeMonitor,
  type EventSourceFilter,
  type RuntimeFilter,
  type TaskStatusFilter
} from '../../execution/viewModels'
import type {
  ExecutionEventDTO,
  ProposalStatusRecord,
  RuntimeStatusRecord,
  TaskDetail as TaskDetailRecord,
  TaskSummary
} from '../../execution/contract'
import { useStore } from '../../store'
import { cn } from '../../lib/utils'
import { Button, Dropdown, IconButton, Segmented, Skeleton } from '../ui'
import { RuntimeStatusPanel, RuntimeStatusStrip } from './RuntimeStatusPanel'
import { TaskDetail } from './TaskDetail'
import { RecoveryPanel } from './RecoveryPanel'
import { ExperienceHistorySearch } from './ExperienceHistorySearch'
import { RuntimeHandoffPanel } from './RuntimeHandoffPanel'
import { ScopeVerificationPanel } from './ScopeVerificationPanel'
import { TaskList } from './TaskList'

export interface ExecutionMonitorViewProps {
  sourcePreference: DataSourcePreference
  isFixture: boolean
  activeTab: ExecutionMonitorTab
  detailTab: TaskDetailTab
  tasks: readonly TaskSummary[]
  selectedTaskId: string | null
  selectedTaskDetail: TaskDetailRecord | null
  events: readonly ExecutionEventDTO[]
  runtimes: readonly RuntimeStatusRecord[]
  proposalStatus: ProposalStatusRecord | null
  statusFilter: TaskStatusFilter
  runtimeFilter: RuntimeFilter
  searchQuery: string
  showTaskIds: boolean
  foldLowValueEvents: boolean
  expandedFoldGroups: Readonly<Record<string, boolean>>
  eventSourceFilter: EventSourceFilter
  showAllRuntimeFixtures: boolean
  nextTasksCursor: string | null
  nextEventsCursor: string | null
  loadingTasks: boolean
  loadingDetail: boolean
  cancellingTaskId: string | null
  error: string | null
  detailError: string | null
  cancelError: string | null
  runtimeError?: string | null
  onRefresh(): void
  onSourcePreferenceChange(pref: DataSourcePreference): void
  onResetFixtures(): void
  onActiveTabChange(tab: ExecutionMonitorTab): void
  onDetailTabChange(tab: TaskDetailTab): void
  onSelectTask(taskId: string | null): void
  onOpenChat?: (chatId: string) => void
  onOpenDiff?: (filePath: string) => void
  workspaceReview?: ReactNode
  recoveryPanel?: ReactNode
  estimate?: TaskEstimate | null
  projection?: TaskEvidenceProjection | null
  historySearch?: ReactNode
  onCancelSelectedTask(): void
  onStatusFilterChange(filter: TaskStatusFilter): void
  onRuntimeFilterChange(filter: RuntimeFilter): void
  onSearchQueryChange(query: string): void
  onToggleTaskIds(show: boolean): void
  onToggleFoldLowValue(fold: boolean): void
  onToggleFoldGroup(groupId: string): void
  onEventSourceFilterChange(filter: EventSourceFilter): void
  onToggleAllRuntimeFixtures(): void
  onLoadMoreTasks(): void
  onLoadMoreEvents(): void
}

export function ExecutionMonitorView(props: ExecutionMonitorViewProps): ReactNode {
  const mappedTasks = useMemo(
    () =>
      props.tasks.map((task) =>
        mapTaskSummary(task, {
          title: props.isFixture ? FIXTURE_TASK_TITLES[task.taskId] : undefined,
          isFixture: props.isFixture
        })
      ),
    [props.tasks, props.isFixture]
  )

  const summary = useMemo(() => summarizeMonitor(mappedTasks), [mappedTasks])

  const filteredTasks = useMemo(
    () =>
      filterTasks(mappedTasks, {
        statusFilter: props.statusFilter,
        runtimeFilter: props.runtimeFilter,
        query: props.searchQuery
      }),
    [mappedTasks, props.statusFilter, props.runtimeFilter, props.searchQuery]
  )

  const completedRuntimes = useMemo(() => new Set(props.tasks
    .filter(task => task.status === 'completed').map(task => task.runtimeId)), [props.tasks])

  const runtimeViews = useMemo(() => {
    const source = props.isFixture && props.showAllRuntimeFixtures
      ? FIXTURE_ALL_RUNTIME_STATES
      : props.runtimes
    return source.map(mapRuntimeStatus)
  }, [props.isFixture, props.showAllRuntimeFixtures, props.runtimes])

  const stripRuntimes = useMemo(() => props.runtimes.map(mapRuntimeStatus), [props.runtimes])

  const detailView = useMemo(
    () =>
      props.selectedTaskDetail
        ? mapTaskDetail(props.selectedTaskDetail, {
            title: props.isFixture ? FIXTURE_TASK_TITLES[props.selectedTaskDetail.taskId] : undefined,
            isFixture: props.isFixture
          })
        : null,
    [props.selectedTaskDetail, props.isFixture]
  )

  const sortedEvents = useMemo(() => sortTimelineEvents(props.events), [props.events])
  const eventViews = useMemo(() => sortedEvents.map(mapTimelineEvent), [sortedEvents])

  const timelineRows = useMemo(
    () =>
      buildTimelineDisplayRows(eventViews, {
        foldLowValue: props.foldLowValueEvents,
        expandedGroupIds: props.expandedFoldGroups,
        sourceFilter: props.eventSourceFilter
      }),
    [eventViews, props.foldLowValueEvents, props.expandedFoldGroups, props.eventSourceFilter]
  )

  const latestHostEvent = useMemo(
    () => [...eventViews].reverse().find((event) => event.sourceCategory === 'host') ?? null,
    [eventViews]
  )

  const latestAgentEvent = useMemo(
    () => [...eventViews].reverse().find((event) => event.sourceCategory === 'agent') ?? null,
    [eventViews]
  )

  const changes = useMemo(() => extractWorkspaceChanges(sortedEvents), [sortedEvents])

  const proposalView = useMemo(
    () => mapProposalStatus(props.proposalStatus, props.selectedTaskDetail ?? undefined),
    [props.proposalStatus, props.selectedTaskDetail]
  )

  const progressView = useMemo(
    () =>
      props.selectedTaskDetail
        ? computeProgressView(
            props.selectedTaskDetail,
            sortedEvents,
            props.isFixture ? FIXTURE_HISTORY_SAMPLES : []
          )
        : null,
    [props.selectedTaskDetail, sortedEvents, props.isFixture]
  )

  const attentionCount = summary.failed + summary.needsRecovery
  const t = useT()
  const [searchOpen, setSearchOpen] = useState(false)

  return (
    <div className="@container flex h-full min-h-0 flex-col bg-bg text-fg">
      <header className="shrink-0 space-y-1.5 border-b border-line bg-bg px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="min-w-0 text-[13.5px] font-semibold text-fg">{t('Execution Monitor', '执行监控')}</h1>
          <div className="flex items-center gap-2 text-[11.5px] tabular-nums text-muted">
            <span>
              {summary.running > 0 ? `${summary.running} ${t('running', '运行中')} · ` : ''}
              {summary.total} {t('tasks', '个任务')}
            </span>
            {attentionCount > 0 && (
              <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0 text-[11px] font-medium text-warn">
                {attentionCount} {t('attention', '项异常')}
              </span>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Segmented<ExecutionMonitorTab>
              size="sm"
              value={props.activeTab}
              onChange={props.onActiveTabChange}
              options={[
                { value: 'tasks', label: t('Tasks', '任务') },
                { value: 'runtimes', label: t('Runtimes', '运行环境') }
              ]}
            />
            {props.historySearch && (
              <button
                type="button"
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen((open) => !open)}
                className={cn(
                  'inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11.5px] transition-colors',
                  searchOpen ? 'border-accent/40 bg-active text-accent' : 'border-line bg-elev text-muted hover:bg-hover hover:text-fg'
                )}
              >
                <Search size={12} />
                <span>{t('History', '项目检索')}</span>
              </button>
            )}
            {import.meta.env.DEV && import.meta.env.VITE_EXECUTION_FIXTURES === '1' && <Dropdown<DataSourcePreference>
              label="Data source"
              value={props.sourcePreference}
              options={[
                { value: 'auto', label: 'Electron IPC' },
                { value: 'fixture', label: 'Fixtures' }
              ]}
              onChange={props.onSourcePreferenceChange}
              className="h-6.5 border border-line text-[11.5px]"
            />}
            <IconButton label={t('Refresh execution monitor', '刷新执行监控')} size="sm" onClick={props.onRefresh}>
              <RotateCw size={13} />
            </IconButton>
          </div>
        </div>

        <RuntimeStatusStrip completedRuntimes={completedRuntimes} runtimes={stripRuntimes} />

        {props.isFixture && (
          <div
            role="status"
            data-fixture-banner="true"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/30 bg-warn/8 px-2.5 py-1.5 text-[11.5px] text-fg"
          >
            <FlaskConical size={13} className="shrink-0 text-warn" />
            <span className="min-w-0 flex-1">
              {FIXTURE_NOTICE}
            </span>
            <Button size="sm" variant="ghost" onClick={props.onResetFixtures}>
              Reset fixtures
            </Button>
          </div>
        )}
      </header>

      {props.historySearch && searchOpen && (
        <div className="max-h-[240px] shrink-0 overflow-y-auto border-b border-line bg-elev px-3.5 py-2.5">
          {props.historySearch}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {props.activeTab === 'runtimes' ? (
          <div className="h-full overflow-y-auto">
            {(props.runtimeError || props.error) && <div role="alert" className="p-3 text-danger">{props.runtimeError || props.error}</div>}
            <RuntimeStatusPanel
              completedRuntimes={completedRuntimes}
              runtimes={runtimeViews}
              showAllFixtureStates={props.showAllRuntimeFixtures}
              canToggleFixtureStates={props.isFixture}
              onToggleAllFixtureStates={props.onToggleAllRuntimeFixtures}
            />
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col @2xl:flex-row">
            <div
              className={cn(
                'min-h-0 flex-1 border-line @2xl:w-[310px] @2xl:flex-none @2xl:border-r',
                props.selectedTaskId && 'hidden @2xl:block'
              )}
            >
              <TaskList
                tasks={filteredTasks}
                selectedTaskId={props.selectedTaskId}
                statusFilter={props.statusFilter}
                runtimeFilter={props.runtimeFilter}
                searchQuery={props.searchQuery}
                showTaskIds={props.showTaskIds}
                loading={props.loadingTasks}
                error={props.error}
                hasMore={Boolean(props.nextTasksCursor)}
                onSelectTask={(id) => props.onSelectTask(id)}
                onOpenChat={props.onOpenChat}
                onStatusFilterChange={props.onStatusFilterChange}
                onRuntimeFilterChange={props.onRuntimeFilterChange}
                onSearchQueryChange={props.onSearchQueryChange}
                onToggleTaskIds={props.onToggleTaskIds}
                onRetry={props.onRefresh}
                onLoadMore={props.onLoadMoreTasks}
              />
            </div>

            <div className={cn('min-h-0 min-w-0 flex-1', !props.selectedTaskId && 'hidden @2xl:block')}>
              {detailView && progressView ? (
                <TaskDetail
                  task={detailView}
                  proposal={proposalView}
                  progress={progressView}
                  estimate={props.estimate}
                  projection={props.projection}
                  timelineRows={timelineRows}
                  latestHostEvent={latestHostEvent}
                  latestAgentEvent={latestAgentEvent}
                  changes={changes}
                  detailTab={props.detailTab}
                  foldLowValue={props.foldLowValueEvents}
                  expandedGroupIds={props.expandedFoldGroups}
                  eventSourceFilter={props.eventSourceFilter}
                  hasMoreEvents={Boolean(props.nextEventsCursor)}
                  loading={props.loadingDetail}
                  cancelling={props.cancellingTaskId === detailView.taskId}
                  error={props.detailError}
                  cancelError={props.cancelError}
                  isFixture={props.isFixture}
                  onBack={() => props.onSelectTask(null)}
                  onRefresh={props.onRefresh}
                  onDetailTabChange={props.onDetailTabChange}
                  onOpenChat={props.onOpenChat}
                  onOpenDiff={props.onOpenDiff}
                  workspaceReview={props.workspaceReview}
                  recoveryPanel={props.recoveryPanel}
                  onCancel={props.onCancelSelectedTask}
                  onToggleFoldLowValue={props.onToggleFoldLowValue}
                  onToggleGroup={props.onToggleFoldGroup}
                  onSourceFilterChange={props.onEventSourceFilterChange}
                  onLoadMoreEvents={props.onLoadMoreEvents}
                />
              ) : props.selectedTaskId && props.loadingDetail ? (
                <div className="flex h-full min-h-0 flex-col bg-bg" aria-busy="true">
                  <span className="sr-only">{t('Loading task detail…', '正在加载任务详情…')}</span>
                  <div className="shrink-0 space-y-2.5 border-b border-line p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Skeleton className="h-4.5 w-56 max-w-full" />
                        <Skeleton className="h-3.5 w-36" />
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Skeleton className="h-6.5 w-16 rounded-md" />
                        <Skeleton className="h-6.5 w-16 rounded-md" />
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Skeleton className="h-6 w-14 rounded-md" />
                      <Skeleton className="h-6 w-16 rounded-md" />
                      <Skeleton className="h-6 w-20 rounded-md" />
                    </div>
                  </div>
                  <div className="space-y-3 p-3.5">
                    <div className="grid grid-cols-1 divide-y divide-line overflow-hidden rounded-lg border border-line bg-elev @md:grid-cols-3 @md:divide-x @md:divide-y-0">
                      <div className="space-y-1.5 px-3 py-2.5">
                        <Skeleton className="h-3 w-16" />
                        <Skeleton className="h-4 w-12" />
                      </div>
                      <div className="space-y-1.5 px-3 py-2.5">
                        <Skeleton className="h-3 w-16" />
                        <Skeleton className="h-4 w-14" />
                      </div>
                      <div className="space-y-1.5 px-3 py-2.5">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-16" />
                      </div>
                    </div>
                    <div className="space-y-2.5 rounded-lg border border-line bg-elev p-3.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3.5 w-1/2" />
                      <Skeleton className="h-3.5 w-3/4" />
                      <Skeleton className="h-3.5 w-2/5" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center">
                  <div>
                    {props.selectedTaskId ? (
                      <>
                        {props.detailError && <div role="alert" className="mb-2 text-[12px] text-danger">{props.detailError}</div>}
                        <Button size="sm" onClick={() => props.onSelectTask(null)}>{t('Back to tasks', '返回任务列表')}</Button>
                      </>
                    ) : <div className="text-[13px] font-medium text-fg">{t('Select an execution task', '请选择一个执行任务')}</div>}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function ExecutionMonitorPane({ visible }: { visible: boolean }): ReactNode {
  const t = useT()
  const state = useExecutionStore()
  const [estimate, setEstimate] = useState<TaskEstimate | null>(null)
  const [projection, setProjection] = useState<TaskEvidenceProjection | null>(null)
  const activeChatId = useStore((s) => s.activeChatId)
  const selected = state.selectedTaskDetail
  useEffect(() => {
    setEstimate(null)
    setProjection(null)
    if (!visible || state.isFixture || !selected) return
    let current = true
    let timer: number | undefined
    let expiry: number | undefined
    const load = async () => {
      try {
        const [eta, evidence] = await Promise.all([
          window.galaxy.experience.estimate(selected.taskId, selected.executionGeneration),
          window.galaxy.experience.projection(selected.taskId)
        ])
        if (!current) return
        if (expiry !== undefined) window.clearTimeout(expiry)
        if (eta.taskId === selected.taskId && eta.generation === selected.executionGeneration && Date.parse(eta.expiresAt) > Date.now()) {
          setEstimate(eta)
          expiry = window.setTimeout(() => setEstimate(null), Math.max(0, Date.parse(eta.expiresAt) - Date.now()))
        } else setEstimate(null)
        setProjection(evidence.taskId === selected.taskId && evidence.generation === selected.executionGeneration ? evidence : null)
      } catch { if (current) { setEstimate(null); setProjection(null) } }
      if (current && selected.status === 'running') timer = window.setTimeout(() => void load(), 10000)
    }
    void load()
    return () => { current = false; if (timer !== undefined) window.clearTimeout(timer); if (expiry !== undefined) window.clearTimeout(expiry) }
  }, [visible, state.isFixture, selected?.taskId, selected?.executionGeneration, selected?.status])
  const workspaceRequest = useRef(0)
  const [review, setReview] = useState<{ taskId: string; data: TaskWorkspaceReview } | null>(null)
  const [reviewError, setReviewError] = useState<{ taskId: string; message: string } | null>(null)
  const [reviewLoading, setReviewLoading] = useState<string | null>(null)
  useEffect(() => {
    setReview(null)
    setReviewError(null)
    setReviewLoading(null)
    return () => { workspaceRequest.current++ }
  }, [visible, state.selectedTaskId, state.sourcePreference])

  useEffect(() => {
    if (!visible) return
    void state.loadTasks(true)
    void state.loadRuntimes()
    return state.deactivate
  }, [visible, state.deactivate])

  useEffect(() => startExecutionMonitorPolling(visible, state.isFixture), [visible, state.isFixture])

  const openChat = (chatId: string): void => {
    const appStore = useStore.getState()
    if (appStore.chats[chatId]) {
      appStore.selectChat(chatId)
    } else {
      appStore.notify(`Chat "${chatId}" is not available in this workspace.`, 'info')
    }
  }

  const openDiff = async (filePath: string): Promise<void> => {
    const taskId = state.selectedTaskDetail?.taskId
    if (!taskId || state.isFixture) return
    const request = ++workspaceRequest.current
    const isCurrent = () => request === workspaceRequest.current && useExecutionStore.getState().selectedTaskId === taskId
    try {
      if (filePath) {
        const result = await window.galaxy.execution.resolveWorkspaceFile(taskId, filePath)
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
        if (isCurrent()) useStore.getState().openFile(result.data)
      } else {
        setReview(null)
        setReviewError(null)
        setReviewLoading(taskId)
        const result = await window.galaxy.execution.reviewWorkspace(taskId)
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
        if (isCurrent()) setReview({ taskId, data: result.data })
      }
    } catch (error) {
      if (!filePath && isCurrent()) setReviewError({ taskId, message: error instanceof Error ? error.message : String(error) })
      if (isCurrent()) useStore.getState().notify(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      if (isCurrent()) setReviewLoading(null)
    }
  }

  return (
    <ExecutionMonitorView
      estimate={estimate}
      projection={projection}
      historySearch={!state.isFixture && visible && activeChatId && <ExperienceHistorySearch key={activeChatId} chatId={activeChatId}
        onTask={(id) => { state.setActiveTab('tasks'); void state.selectTask(id) }} />}
      sourcePreference={state.sourcePreference}
      isFixture={state.isFixture}
      activeTab={state.activeTab}
      detailTab={state.detailTab}
      tasks={state.tasks}
      selectedTaskId={state.selectedTaskId}
      selectedTaskDetail={state.selectedTaskDetail}
      events={state.events}
      runtimes={state.runtimes}
      proposalStatus={state.proposalStatus}
      statusFilter={state.statusFilter}
      runtimeFilter={state.runtimeFilter}
      searchQuery={state.searchQuery}
      showTaskIds={state.showTaskIds}
      foldLowValueEvents={state.foldLowValueEvents}
      expandedFoldGroups={state.expandedFoldGroups}
      eventSourceFilter={state.eventSourceFilter}
      showAllRuntimeFixtures={state.showAllRuntimeFixtures}
      nextTasksCursor={state.nextTasksCursor}
      nextEventsCursor={state.nextEventsCursor}
      loadingTasks={state.loadingTasks}
      loadingDetail={state.loadingDetail}
      cancellingTaskId={state.cancellingTaskId}
      error={state.error}
      detailError={state.detailError}
      cancelError={state.cancelError}
      runtimeError={state.runtimeError}
      onRefresh={() => {
        void state.loadTasks(true)
        void state.loadRuntimes()
        if (state.selectedTaskId) void state.refreshSelectedTask()
      }}
      onSourcePreferenceChange={(pref) => void state.setSourcePreference(pref)}
      onResetFixtures={() => void state.resetFixtures()}
      onActiveTabChange={(tab) => state.setActiveTab(tab)}
      onDetailTabChange={(tab) => state.setDetailTab(tab)}
      onSelectTask={(id) => void state.selectTask(id)}
      onOpenChat={openChat}
      onOpenDiff={(filePath) => void openDiff(filePath)}
      recoveryPanel={visible && !state.isFixture && selected && ['interrupted', 'recovery_required'].includes(selected.status) && <RecoveryPanel
        key={selected.taskId + ':' + selected.executionGeneration + ':' + activeChatId}
        task={selected}
        onInspect={() => { state.setDetailTab('changes'); void openDiff('') }}
        onOpenChat={() => {
          const chat = useStore.getState().chats[selected.chatId]
          if (chat && chat.projectId === selected.projectId) openChat(selected.chatId)
          else useStore.getState().notify('Original chat is unavailable in this project.', 'error')
        }}
      />}
      workspaceReview={<>
        {visible && !state.isFixture && state.selectedTaskDetail && <ScopeVerificationPanel key={state.selectedTaskDetail.taskId + ':' + activeChatId}
          chatId={state.selectedTaskDetail.chatId} taskId={state.selectedTaskDetail.taskId} />}
        {reviewLoading && reviewLoading === state.selectedTaskId && (
          <div role="status" className="overflow-hidden rounded-lg border border-line bg-elev" aria-busy="true">
            <span className="sr-only">{t('Reading workspace changes…', '正在读取工作区变更…')}</span>
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <Skeleton className="h-3.5 w-44" />
              <Skeleton className="h-3 w-20" />
            </div>
            <div className="space-y-2 p-3">
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-3 w-3/5" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        )}
        {reviewError && reviewError.taskId === state.selectedTaskId && <p role="status" className="text-xs text-danger">{t('Workspace review unavailable:', '无法读取工作区变更：')} {reviewError.message}</p>}
        {review && review.taskId === state.selectedTaskId && (
        <section aria-label={t('Task workspace Git diff', '任务工作区 Git Diff')} className="space-y-2 rounded-lg border border-line bg-elev p-3">
          <div className="truncate font-mono text-[11px] text-subtle" title={review.data.worktreePath}>
            {formatRelativeDisplayPath(review.data.worktreePath)}
          </div>
          <TaskWorkspaceReviewSummary review={review.data} />
          {review.data.diffs.map((diff) => (
              <div key={diff.path} className="overflow-hidden rounded-md border border-line bg-bg">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-elev px-2.5 py-1.5 font-mono text-[11.5px]">
                  <span className="min-w-0 truncate font-medium text-fg" title={diff.path}>
                    {formatRelativeDisplayPath(diff.path, review.data.worktreePath)}
                  </span>
                  <span className="shrink-0 font-sans text-[11px] text-subtle">
                    {diff.gitSource ?? t('source unknown', '来源未知')}
                    {' · '}
                    {state.events.some((change) =>
                      change.eventType === 'WorkspaceChangeEvent' && change.filePath !== null &&
                      diff.path.replace(/\\/g, '/') ===
                      review.data.worktreePath.replace(/\\/g, '/').replace(/\/$/, '') + '/' + change.filePath.replace(/\\/g, '/')
                    ) ? t('Path observed between task checkpoints', '在任务检查点之间观测到路径变更') : t('Task attribution unknown', '任务归因未知')}
                  </span>
                </div>
                <DiffView diff={diff} />
              </div>
            ))}
        </section>
        )}
        {visible && !state.isFixture && state.selectedTaskDetail && <RuntimeHandoffPanel key={state.selectedTaskDetail.taskId + ':' + activeChatId}
          chatId={state.selectedTaskDetail.chatId} taskId={state.selectedTaskDetail.taskId} runtimeId={state.selectedTaskDetail.runtimeId} />}
      </>}
      onCancelSelectedTask={() => void state.cancelSelectedTask()}
      onStatusFilterChange={(filter) => state.setStatusFilter(filter)}
      onRuntimeFilterChange={(filter) => state.setRuntimeFilter(filter)}
      onSearchQueryChange={(query) => state.setSearchQuery(query)}
      onToggleTaskIds={(show) => state.setShowTaskIds(show)}
      onToggleFoldLowValue={(fold) => state.setFoldLowValueEvents(fold)}
      onToggleFoldGroup={(groupId) => state.toggleFoldGroup(groupId)}
      onEventSourceFilterChange={(filter) => state.setEventSourceFilter(filter)}
      onToggleAllRuntimeFixtures={() => state.setShowAllRuntimeFixtures(!state.showAllRuntimeFixtures)}
      onLoadMoreTasks={() => void state.loadMoreTasks()}
      onLoadMoreEvents={() => void state.loadMoreEvents()}
    />
  )
}
