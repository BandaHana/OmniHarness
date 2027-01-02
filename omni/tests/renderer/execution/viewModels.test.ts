import { describe, expect, it } from 'vitest'
import type { ExecutionEventDTO, RuntimeLifecycleStatus, TaskStatus } from '../../../src/renderer/src/execution/contract'
import {
  FIXTURE_ALL_RUNTIME_STATES,
  FIXTURE_EVENTS,
  FIXTURE_TASKS
} from '../../../src/renderer/src/execution/fixtures'
import {
  buildTimelineDisplayRows,
  computeProgressView,
  extractWorkspaceChanges,
  filterTasks,
  mapRuntimeStatus,
  mapTaskDetail,
  mapTaskSummary,
  mapTimelineEvent,
  sortTasks,
  sortTimelineEvents,
  summarizeMonitor
} from '../../../src/renderer/src/execution/viewModels'

describe('task view models', () => {
  it('maps all 11 TaskStatus values accurately', () => {
    const statuses: TaskStatus[] = [
      'created',
      'validating',
      'queued',
      'starting',
      'running',
      'cancelling',
      'cancelled',
      'completed',
      'failed',
      'interrupted',
      'recovery_required'
    ]
    const terminal = new Set<TaskStatus>(['cancelled', 'completed', 'failed', 'interrupted', 'recovery_required'])

    for (const status of statuses) {
      const view = mapTaskSummary({ ...FIXTURE_TASKS[0], status })
      expect(view.status).toBe(status)
      expect(view.isTerminal).toBe(terminal.has(status))
      expect(view.isActive).toBe(!terminal.has(status))
      expect(view.canCancel).toBe(!terminal.has(status) && status !== 'cancelling')
      expect(view.isFailed).toBe(status === 'failed' || status === 'interrupted')
      expect(view.needsRecovery).toBe(status === 'recovery_required' || status === 'interrupted')
    }
  })

  it('sorts tasks by createdAt descending then taskId descending', () => {
    const sorted = sortTasks([
      { taskId: 'a', createdAt: '2026-12-24T01:00:00.000Z' },
      { taskId: 'c', createdAt: '2026-12-24T02:00:00.000Z' },
      { taskId: 'b', createdAt: '2026-12-24T02:00:00.000Z' }
    ])
    expect(sorted.map((task) => task.taskId)).toEqual(['c', 'b', 'a'])
  })

  it('keeps multiple concurrent tasks sharing one chatId distinct', () => {
    const views = FIXTURE_TASKS.map((task) => mapTaskSummary(task, { isFixture: true }))
    const sameChat = views.filter((task) => task.chatId === 'chat-fx-dashboard')
    expect(sameChat.length).toBe(2)
    expect(new Set(sameChat.map((task) => task.taskId)).size).toBe(2)
    expect(new Set(sameChat.map((task) => task.runtimeId)).size).toBe(2)
    const summary = summarizeMonitor(views)
    expect(summary.running).toBe(2)
    expect(summary.total).toBe(FIXTURE_TASKS.length)
  })

  it('filters tasks by status, runtime, and query', () => {
    const views = FIXTURE_TASKS.map((task) => mapTaskSummary(task, { isFixture: true }))
    expect(filterTasks(views, { statusFilter: 'failed', runtimeFilter: 'all', query: '' }).map((t) => t.taskId)).toEqual(['task-fx-003'])
    expect(filterTasks(views, { statusFilter: 'recovery', runtimeFilter: 'all', query: '' }).map((t) => t.taskId)).toEqual(['task-fx-004'])
    expect(filterTasks(views, { statusFilter: 'all', runtimeFilter: 'opencode-acp', query: '' }).every((t) => t.runtimeId === 'opencode-acp')).toBe(true)
    expect(filterTasks(views, { statusFilter: 'all', runtimeFilter: 'all', query: 'task-fx-005' }).map((t) => t.taskId)).toEqual(['task-fx-005'])
  })

  it('adds terminal timing note when completedAt is set', () => {
    const completed = mapTaskDetail(FIXTURE_TASKS.find((task) => task.taskId === 'task-fx-005')!)
    expect(completed.terminalTimingNote).toContain('completedAt')
    const running = mapTaskDetail(FIXTURE_TASKS.find((task) => task.taskId === 'task-fx-001')!)
    expect(running.terminalTimingNote).toBeNull()
  })
})

