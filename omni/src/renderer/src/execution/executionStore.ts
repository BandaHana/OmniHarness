import { create } from 'zustand'
import {
  createExecutionAdapter,
  type ExecutionDataAdapter,
  type GalaxyApiWithOptionalExecution
} from './adapter'
import type {
  ExecutionEventDTO,
  ProposalStatusRecord,
  RuntimeStatusRecord,
  TaskDetail,
  TaskSummary
} from './contract'
import { isTerminalStatus } from './viewModels'
import {
  sortTasks,
  sortTimelineEvents,
  type EventSourceFilter,
  type RuntimeFilter,
  type TaskStatusFilter
} from './viewModels'

export type ExecutionMonitorTab = 'tasks' | 'runtimes'
export type TaskDetailTab = 'overview' | 'execution' | 'changes'
export type DataSourcePreference = 'auto' | 'fixture'

interface ExecutionState {
  sourcePreference: DataSourcePreference
  activeSource: 'ipc' | 'fixture'
  isFixture: boolean
  activeTab: ExecutionMonitorTab
  detailTab: TaskDetailTab

  tasks: TaskSummary[]
  nextTasksCursor: string | null
  selectedTaskId: string | null
  selectedTaskDetail: TaskDetail | null
  events: ExecutionEventDTO[]
  nextEventsCursor: string | null
  runtimes: RuntimeStatusRecord[]
  proposalStatus: ProposalStatusRecord | null

  statusFilter: TaskStatusFilter
  runtimeFilter: RuntimeFilter
  searchQuery: string
  showTaskIds: boolean
  foldLowValueEvents: boolean
  expandedFoldGroups: Record<string, boolean>
  eventSourceFilter: EventSourceFilter
  showAllRuntimeFixtures: boolean

  loadingTasks: boolean
  loadingDetail: boolean
  loadingRuntimes: boolean
  runtimeError: string | null
  cancellingTaskId: string | null
  error: string | null
  detailError: string | null
  cancelError: string | null

  loadTasks(reset?: boolean): Promise<void>
  loadMoreTasks(): Promise<void>
  loadRuntimes(): Promise<void>
  selectTask(taskId: string | null): Promise<void>
  refreshSelectedTask(): Promise<void>
  refreshVisibleTasks(): Promise<void>
  loadMoreEvents(): Promise<void>
  cancelSelectedTask(): Promise<void>
  setActiveTab(tab: ExecutionMonitorTab): void
  setDetailTab(tab: TaskDetailTab): void
  setSourcePreference(pref: DataSourcePreference): Promise<void>
  resetFixtures(): Promise<void>
  deactivate(): void
  setStatusFilter(filter: TaskStatusFilter): void
  setRuntimeFilter(filter: RuntimeFilter): void
  setSearchQuery(query: string): void
  setShowTaskIds(show: boolean): void
  setFoldLowValueEvents(fold: boolean): void
  toggleFoldGroup(groupId: string): void
  setEventSourceFilter(filter: EventSourceFilter): void
  setShowAllRuntimeFixtures(show: boolean): void
}

let currentAdapter: ExecutionDataAdapter | null = null
let currentPreference: DataSourcePreference | null = null

function getGalaxy(): GalaxyApiWithOptionalExecution | undefined {
  if (typeof window === 'undefined') return undefined
  return window.galaxy as GalaxyApiWithOptionalExecution | undefined
}

let taskRequest = 0
let listRequest = 0
let lifecycle = 0
const pendingCancels = new Map<string, symbol>()

function ensureAdapter(preference: DataSourcePreference): ExecutionDataAdapter {
  if (!currentAdapter || currentPreference !== preference) {
    currentAdapter = createExecutionAdapter(preference, getGalaxy())
    currentPreference = preference
  }
  return currentAdapter
}

function invalidateRequests(): void {
  lifecycle++
  listRequest++
  taskRequest++
  pendingCancels.clear()
}

const emptySelection = {
  selectedTaskId: null, selectedTaskDetail: null, events: [], nextEventsCursor: null,
  proposalStatus: null, detailError: null, cancelError: null, loadingDetail: false,
  cancellingTaskId: null
}

