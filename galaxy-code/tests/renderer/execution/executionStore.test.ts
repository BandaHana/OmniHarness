import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionApi, ExecutionEventDTO, ExecutionPage, ExecutionResult, TaskDetail } from '@shared/execution'
import { startExecutionMonitorPolling, useExecutionStore } from '../../../src/renderer/src/execution/executionStore'
import { FIXTURE_EVENTS, FIXTURE_TASKS } from '../../../src/renderer/src/execution/fixtures'

const [first, second] = FIXTURE_TASKS
const get = useExecutionStore.getState
const success = <T>(data: T): ExecutionResult<T> => ({ ok: true, data })
const page = (taskId: string): ExecutionPage<ExecutionEventDTO> => ({
  items: [...FIXTURE_EVENTS[taskId]], nextCursor: 'next-page'
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((complete) => { resolve = complete })
  return { promise, resolve }
}

const api = {
  listRuntimes: vi.fn<ExecutionApi['listRuntimes']>(),
  listTasks: vi.fn<ExecutionApi['listTasks']>(),
  getTask: vi.fn<ExecutionApi['getTask']>(),
  listEvents: vi.fn<ExecutionApi['listEvents']>(),
  cancelTask: vi.fn<ExecutionApi['cancelTask']>()
}

beforeEach(async () => {
  vi.resetAllMocks()
  api.listRuntimes.mockResolvedValue(success([]))
  api.listTasks.mockResolvedValue(success({ items: [first, second], nextCursor: null }))
  api.getTask.mockImplementation(async (id) => success(id === first.taskId ? first : second))
  api.listEvents.mockImplementation(async (id) => success(page(id)))
  vi.stubGlobal('window', { galaxy: { execution: api } })
  await get().setSourcePreference('auto')
  await get().selectTask(first.taskId)
})

afterEach(() => {
  get().deactivate()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Execution Monitor request isolation', () => {
  it('discovers the first and next task by polling even with an initially empty or terminal list', async () => {
    await get().selectTask(null)
    api.listTasks.mockResolvedValue(success({ items: [], nextCursor: null }))
    await get().loadTasks()
    expect(get().tasks).toEqual([])
    vi.useFakeTimers()
    const stop = startExecutionMonitorPolling(true, false)!
    try {
      await vi.advanceTimersByTimeAsync(2000)
      expect(get().tasks).toEqual([])
      const completed = { ...first, status: 'completed' as const }
      api.listTasks.mockResolvedValue(success({ items: [completed], nextCursor: null }))
      await vi.advanceTimersByTimeAsync(2000)
      expect(get().tasks.map(task => task.taskId)).toEqual([first.taskId])
      api.listTasks.mockResolvedValue(success({ items: [completed, second], nextCursor: null }))
      await vi.advanceTimersByTimeAsync(2000)
      expect(get().tasks).toHaveLength(2)
    } finally { stop() }
    const calls = api.listTasks.mock.calls.length
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.listTasks).toHaveBeenCalledTimes(calls)
  })

  it('does not poll a hidden monitor or fixture mode', async () => {
    vi.useFakeTimers()
    const calls = api.listTasks.mock.calls.length
    expect(startExecutionMonitorPolling(false, false)).toBeUndefined()
    expect(startExecutionMonitorPolling(true, true)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.listTasks).toHaveBeenCalledTimes(calls)
  })

  it('does not reschedule polling if the monitor closes during a request', async () => {
    vi.useFakeTimers()
    const list = deferred<ExecutionResult<ExecutionPage<TaskDetail>>>()
    api.listTasks.mockReturnValueOnce(list.promise)
    const stop = startExecutionMonitorPolling(true, false)!
    await vi.advanceTimersByTimeAsync(2000)
    const calls = api.listTasks.mock.calls.length
    stop()
    list.resolve(success({ items: [], nextCursor: null }))
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.listTasks).toHaveBeenCalledTimes(calls)
  })

  it('refreshes active task state and evidence, then stops fetching a terminal detail', async () => {
    const running = { ...first, status: 'running' as const }
    const completed = { ...first, status: 'completed' as const }
    api.getTask.mockResolvedValueOnce(success(running))
    await get().selectTask(first.taskId)
    api.listTasks.mockResolvedValue(success({ items: [completed, second], nextCursor: null }))
    api.getTask.mockResolvedValueOnce(success(completed))
    const before = api.getTask.mock.calls.length
    await get().refreshVisibleTasks()
    expect(get().selectedTaskDetail?.status).toBe('completed')
    expect(get().tasks.find((task) => task.taskId === first.taskId)?.status).toBe('completed')
    await get().refreshVisibleTasks()
    expect(api.getTask).toHaveBeenCalledTimes(before + 1)
  })

  it('does not start overlapping monitor requests', async () => {
    const list = deferred<ExecutionResult<ExecutionPage<TaskDetail>>>()
    const detail = deferred<ExecutionResult<TaskDetail>>()
    api.listTasks.mockReturnValueOnce(list.promise)
    api.getTask.mockReturnValueOnce(detail.promise)
    const firstRefresh = get().refreshVisibleTasks()
    await get().refreshVisibleTasks()
    list.resolve(success({ items: [first], nextCursor: null }))
    detail.resolve(success(first))
    await firstRefresh
    expect(get().selectedTaskDetail?.taskId).toBe(first.taskId)
  })

  it('discards pagination after switching tasks and returning to the original task', async () => {
    const late = deferred<ExecutionResult<ExecutionPage<ExecutionEventDTO>>>()
    api.listEvents.mockReturnValueOnce(late.promise)
    const request = get().loadMoreEvents()
    await get().selectTask(second.taskId)
    expect(get().events.every((event) => event.taskId === second.taskId)).toBe(true)
    await get().selectTask(first.taskId)
    late.resolve(success({ items: [], nextCursor: 'stale' }))
    await request
    expect(get().nextEventsCursor).toBe('next-page')
  })

  it('rejects event pages identified as belonging to another task', async () => {
    api.listEvents.mockResolvedValueOnce(success(page(second.taskId)))
    await get().loadMoreEvents()
    expect(get().detailError).toContain('another task')
    expect(get().events.every((event) => event.taskId === first.taskId)).toBe(true)
  })

  it('keeps a late cancellation isolated from a different selected task and its cancellation', async () => {
    const late = deferred<ExecutionResult<TaskDetail>>()
    const next = deferred<ExecutionResult<TaskDetail>>()
    api.cancelTask.mockReturnValueOnce(late.promise).mockReturnValueOnce(next.promise)
    const request = get().cancelSelectedTask()
    await get().selectTask(second.taskId)
    const nextRequest = get().cancelSelectedTask()
    late.resolve(success({ ...first, status: 'cancelled' }))
    await request
    expect(get().selectedTaskDetail?.taskId).toBe(second.taskId)
    expect(get().cancellingTaskId).toBe(second.taskId)
    next.resolve(success(first))
    await nextRequest
    expect(get().cancelError).toContain('another task')
    expect(get().selectedTaskDetail?.taskId).toBe(second.taskId)
  })

  it('discards old data after a source switch and exposes missing IPC', async () => {
    const late = deferred<ExecutionResult<ExecutionPage<TaskDetail>>>()
    api.listTasks.mockReturnValueOnce(late.promise)
    const request = get().loadTasks()
    await get().setSourcePreference('fixture')
    late.resolve(success({ items: [], nextCursor: 'stale' }))
    await request
    expect(get().isFixture).toBe(true)
    expect(get().tasks.length).toBeGreaterThan(2)
    vi.stubGlobal('window', { galaxy: {} })
    await get().setSourcePreference('auto')
    expect(get().tasks).toEqual([])
    expect(get().isFixture).toBe(false)
    expect(get().error).toContain('window.galaxy.execution')
  })

  it('ignores pending detail responses after deactivation', async () => {
    const late = deferred<ExecutionResult<TaskDetail>>()
    api.getTask.mockReturnValueOnce(late.promise)
    const request = get().refreshSelectedTask()
    get().deactivate()
    const afterUnmount = get()
    late.resolve(success(first))
    await request
    expect(get()).toBe(afterUnmount)
  })
})