describe('runtime status view models', () => {
  it('covers all 8 runtime states without conflating restricted/failed or unverified/available', () => {
    const expected: RuntimeLifecycleStatus[] = [
      'available',
      'starting',
      'running',
      'stopping',
      'stopped',
      'failed',
      'restricted',
      'unverified'
    ]
    const views = FIXTURE_ALL_RUNTIME_STATES.map(mapRuntimeStatus)
    expect(views.map((view) => view.status)).toEqual(expected)

    const restricted = views.find((view) => view.status === 'restricted')!
    const failed = views.find((view) => view.status === 'failed')!
    const unverified = views.find((view) => view.status === 'unverified')!
    const available = views.find((view) => view.status === 'available')!

    expect(restricted.isRestricted).toBe(true)
    expect(restricted.isFailed).toBe(false)
    expect(restricted.statusLabel).toBe('Restricted')
    expect(restricted.statusTone).toBe('warn')

    expect(failed.isFailed).toBe(true)
    expect(failed.isRestricted).toBe(false)
    expect(failed.statusTone).toBe('danger')

    expect(unverified.isUnverified).toBe(true)
    expect(unverified.isAvailable).toBe(false)
    expect(unverified.statusLabel).toBe('Unverified')
    expect(unverified.capabilityGroups).toEqual([])
    expect(unverified.capabilityNotice).toContain('not inferred')

    expect(available.isAvailable).toBe(true)
    expect(available.capabilityGroups.length).toBeGreaterThan(0)
  })
})

describe('timeline view models', () => {
  it('sorts events by ascending sequence regardless of input order', () => {
    const original = [...FIXTURE_EVENTS['task-fx-001']]
    const reversed = [...original].reverse()
    expect(sortTimelineEvents(reversed).map((event) => event.sequence)).toEqual(original.map((event) => event.sequence))
  })

  it('distinguishes AgentActivity, HostExecutionEvent, and WorkspaceChangeEvent sources', () => {
    const views = FIXTURE_EVENTS['task-fx-001'].map(mapTimelineEvent)
    const host = views.find((event) => event.eventType === 'HostExecutionEvent')!
    const workspace = views.find((event) => event.eventType === 'WorkspaceChangeEvent')!
    const agent = views.find((event) => event.eventType === 'AgentActivity')!

    expect(host.isHostVerified).toBe(true)
    expect(host.sourceLabel).toBe('Host Verified')
    expect(host.evidenceLabel).toBe('Host-recorded')

    expect(workspace.isHostVerified).toBe(false)
    expect(workspace.sourceLabel).toBe('Workspace Observed')
    expect(workspace.evidenceLabel).toBe('Checkpoint observed')

    expect(agent.isHostVerified).toBe(false)
    expect(agent.sourceLabel).toBe('Agent Report')
    expect(agent.evidenceLabel).toBe('Unverified self-report')
  })

  it('preserves unknown extensible operations and statuses verbatim', () => {
    const probe = mapTimelineEvent(FIXTURE_EVENTS['task-fx-001'].find((e) => e.operation === 'custom.probe')!)
    expect(probe.operationLabel).toBe('custom.probe')
    expect(probe.status).toBe('pending_review')
    expect(probe.isFoldable).toBe(false)
  })

  it('folds consecutive low-value agent events while never folding critical host/workspace/error events', () => {
    const views = sortTimelineEvents(FIXTURE_EVENTS['task-fx-001']).map(mapTimelineEvent)
    const folded = buildTimelineDisplayRows(views, {
      foldLowValue: true,
      expandedGroupIds: {},
      sourceFilter: 'all'
    })
    const foldRow = folded.find((row) => row.kind === 'folded')
    expect(foldRow).toBeDefined()
    if (foldRow?.kind === 'folded') {
      expect(foldRow.count).toBe(3)
      expect(foldRow.events.every((event) => event.sourceCategory === 'agent' && event.isFoldable)).toBe(true)
    }

    const unfolded = buildTimelineDisplayRows(views, {
      foldLowValue: false,
      expandedGroupIds: {},
      sourceFilter: 'all'
    })
    expect(unfolded.every((row) => row.kind === 'event')).toBe(true)
    expect(unfolded.length).toBe(views.length)

    const hostOnly = buildTimelineDisplayRows(views, {
      foldLowValue: true,
      expandedGroupIds: {},
      sourceFilter: 'host'
    })
    expect(hostOnly.every((row) => row.kind === 'event' && row.event.sourceCategory === 'host')).toBe(true)
  })

  it('separates workspace-observed file diffs from agent-reported paths', () => {
    const events: ExecutionEventDTO[] = FIXTURE_EVENTS['task-fx-002'].concat([
      {
        eventId: 'evt-agent-path',
        sequence: 5,
        taskId: 'task-fx-002',
        runtimeId: 'opencode-acp',
        eventType: 'AgentActivity',
        source: 'acp-runtime',
        evidence: 'reported',
        timestamp: '2026-12-24T03:54:00.000Z',
        operation: 'tool.edit',
        filePath: 'src/unverified/claim.ts',
        status: 'completed',
        result: null,
        metadata: {}
      }
    ])
    const extracted = extractWorkspaceChanges(events)
    expect(extracted.observedChanges.map((item) => item.filePath)).toEqual(['src/acp/notes.md'])
    expect(extracted.observedChanges[0].verifiedObservation).toBe(true)
    expect(extracted.agentReportedPaths.map((item) => item.filePath)).toEqual(['src/unverified/claim.ts'])
    expect(extracted.agentReportedPaths[0].verifiedObservation).toBe(false)
  })
})