export const useExecutionStore = create<ExecutionState>((set, get) => ({
  sourcePreference: 'auto',
  activeSource: 'ipc',
  isFixture: false,
  activeTab: 'tasks',
  detailTab: 'overview',

  tasks: [],
  nextTasksCursor: null,
  selectedTaskId: null,
  selectedTaskDetail: null,
  events: [],
  nextEventsCursor: null,
  runtimes: [],
  proposalStatus: null,

  statusFilter: 'all',
  runtimeFilter: 'all',
  searchQuery: '',
  showTaskIds: false,
  foldLowValueEvents: true,
  expandedFoldGroups: {},
  eventSourceFilter: 'all',
  showAllRuntimeFixtures: false,

  loadingTasks: false,
  loadingDetail: false,
  loadingRuntimes: false,
  runtimeError: null,
  cancellingTaskId: null,
  error: null,
  detailError: null,
  cancelError: null,

  async loadTasks(reset = true) {
    const adapter = ensureAdapter(get().sourcePreference)
    set({
      loadingTasks: true,
      error: null,
      activeSource: adapter.mode,
      isFixture: adapter.isFixture
    })

    const request = ++listRequest
    const result = await adapter.listTasks({ limit: 30 })
    if (request !== listRequest) return
    if (!result.ok) {
      set({
        loadingTasks: false,
        error: `${result.error.code}: ${result.error.message}`,
        ...(reset ? { tasks: [], nextTasksCursor: null } : {})
      })
      return
    }

    const previous = get().tasks
    const refreshedIds = new Set(result.data.items.map((task) => task.taskId))
    const keepPages = !reset && previous.length > 30
    const sorted = sortTasks(keepPages
      ? [...result.data.items, ...previous.filter((task) => !refreshedIds.has(task.taskId))]
      : result.data.items)
    set({
      tasks: sorted,
      nextTasksCursor: keepPages ? get().nextTasksCursor : result.data.nextCursor,
      loadingTasks: false,
      error: null
    })

  },

  async refreshVisibleTasks() {
    const state = get()
    const requests: Promise<void>[] = []
    if (!state.loadingTasks) requests.push(state.loadTasks(false))
    if (state.selectedTaskId && !state.loadingDetail && !state.cancellingTaskId &&
        (!state.selectedTaskDetail || !isTerminalStatus(state.selectedTaskDetail.status))) {
      requests.push(state.refreshSelectedTask())
    }
    await Promise.all(requests)
  },

  async loadMoreTasks() {
    const cursor = get().nextTasksCursor
    if (!cursor || get().loadingTasks) return
    const adapter = ensureAdapter(get().sourcePreference)
    set({ loadingTasks: true, error: null })
    const request = ++listRequest
    const result = await adapter.listTasks({ cursor, limit: 30 })
    if (request !== listRequest) return
    if (!result.ok) {
      set({ loadingTasks: false, error: `${result.error.code}: ${result.error.message}` })
      return
    }
    const existingIds = new Set(get().tasks.map((task) => task.taskId))
    const merged = [...get().tasks, ...result.data.items.filter((task) => !existingIds.has(task.taskId))]
    set({
      tasks: sortTasks(merged),
      nextTasksCursor: result.data.nextCursor,
      loadingTasks: false
    })
  },

  async loadRuntimes() {
    const adapter = ensureAdapter(get().sourcePreference)
    set({
      loadingRuntimes: true,
      runtimeError: null,
      activeSource: adapter.mode,
      isFixture: adapter.isFixture
    })
    const generation = lifecycle
    try {
      const runtimes = await adapter.listRuntimes()
      if (generation === lifecycle) set({ runtimes, loadingRuntimes: false })
    } catch (error) {
      if (generation === lifecycle) set({ runtimes: [], loadingRuntimes: false, runtimeError: error instanceof Error ? error.message : String(error) })
    }
  },

  async selectTask(taskId) {
    taskRequest++
    set({
      ...emptySelection,
      selectedTaskId: taskId,
      cancellingTaskId: taskId && pendingCancels.has(taskId) ? taskId : null,
      expandedFoldGroups: {}
    })
    await get().refreshSelectedTask()
  },

  async refreshSelectedTask() {
    const taskId = get().selectedTaskId
    if (!taskId) return
    const adapter = ensureAdapter(get().sourcePreference)
    const request = ++taskRequest
    set({ loadingDetail: true, detailError: null })

    const [detailResult, eventsResult] = await Promise.all([
      adapter.getTask(taskId),
      adapter.listEvents(taskId, { limit: 30 })
    ])

    if (request !== taskRequest || get().selectedTaskId !== taskId) return

    if (!detailResult.ok) {
      set({
        loadingDetail: false,
        selectedTaskDetail: null,
        events: [],
        nextEventsCursor: null,
        proposalStatus: null,
        detailError: `${detailResult.error.code}: ${detailResult.error.message}`
      })
      return
    }

    if (detailResult.data.taskId !== taskId || (eventsResult.ok && eventsResult.data.items.some((event) => event.taskId !== taskId))) {
      set({ loadingDetail: false, detailError: 'CONFLICT: Execution response belongs to another task.' })
      return
    }
    const proposalStatus = await adapter.getProposalStatus(detailResult.data)
    if (request !== taskRequest || get().selectedTaskId !== taskId) return

    set((state) => ({
      selectedTaskDetail: detailResult.data,
      events: eventsResult.ok ? sortTimelineEvents(eventsResult.data.items) : [],
      nextEventsCursor: eventsResult.ok ? eventsResult.data.nextCursor : null,
      proposalStatus,
      loadingDetail: false,
      detailError: eventsResult.ok ? null : `${eventsResult.error.code}: ${eventsResult.error.message}`,
      tasks: sortTasks(
        state.tasks.map((task) =>
          task.taskId === detailResult.data.taskId
            ? {
                ...task,
                status: detailResult.data.status,
                progress: detailResult.data.progress,
                updatedAt: detailResult.data.updatedAt,
                completedAt: detailResult.data.completedAt,
                failureReason: detailResult.data.failureReason
              }
            : task
        )
      )
    }))
  },

  async loadMoreEvents() {
    const taskId = get().selectedTaskId
    const cursor = get().nextEventsCursor
    if (!taskId || !cursor || get().loadingDetail) return
    const adapter = ensureAdapter(get().sourcePreference)
    const request = ++taskRequest
    set({ loadingDetail: true, detailError: null })
    const result = await adapter.listEvents(taskId, { cursor, limit: 30 })
    if (request !== taskRequest || get().selectedTaskId !== taskId) return
    if (!result.ok) {
      set({ loadingDetail: false, detailError: `${result.error.code}: ${result.error.message}` })
      return
    }
    if (result.data.items.some((event) => event.taskId !== taskId)) {
      set({ loadingDetail: false, detailError: 'CONFLICT: Events belong to another task.' })
      return
    }
    const existingIds = new Set(get().events.map((event) => event.eventId))
    const merged = [...get().events, ...result.data.items.filter((event) => !existingIds.has(event.eventId))]
    set({
      events: sortTimelineEvents(merged),
      nextEventsCursor: result.data.nextCursor,
      loadingDetail: false
    })
  },

  async cancelSelectedTask() {
    const taskId = get().selectedTaskId
    if (!taskId || pendingCancels.has(taskId)) return
    const adapter = ensureAdapter(get().sourcePreference)
    const token = Symbol()
    pendingCancels.set(taskId, token)
    set({ cancellingTaskId: taskId, cancelError: null })
    const result = await adapter.cancelTask(taskId)
    if (pendingCancels.get(taskId) !== token) return
    pendingCancels.delete(taskId)
    if (get().selectedTaskId !== taskId) return
    if (!result.ok || result.data.taskId !== taskId) {
      set({
        cancellingTaskId: null,
        cancelError: result.ok ? 'CONFLICT: Cancellation response belongs to another task.'
          : `${result.error.code}: ${result.error.message}`
      })
      return
    }
    // Refetch Main's current state and invalidate any older detail/page request.
    set({ cancellingTaskId: null, selectedTaskDetail: result.data })
    await get().refreshSelectedTask()
  },

  setActiveTab(tab) {
    set({ activeTab: tab })
  },

  setDetailTab(tab) {
    set({ detailTab: tab })
  },

  async setSourcePreference(pref) {
    invalidateRequests()
    currentAdapter = null
    set({
      ...emptySelection,
      sourcePreference: pref,
      tasks: [], nextTasksCursor: null, runtimes: [], loadingTasks: false,
      loadingRuntimes: false, runtimeError: null, error: null
    })
    await Promise.all([get().loadTasks(), get().loadRuntimes()])
  },

  async resetFixtures() {
    if (get().sourcePreference === 'fixture') await get().setSourcePreference('fixture')
  },

  deactivate() {
    invalidateRequests()
    set({ ...emptySelection, loadingTasks: false, loadingRuntimes: false })
  },

  setStatusFilter(statusFilter) {
    set({ statusFilter })
  },

  setRuntimeFilter(runtimeFilter) {
    set({ runtimeFilter })
  },

  setSearchQuery(searchQuery) {
    set({ searchQuery })
  },

  setShowTaskIds(showTaskIds) {
    set({ showTaskIds })
  },

  setFoldLowValueEvents(foldLowValueEvents) {
    set({ foldLowValueEvents })
  },

  toggleFoldGroup(groupId) {
    set((state) => ({
      expandedFoldGroups: {
        ...state.expandedFoldGroups,
        [groupId]: !state.expandedFoldGroups[groupId]
      }
    }))
  },

  setEventSourceFilter(eventSourceFilter) {
    set({ eventSourceFilter })
  },

  setShowAllRuntimeFixtures(showAllRuntimeFixtures) {
    set({ showAllRuntimeFixtures })
  }
}))


// Poll the visible live monitor even when it is empty or every known task is terminal.
// A different window can admit the first (or next) task without notifying this renderer.
export function startExecutionMonitorPolling(visible: boolean, isFixture: boolean): (() => void) | undefined {
  if (!visible || isFixture) return
  let stopped = false
  let delay = 2000
  let timer: ReturnType<typeof setTimeout>
  const poll = async (): Promise<void> => {
    if (stopped || useExecutionStore.getState().isFixture) return
    let failed = false
    try {
      await useExecutionStore.getState().refreshVisibleTasks()
    } catch {
      failed = true
    }
    if (stopped || useExecutionStore.getState().isFixture) return
    const current = useExecutionStore.getState()
    delay = failed || current.error || current.detailError ? Math.min(delay * 2, 10000) : 2000
    timer = setTimeout(() => void poll(), delay)
  }
  timer = setTimeout(() => void poll(), delay)
  return () => { stopped = true; clearTimeout(timer) }
}
