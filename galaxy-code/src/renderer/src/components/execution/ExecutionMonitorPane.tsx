import { FlaskConical, RotateCw } from 'lucide-react'
import { useEffect, useMemo, type ReactNode } from 'react'
import {
  useExecutionStore,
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
import { Button, Dropdown, IconButton, Segmented } from '../ui'
import { RuntimeStatusPanel, RuntimeStatusStrip } from './RuntimeStatusPanel'
import { TaskDetail } from './TaskDetail'
import { TaskList } from './TaskList'

export interface ExecutionMonitorViewProps {
  sourcePreference: DataSourcePreference
  isFixture: boolean
  fallbackReason: string | null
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
  onRefresh(): void
  onSourcePreferenceChange(pref: DataSourcePreference): void
  onResetFixtures(): void
  onActiveTabChange(tab: ExecutionMonitorTab): void
  onDetailTabChange(tab: TaskDetailTab): void
  onSelectTask(taskId: string | null): void
  onOpenChat?: (chatId: string) => void
  onOpenDiff?: (filePath: string) => void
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

  return (
    <div className="@container flex h-full min-h-0 flex-col bg-bg text-fg">
      <header className="shrink-0 space-y-2 border-b border-line px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0">
            <h1 className="text-[13.5px] font-semibold text-fg">Execution Monitor</h1>
          </div>
          <div className="flex items-center gap-3 text-[11.5px] tabular-nums text-muted">
            <span><strong className="font-medium text-fg">{summary.running}</strong> running</span>
            <span><strong className="font-medium text-fg">{summary.active}</strong> active</span>
            <span className={attentionCount > 0 ? 'text-warn' : undefined}>
              <strong className="font-medium">{attentionCount}</strong> attention
            </span>
            <span><strong className="font-medium text-fg">{summary.total}</strong> total</span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Segmented<ExecutionMonitorTab>
              size="sm"
              value={props.activeTab}
              onChange={props.onActiveTabChange}
              options={[
                { value: 'tasks', label: 'Tasks' },
                { value: 'runtimes', label: 'Runtimes' }
              ]}
            />
            <Dropdown<DataSourcePreference>
              label="Data source"
              value={props.sourcePreference}
              options={[
                { value: 'auto', label: 'Auto (IPC)' },
                { value: 'fixture', label: 'Fixtures' }
              ]}
              onChange={props.onSourcePreferenceChange}
              className="h-6.5 border border-line text-[11.5px]"
            />
            <IconButton label="Refresh execution monitor" size="sm" onClick={props.onRefresh}>
              <RotateCw size={13} />
            </IconButton>
          </div>
        </div>

        <RuntimeStatusStrip runtimes={stripRuntimes} />

        {props.isFixture && (
          <div
            role="status"
            data-fixture-banner="true"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/30 bg-warn/8 px-2.5 py-1.5 text-[11.5px] text-fg"
          >
            <FlaskConical size={13} className="shrink-0 text-warn" />
            <span className="min-w-0 flex-1">
              {FIXTURE_NOTICE}
              {props.fallbackReason ? ` ${props.fallbackReason}` : ''}
            </span>
            <Button size="sm" variant="ghost" onClick={props.onResetFixtures}>
              Reset fixtures
            </Button>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-hidden">
        {props.activeTab === 'runtimes' ? (
          <div className="h-full overflow-y-auto">
            <RuntimeStatusPanel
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
                  onCancel={props.onCancelSelectedTask}
                  onToggleFoldLowValue={props.onToggleFoldLowValue}
                  onToggleGroup={props.onToggleFoldGroup}
                  onSourceFilterChange={props.onEventSourceFilterChange}
                  onLoadMoreEvents={props.onLoadMoreEvents}
                />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center">
                  <div>
                    <div className="text-[13px] font-medium text-fg">Select an execution task</div>
                    <p className="mt-1 max-w-xs text-[12px] text-muted">
                      Inspect immutable proposal bindings, host-verified events, workspace checkpoint diffs, and runtime status.
                    </p>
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
  const state = useExecutionStore()

  useEffect(() => {
    if (!visible) return
    void state.loadTasks(true)
    void state.loadRuntimes()
  }, [visible])

  const openChat = (chatId: string): void => {
    const appStore = useStore.getState()
    if (appStore.chats[chatId]) {
      appStore.selectChat(chatId)
    } else {
      appStore.notify(`Chat "${chatId}" is not available in this workspace.`, 'info')
    }
  }

  const openDiff = (filePath: string): void => {
    const appStore = useStore.getState()
    if (filePath && appStore.activeChatId) {
      const chat = appStore.chats[appStore.activeChatId]
      const project = appStore.projects.find((entry) => entry.id === chat?.projectId)
      const root = chat?.worktree?.path ?? project?.path ?? null
      if (root) {
        const target = filePath.startsWith('/') ? filePath : `${root}/${filePath}`
        appStore.openFile(target)
        return
      }
    }
    const activeChat = appStore.activeChatId ? appStore.chats[appStore.activeChatId] : undefined
    const project = appStore.projects.find((entry) => entry.id === (activeChat ? activeChat.projectId : appStore.draft.projectId))
    const root = activeChat?.worktree?.path ?? project?.path ?? null
    void appStore.createPanelTab('review', root)
  }

  return (
    <ExecutionMonitorView
      sourcePreference={state.sourcePreference}
      isFixture={state.isFixture}
      fallbackReason={state.fallbackReason}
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
      onOpenDiff={openDiff}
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