describe('progress and ETA honesty', () => {
  it('reports unavailable progress and ETA when backend omits progress or history', () => {
    const task = FIXTURE_TASKS[0]
    const progress = computeProgressView(task, FIXTURE_EVENTS['task-fx-001'], [], Date.parse('2026-12-24T03:55:08.000Z'))
    expect(progress.elapsedMs).toBe(600_000)
    expect(progress.measuredProgress).toBeNull()
    expect(progress.progressUnavailableReason).toContain('not yet reported')
    expect(progress.historicalMedianMs).toBeNull()
    expect(progress.etaMs).toBeNull()
    expect(progress.etaUnavailableReason).toContain('unavailable')
    expect(progress.reportedSteps.length).toBe(1)
    expect(progress.reportedSteps[0].verified).toBe(false)
    expect(progress.reportedStepsDisclaimer).toContain('do not represent host-verified completion')
  })

  it('returns null elapsedMs when startedAt is null', () => {
    const queued = FIXTURE_TASKS.find((task) => task.taskId === 'task-fx-007')!
    const progress = computeProgressView(queued, [], [])
    expect(progress.elapsedMs).toBeNull()
    expect(progress.etaMs).toBeNull()
  })

  it('computes bounded ETA only when backend progress and >= 3 historical samples exist', () => {
    const task = { ...FIXTURE_TASKS[0], progress: 50 }
    const now = Date.parse('2026-12-24T03:55:08.000Z')
    const fewSamples = computeProgressView(task, [], [{ runtimeId: 'galaxy-native', durationMs: 1_000_000 }], now)
    expect(fewSamples.measuredProgress).toBe(50)
    expect(fewSamples.etaMs).toBeNull()

    const enoughSamples = computeProgressView(
      task,
      [],
      [
        { runtimeId: 'galaxy-native', durationMs: 1_000_000 },
        { runtimeId: 'galaxy-native', durationMs: 1_200_000 },
        { runtimeId: 'galaxy-native', durationMs: 1_400_000 }
      ],
      now
    )
    expect(enoughSamples.historicalMedianMs).toBe(1_200_000)
    expect(enoughSamples.etaMs).toBe(600_000)
    expect(enoughSamples.etaUnavailableReason).toBeNull()
  })
})
