import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionApi, ExecutionEventDTO, ExecutionPage, ExecutionResult, TaskDetail } from '@shared/execution'
import { useExecutionStore } from '../../../src/renderer/src/execution/executionStore'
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
  vi.unstubAllGlobals()
})

describe('Execution Monitor request isolation', () => {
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
