import { describe, expect, it, vi } from 'vitest'
import {
  createExecutionAdapter,
  FixtureExecutionDataAdapter,
  hasLiveExecutionApi,
  IpcExecutionDataAdapter
} from '../../../src/renderer/src/execution/adapter'
import type { ExecutionApi } from '../../../src/renderer/src/execution/contract'

describe('FixtureExecutionDataAdapter', () => {
  it('marks adapter and runtime records as fixture data', async () => {
    const adapter = new FixtureExecutionDataAdapter()
    expect(adapter.mode).toBe('fixture')
    expect(adapter.isFixture).toBe(true)
    const runtimes = await adapter.listRuntimes()
    expect(runtimes.length).toBe(2)
    expect(runtimes.every((runtime) => runtime.isFixture)).toBe(true)
  })

  it('supports sorting, filtering, cursor pagination, and rejects unknown cursors', async () => {
    const adapter = new FixtureExecutionDataAdapter()
    const page1 = await adapter.listTasks({ limit: 3 })
    expect(page1.ok).toBe(true)
    if (!page1.ok) return
    expect(page1.data.items.length).toBe(3)
    expect(page1.data.nextCursor).toBeTruthy()

    const page2 = await adapter.listTasks({ limit: 3, cursor: page1.data.nextCursor! })
    expect(page2.ok).toBe(true)
    if (!page2.ok) return
    expect(page2.data.items.length).toBe(3)
    expect(page2.data.items.every((task) => !page1.data.items.some((prev) => prev.taskId === task.taskId))).toBe(true)

    const badCursor = await adapter.listTasks({ cursor: 'nonexistent-cursor' })
    expect(badCursor.ok).toBe(false)
    if (!badCursor.ok) expect(badCursor.error.code).toBe('INVALID_ARGUMENT')

    const byChat = await adapter.listTasks({ chatId: 'chat-fx-dashboard' })
    expect(byChat.ok).toBe(true)
    if (byChat.ok) expect(byChat.data.items.length).toBe(2)
  })

  it('cancels an active task idempotently and appends a HostExecutionEvent', async () => {
    const adapter = new FixtureExecutionDataAdapter()
    const first = await adapter.cancelTask('task-fx-001')
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.data.status).toBe('cancelling')

    const second = await adapter.cancelTask('task-fx-001')
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.data.status).toBe('cancelling')

    const events = await adapter.listEvents('task-fx-001')
    expect(events.ok).toBe(true)
    if (!events.ok) return
    const cancelEvents = events.data.items.filter((event) => event.operation === 'task.cancel')
    expect(cancelEvents.length).toBe(1)
    expect(cancelEvents[0].eventType).toBe('HostExecutionEvent')
    expect(cancelEvents[0].source).toBe('host')
    expect(cancelEvents[0].evidence).toBe('host-recorded')

    const missing = await adapter.cancelTask('task-missing')
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error.code).toBe('NOT_FOUND')
  })
})

describe('IpcExecutionDataAdapter and selection', () => {
  it('selects IPC adapter when window.galaxy.execution is available and reports missing IPC without fixtures', async () => {
    const mockApi: ExecutionApi = {
      listTasks: vi.fn().mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } }),
      getTask: vi.fn(),
      listEvents: vi.fn(),
      listRuntimes: vi.fn().mockResolvedValue({ ok: true, data: [
        { runtimeId: 'galaxy-native', policy: 'managed', observedAt: null, activeTaskCount: 0 },
        { runtimeId: 'opencode-acp', policy: 'restricted', observedAt: null, activeTaskCount: 0 }
      ] }),
      resolveWorkspaceFile: vi.fn(),
      reviewWorkspace: vi.fn(),
      cancelTask: vi.fn()
    }

    expect(hasLiveExecutionApi(undefined)).toBe(false)
    expect(hasLiveExecutionApi({ execution: mockApi })).toBe(true)

    const live = createExecutionAdapter('auto', { execution: mockApi })
    expect(live.mode).toBe('ipc')
    expect(live.isFixture).toBe(false)

    const unavailable = createExecutionAdapter('auto', undefined)
    expect(unavailable.mode).toBe('ipc')
    expect(unavailable.isFixture).toBe(false)
    expect(await unavailable.listTasks()).toMatchObject({ ok: false, error: { code: 'UNAVAILABLE' } })
    expect(createExecutionAdapter('fixture').isFixture).toBe(true)
  })

  it('never mixes fixture data into IPC responses and wraps transport rejections cleanly', async () => {
    const mockApi: ExecutionApi = {
      listTasks: vi.fn().mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } }),
      getTask: vi.fn().mockResolvedValue({ ok: false, error: { code: 'NOT_FOUND', message: 'Missing' } }),
      listEvents: vi.fn().mockRejectedValue(new Error('IPC channel closed')),
      listRuntimes: vi.fn().mockResolvedValue({ ok: true, data: [
        { runtimeId: 'galaxy-native', policy: 'managed', observedAt: null, activeTaskCount: 0 },
        { runtimeId: 'opencode-acp', policy: 'restricted', observedAt: null, activeTaskCount: 0 }
      ] }),
      resolveWorkspaceFile: vi.fn(),
      reviewWorkspace: vi.fn(),
      cancelTask: vi.fn().mockResolvedValue({ ok: false, error: { code: 'CONFLICT', message: 'State changed' } })
    }

    const adapter = new IpcExecutionDataAdapter(mockApi)
    expect(adapter.isFixture).toBe(false)

    const list = await adapter.listTasks()
    expect(list).toEqual({ ok: true, data: { items: [], nextCursor: null } })

    const detail = await adapter.getTask('unknown')
    expect(detail).toEqual({ ok: false, error: { code: 'NOT_FOUND', message: 'Missing' } })

    const events = await adapter.listEvents('task-1')
    expect(events.ok).toBe(false)
    if (!events.ok) {
      expect(events.error.code).toBe('UNAVAILABLE')
      expect(events.error.message).toContain('IPC channel closed')
    }

    const cancel = await adapter.cancelTask('task-1')
    expect(cancel).toEqual({ ok: false, error: { code: 'CONFLICT', message: 'State changed' } })

    const runtimes = await adapter.listRuntimes()
    expect(runtimes.map((runtime) => runtime.status)).toEqual(['unverified', 'restricted'])
    expect(runtimes.every((runtime) => runtime.capabilitySnapshot === null && !runtime.isFixture)).toBe(true)
  })
})
