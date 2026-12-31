import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ExecutionMonitorView } from '../../../src/renderer/src/components/execution/ExecutionMonitorPane'
import { ExecutionTimeline } from '../../../src/renderer/src/components/execution/ExecutionTimeline'
import { ProgressPanel } from '../../../src/renderer/src/components/execution/ProgressPanel'
import { ProposalStatusCard } from '../../../src/renderer/src/components/execution/ProposalStatusCard'
import { RuntimeStatusPanel } from '../../../src/renderer/src/components/execution/RuntimeStatusPanel'
import { TaskDetail } from '../../../src/renderer/src/components/execution/TaskDetail'
import { TaskList } from '../../../src/renderer/src/components/execution/TaskList'
import {
  FIXTURE_ALL_RUNTIME_STATES,
  FIXTURE_EVENTS,
  FIXTURE_NOTICE,
  FIXTURE_PROPOSALS,
  FIXTURE_RUNTIMES,
  FIXTURE_TASK_TITLES,
  FIXTURE_TASKS
} from '../../../src/renderer/src/execution/fixtures'
import {
  buildTimelineDisplayRows,
  computeProgressView,
  extractWorkspaceChanges,
  mapProposalStatus,
  mapRuntimeStatus,
  mapTaskDetail,
  mapTaskSummary,
  mapTimelineEvent,
  sortTimelineEvents
} from '../../../src/renderer/src/execution/viewModels'

describe('execution UI components', () => {
  it('renders TaskList with multi-task entries, hidden/visible Task IDs, empty state, and error state', () => {
    const tasks = FIXTURE_TASKS.map((task) =>
      mapTaskSummary(task, { title: FIXTURE_TASK_TITLES[task.taskId], isFixture: true })
    )

    const hiddenIds = renderToStaticMarkup(
      createElement(TaskList, {
        tasks,
        selectedTaskId: 'task-fx-001',
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(hiddenIds).toContain('Add Dashboard summary header and layout grid')
    expect(hiddenIds).toContain('Audit Restricted ACP boundaries in isolated worktree')
    expect(hiddenIds).toContain('Recovery')
    expect(hiddenIds).not.toContain('>task-fx-001<')

    const visibleIds = renderToStaticMarkup(
      createElement(TaskList, {
        tasks,
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: true,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(visibleIds).toContain('>task-fx-001<')

    const empty = renderToStaticMarkup(
      createElement(TaskList, {
        tasks: [],
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(empty).toContain('No execution tasks yet')

    const errorHtml = renderToStaticMarkup(
      createElement(TaskList, {
        tasks: [],
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        error: 'UNAVAILABLE: Storage offline',
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn(),
        onRetry: vi.fn()
      })
    )
    expect(errorHtml).toContain('Failed to load tasks')
    expect(errorHtml).toContain('UNAVAILABLE: Storage offline')
  })

  it('renders TaskDetail across Overview, Execution, and Changes tabs with cancel states', () => {
    const rawTask = FIXTURE_TASKS[0]
    const task = mapTaskDetail(rawTask, { title: FIXTURE_TASK_TITLES[rawTask.taskId], isFixture: true })
    const rawEvents = sortTimelineEvents(FIXTURE_EVENTS['task-fx-001'])
    const events = rawEvents.map(mapTimelineEvent)
    const rows = buildTimelineDisplayRows(events, {
      foldLowValue: true,
      expandedGroupIds: {},
      sourceFilter: 'all'
    })
    const proposal = mapProposalStatus(FIXTURE_PROPOSALS[rawTask.proposalId])
    const progress = computeProgressView(rawTask, rawEvents, [], Date.parse('2026-12-24T03:55:08.000Z'))
    const changes = extractWorkspaceChanges(rawEvents)
    const latestHost = [...events].reverse().find((event) => event.sourceCategory === 'host') ?? null
    const latestAgent = [...events].reverse().find((event) => event.sourceCategory === 'agent') ?? null

    const overviewHtml = renderToStaticMarkup(
      createElement(TaskDetail, {
        task,
        proposal,
        progress,
        timelineRows: rows,
        latestHostEvent: latestHost,
        latestAgentEvent: latestAgent,
        changes,
        detailTab: 'overview',
        foldLowValue: true,
        expandedGroupIds: {},
        eventSourceFilter: 'all',
        isFixture: true,
        onDetailTabChange: vi.fn(),
        onCancel: vi.fn(),
        onToggleFoldLowValue: vi.fn(),
        onToggleGroup: vi.fn(),
        onSourceFilterChange: vi.fn()
      })
    )
    expect(overviewHtml).toContain('Cancel Task')
    expect(overviewHtml).toContain('Proposal v2')
    expect(overviewHtml).toContain('Unavailable')

    const executionHtml = renderToStaticMarkup(
      createElement(TaskDetail, {
        task,
        proposal,
        progress,
        timelineRows: rows,
        latestHostEvent: latestHost,
        latestAgentEvent: latestAgent,
        changes,
        detailTab: 'execution',
        foldLowValue: true,
        expandedGroupIds: {},
        eventSourceFilter: 'all',
        isFixture: true,
        onDetailTabChange: vi.fn(),
        onToggleFoldLowValue: vi.fn(),
        onToggleGroup: vi.fn(),
        onSourceFilterChange: vi.fn()
      })
    )
    expect(executionHtml).toContain('Latest Host-Verified Event')
    expect(executionHtml).toContain('Latest Agent Self-Report (Unverified)')
    expect(executionHtml).toContain('Host Verified')
    expect(executionHtml).toContain('Workspace Observed')
    expect(executionHtml).toContain('folded')

    const changesHtml = renderToStaticMarkup(
      createElement(TaskDetail, {
        task,
        proposal,
        progress,
        timelineRows: rows,
        latestHostEvent: latestHost,
        latestAgentEvent: latestAgent,
        changes,
        detailTab: 'changes',
        foldLowValue: true,
        expandedGroupIds: {},
        eventSourceFilter: 'all',
        isFixture: true,
        onDetailTabChange: vi.fn(),
        onOpenDiff: vi.fn(),
        onToggleFoldLowValue: vi.fn(),
        onToggleGroup: vi.fn(),
        onSourceFilterChange: vi.fn()
      })
    )
    expect(changesHtml).toContain('Workspace-Observed Changes')
    expect(changesHtml).toContain('src/components/Dashboard.tsx')
    expect(changesHtml).toContain('Agent-Reported Paths (Not Workspace-Verified)')

    const cancellingTask = mapTaskDetail({ ...rawTask, status: 'cancelling', cancellationReason: 'User requested cancel' })
    const cancellingHtml = renderToStaticMarkup(
      createElement(TaskDetail, {
        task: cancellingTask,
        proposal,
        progress,
        timelineRows: rows,
        latestHostEvent: latestHost,
        latestAgentEvent: latestAgent,
        changes,
        detailTab: 'overview',
        foldLowValue: true,
        expandedGroupIds: {},
        eventSourceFilter: 'all',
        isFixture: true,
        onDetailTabChange: vi.fn(),
        onCancel: vi.fn(),
        onToggleFoldLowValue: vi.fn(),
        onToggleGroup: vi.fn(),
        onSourceFilterChange: vi.fn()
      })
    )
    expect(cancellingHtml).toContain('Cancellation accepted and authorization invalidated')
    expect(cancellingHtml).not.toContain('Cancel Task')
  })

  it('renders RuntimeStatusPanel distinguishing all 8 states and unverified capability notice', () => {
    const html = renderToStaticMarkup(
      createElement(RuntimeStatusPanel, {
        runtimes: FIXTURE_ALL_RUNTIME_STATES.map(mapRuntimeStatus)
      })
    )
    expect(html).toContain('Available')
    expect(html).toContain('Starting')
    expect(html).toContain('Running')
    expect(html).toContain('Stopping')
    expect(html).toContain('Stopped')
    expect(html).toContain('Failed')
    expect(html).toContain('Restricted')
    expect(html).toContain('Unverified')
    expect(html).toContain('not a runtime failure')
    expect(html).toContain('No backend capability snapshot available')
  })

  it('distinguishes a completed task from verified runtime capabilities', () => {
    const runtime = FIXTURE_ALL_RUNTIME_STATES.map(mapRuntimeStatus).find(r => r.isUnverified)!
    const html = renderToStaticMarkup(createElement(RuntimeStatusPanel, {
      runtimes: [runtime], completedRuntimes: new Set([runtime.runtimeId])
    }))
    expect(html).toContain('Completed task · Unverified capabilities')
  })

  it('renders ProposalStatusCard and ProgressPanel honestly', () => {
    const simpleProposal = mapProposalStatus(FIXTURE_PROPOSALS['prop-fx-docs'])!
    const proposalHtml = renderToStaticMarkup(createElement(ProposalStatusCard, { proposal: simpleProposal }))
    expect(proposalHtml).toContain('Simple task (no approval gate required)')
    expect(proposalHtml).toContain('Approved')

    const progress = computeProgressView(FIXTURE_TASKS[0], FIXTURE_EVENTS['task-fx-001'], [])
    const progressHtml = renderToStaticMarkup(createElement(ProgressPanel, { progress }))
    expect(progressHtml).toContain('Measured progress is not yet reported by the backend.')
    expect(progressHtml).toContain('Unavailable')
    expect(progressHtml).toContain('Agent-Reported Plan Steps')
  })

  it('uses only a fresh Main estimate for live progress and keeps expired estimates unavailable', () => {
    const progress = { ...computeProgressView(FIXTURE_TASKS[0], [], []), etaMs: 900000 }
    const estimate = { taskId: 'task', generation: 1, observedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60000).toISOString(), kind: 'historical' as const,
      confidence: 'low' as const, remaining: { minMs: 30000, maxMs: 60000 }, sampleCount: 3, reason: 'Main low confidence' }
    const fresh = renderToStaticMarkup(createElement(ProgressPanel, { progress, estimate }))
    expect(fresh).toContain('Main low confidence')
    expect(fresh).not.toContain('Unavailable (unknown)')
    const completed = renderToStaticMarkup(createElement(ProgressPanel, { progress, completed: true, estimate }))
    expect(completed).toContain('Completed')
    expect(completed).not.toContain('Main low confidence')
    expect(completed).not.toContain('Unavailable (unknown)')
    const expired = renderToStaticMarkup(createElement(ProgressPanel, { progress, estimate: { ...estimate, expiresAt: '2000-01-01T00:00:00Z' } }))
    expect(expired).toContain('Unavailable (unknown)')
    expect(renderToStaticMarkup(createElement(ProgressPanel, { progress }))).toContain('Unavailable (unknown)')
  })

  it('renders expanded folded event groups in ExecutionTimeline', () => {
    const events = sortTimelineEvents(FIXTURE_EVENTS['task-fx-001']).map(mapTimelineEvent)
    const rows = buildTimelineDisplayRows(events, {
      foldLowValue: true,
      expandedGroupIds: { 'fold:evt-fx-001-03:evt-fx-001-05': true },
      sourceFilter: 'all'
    })
    const html = renderToStaticMarkup(
      createElement(ExecutionTimeline, {
        rows,
        expandedGroupIds: { 'fold:evt-fx-001-03:evt-fx-001-05': true },
        foldLowValue: true,
        sourceFilter: 'all',
        onToggleFoldLowValue: vi.fn(),
        onToggleGroup: vi.fn(),
        onSourceFilterChange: vi.fn()
      })
    )
    expect(html).toContain('expanded (#3–#5)')
    expect(html).toContain('Search code')
    expect(html).toContain('custom.probe')
  })

  it('renders ExecutionMonitorView with explicit fixture banner in fixture mode and hides it in IPC mode', () => {
    const baseProps = {
      sourcePreference: 'auto' as const,
      activeTab: 'tasks' as const,
      detailTab: 'overview' as const,
      tasks: FIXTURE_TASKS,
      selectedTaskId: 'task-fx-001',
      selectedTaskDetail: FIXTURE_TASKS[0],
      events: FIXTURE_EVENTS['task-fx-001'],
      runtimes: FIXTURE_RUNTIMES,
      proposalStatus: FIXTURE_PROPOSALS['prop-fx-dashboard'],
      statusFilter: 'all' as const,
      runtimeFilter: 'all' as const,
      searchQuery: '',
      showTaskIds: false,
      foldLowValueEvents: true,
      expandedFoldGroups: {},
      eventSourceFilter: 'all' as const,
      showAllRuntimeFixtures: false,
      nextTasksCursor: null,
      nextEventsCursor: null,
      loadingTasks: false,
      loadingDetail: false,
      cancellingTaskId: null,
      error: null,
      detailError: null,
      cancelError: null,
      onRefresh: vi.fn(),
      onSourcePreferenceChange: vi.fn(),
      onResetFixtures: vi.fn(),
      onActiveTabChange: vi.fn(),
      onDetailTabChange: vi.fn(),
      onSelectTask: vi.fn(),
      onCancelSelectedTask: vi.fn(),
      onStatusFilterChange: vi.fn(),
      onRuntimeFilterChange: vi.fn(),
      onSearchQueryChange: vi.fn(),
      onToggleTaskIds: vi.fn(),
      onToggleFoldLowValue: vi.fn(),
      onToggleFoldGroup: vi.fn(),
      onEventSourceFilterChange: vi.fn(),
      onToggleAllRuntimeFixtures: vi.fn(),
      onLoadMoreTasks: vi.fn(),
      onLoadMoreEvents: vi.fn()
    }

    const fixtureHtml = renderToStaticMarkup(createElement(ExecutionMonitorView, { ...baseProps, isFixture: true }))
    expect(fixtureHtml).toContain('data-fixture-banner="true"')
    expect(fixtureHtml).toContain(FIXTURE_NOTICE)
    expect(fixtureHtml).toContain('Execution Monitor')

    const liveHtml = renderToStaticMarkup(
      createElement(ExecutionMonitorView, {
        ...baseProps,
        isFixture: false,
        tasks: [],
        selectedTaskId: null,
        selectedTaskDetail: null,
        events: []
      })
    )
    expect(liveHtml).not.toContain('data-fixture-banner="true"')
    expect(liveHtml).toContain('No execution tasks yet')
  })
})
