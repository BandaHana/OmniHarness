import type {
  ExecutionApi,
  ExecutionEventDTO,
  ExecutionPage,
  ExecutionPageQuery,
  ExecutionResult,
  ProposalStatusRecord,
  RuntimeStatusRecord,
  TaskDetail,
  TaskListQuery,
  TaskSummary
} from './contract'
import {
  FIXTURE_EVENTS,
  FIXTURE_PROPOSALS,
  FIXTURE_RUNTIMES,
  FIXTURE_TASKS
} from './fixtures'
import { isTerminalStatus, sortTasks, sortTimelineEvents } from './viewModels'

export interface ExecutionDataAdapter {
  readonly mode: 'ipc' | 'fixture'
  readonly isFixture: boolean
  listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>>
  getTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
  listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>>
  cancelTask(taskId: string): Promise<ExecutionResult<TaskDetail>>
  listRuntimes(): Promise<RuntimeStatusRecord[]>
  getProposalStatus(task: TaskDetail): Promise<ProposalStatusRecord | null>
}

export type GalaxyApiWithOptionalExecution = { execution?: ExecutionApi }

const DEFAULT_PAGE_LIMIT = 30
const MAX_PAGE_LIMIT = 100

function toSummary(detail: TaskDetail): TaskSummary {
  return {
    taskId: detail.taskId,
    projectId: detail.projectId,
    chatId: detail.chatId,
    proposalVersion: detail.proposalVersion,
    permission: detail.permission,
    runtimeId: detail.runtimeId,
    status: detail.status,
    progress: detail.progress,
    createdAt: detail.createdAt,
    startedAt: detail.startedAt,
    updatedAt: detail.updatedAt,
    completedAt: detail.completedAt,
    failureReason: detail.failureReason
  }
}

function normalizeLimit(limit: number | undefined): ExecutionResult<number> {
  if (limit === undefined) return { ok: true, data: DEFAULT_PAGE_LIMIT }
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ARGUMENT',
        message: `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}.`
      }
    }
  }
  return { ok: true, data: limit }
}

function transportMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function transportError(err: unknown): ExecutionResult<never> {
  const message = transportMessage(err)
  return { ok: false, error: { code: 'UNAVAILABLE', message } }
}

/**
 * Adapter for the real Electron preload IPC contract (window.galaxy.execution).
 * Never injects or falls back to fixture data.
 */
export class IpcExecutionDataAdapter implements ExecutionDataAdapter {
  readonly mode = 'ipc' as const
  readonly isFixture = false

  constructor(private readonly api: ExecutionApi | undefined) {}

  async listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>> {
    try {
      if (!this.api) throw new Error('Connection unavailable: window.galaxy.execution is missing or incomplete.')
      return await this.api.listTasks(query)
    } catch (err) {
      return transportError(err)
    }
  }

  async getTask(taskId: string): Promise<ExecutionResult<TaskDetail>> {
    try {
      if (!this.api) throw new Error('Connection unavailable: window.galaxy.execution is missing or incomplete.')
      return await this.api.getTask(taskId)
    } catch (err) {
      return transportError(err)
    }
  }

  async listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>> {
    try {
      if (!this.api) throw new Error('Connection unavailable: window.galaxy.execution is missing or incomplete.')
      return await this.api.listEvents(taskId, query)
    } catch (err) {
      return transportError(err)
    }
  }

  async cancelTask(taskId: string): Promise<ExecutionResult<TaskDetail>> {
    try {
      if (!this.api) throw new Error('Connection unavailable: window.galaxy.execution is missing or incomplete.')
      return await this.api.cancelTask(taskId)
    } catch (err) {
      return transportError(err)
    }
  }

  async listRuntimes(): Promise<RuntimeStatusRecord[]> {
    if (!this.api) return []
    let result
    try {
      result = await this.api.listRuntimes()
    } catch (error) {
      throw new Error(`UNAVAILABLE: ${transportMessage(error)}`)
    }
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return result.data.map((runtime) => ({
      runtimeId: runtime.runtimeId,
      displayName: runtime.runtimeId === 'claude-agent-sdk' ? 'Claude Agent SDK' : runtime.runtimeId === 'codex-app-server' ? 'Codex App Server' : runtime.runtimeId === 'galaxy-native' ? 'Galaxy Native' : 'OpenCode ACP',
      status: runtime.policy === 'restricted' ? 'restricted' : 'unverified',
      policySummary: runtime.runtimeId === 'claude-agent-sdk'
        ? 'Experimental · Unverified. Live API inference has not been verified yet.'
        : runtime.policy === 'restricted' ? 'Host operations use the Restricted ACP policy.'
          : 'Live capability verification is unavailable.',
      capabilitySnapshot: null,
      lastCheckedAt: runtime.observedAt,
      activeTaskCount: runtime.activeTaskCount,
      errorDetail: null,
      isFixture: false
    }))
  }

  async getProposalStatus(_task: TaskDetail): Promise<ProposalStatusRecord | null> {
    return null
  }
}

/**
 * Isolated in-memory fixture adapter honoring EXECUTION_UI_CONTRACT.md v1 sorting,
 * cursor pagination, error codes, and idempotent cancellation.
 */
export class FixtureExecutionDataAdapter implements ExecutionDataAdapter {
  readonly mode = 'fixture' as const
  readonly isFixture = true

  private readonly tasks = new Map<string, TaskDetail>()
  private readonly events = new Map<string, ExecutionEventDTO[]>()
  private readonly runtimes: RuntimeStatusRecord[]
  private readonly proposals = new Map<string, ProposalStatusRecord>()

  constructor() {
    for (const task of FIXTURE_TASKS) {
      this.tasks.set(task.taskId, structuredClone(task))
    }
    for (const [taskId, list] of Object.entries(FIXTURE_EVENTS)) {
      this.events.set(taskId, structuredClone([...list]))
    }
    this.runtimes = structuredClone([...FIXTURE_RUNTIMES])
    for (const [proposalId, proposal] of Object.entries(FIXTURE_PROPOSALS)) {
      this.proposals.set(proposalId, structuredClone(proposal))
    }
  }

  async listTasks(query?: TaskListQuery): Promise<ExecutionResult<ExecutionPage<TaskSummary>>> {
    const limitResult = normalizeLimit(query?.limit)
    if (!limitResult.ok) return limitResult
    const limit = limitResult.data

    let filtered = sortTasks([...this.tasks.values()])
    if (query?.projectId !== undefined) {
      filtered = filtered.filter((task) => task.projectId === query.projectId)
    }
    if (query?.chatId !== undefined) {
      filtered = filtered.filter((task) => task.chatId === query.chatId)
    }

    let startIndex = 0
    if (query?.cursor !== undefined) {
      const idx = filtered.findIndex((task) => task.taskId === query.cursor)
      if (idx < 0) {
        return {
          ok: false,
          error: { code: 'INVALID_ARGUMENT', message: `Unknown task cursor: ${query.cursor}` }
        }
      }
      startIndex = idx + 1
    }

    const slice = filtered.slice(startIndex, startIndex + limit)
    const nextCursor = startIndex + limit < filtered.length && slice.length > 0
      ? slice[slice.length - 1].taskId
      : null

    return {
      ok: true,
      data: {
        items: slice.map(toSummary),
        nextCursor
      }
    }
  }

  async getTask(taskId: string): Promise<ExecutionResult<TaskDetail>> {
    const task = this.tasks.get(taskId)
    if (!task) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `Task not found: ${taskId}` }
      }
    }
    return { ok: true, data: structuredClone(task) }
  }

  async listEvents(taskId: string, query?: ExecutionPageQuery): Promise<ExecutionResult<ExecutionPage<ExecutionEventDTO>>> {
    if (!this.tasks.has(taskId)) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `Task not found: ${taskId}` }
      }
    }
    const limitResult = normalizeLimit(query?.limit)
    if (!limitResult.ok) return limitResult
    const limit = limitResult.data

    const sorted = sortTimelineEvents(this.events.get(taskId) ?? [])
    let startIndex = 0
    if (query?.cursor !== undefined) {
      const idx = sorted.findIndex((event) => event.eventId === query.cursor)
      if (idx < 0) {
        return {
          ok: false,
          error: { code: 'INVALID_ARGUMENT', message: `Unknown event cursor: ${query.cursor}` }
        }
      }
      startIndex = idx + 1
    }

    const slice = sorted.slice(startIndex, startIndex + limit)
    const nextCursor = startIndex + limit < sorted.length && slice.length > 0
      ? slice[slice.length - 1].eventId
      : null

    return {
      ok: true,
      data: {
        items: structuredClone(slice),
        nextCursor
      }
    }
  }

  async cancelTask(taskId: string): Promise<ExecutionResult<TaskDetail>> {
    const task = this.tasks.get(taskId)
    if (!task) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `Task not found: ${taskId}` }
      }
    }
    if (isTerminalStatus(task.status) || task.status === 'cancelling') {
      return { ok: true, data: structuredClone(task) }
    }

    const nowIso = new Date().toISOString()
    const updated: TaskDetail = {
      ...task,
      status: 'cancelling',
      updatedAt: nowIso,
      cancellationReason: 'Cancellation requested from Execution Monitor (fixture).'
    }
    this.tasks.set(taskId, updated)

    const existing = this.events.get(taskId) ?? []
    const nextSeq = existing.reduce((max, event) => Math.max(max, event.sequence), 0) + 1
    existing.push({
      eventId: `evt-cancel-${taskId}-${nextSeq}`,
      sequence: nextSeq,
      taskId,
      runtimeId: task.runtimeId,
      eventType: 'HostExecutionEvent',
      source: 'host',
      evidence: 'host-recorded',
      timestamp: nowIso,
      operation: 'task.cancel',
      filePath: null,
      status: 'cancelling',
      result: 'Cancellation accepted in fixture adapter; authorization invalidated.',
      metadata: { fixture: true }
    })
    this.events.set(taskId, existing)

    return { ok: true, data: structuredClone(updated) }
  }

  async listRuntimes(): Promise<RuntimeStatusRecord[]> {
    return structuredClone(this.runtimes)
  }

  async getProposalStatus(task: TaskDetail): Promise<ProposalStatusRecord | null> {
    const record = this.proposals.get(task.proposalId)
    return record ? structuredClone(record) : null
  }
}

export function hasLiveExecutionApi(galaxy: GalaxyApiWithOptionalExecution | undefined): boolean {
  return Boolean(
    galaxy?.execution &&
    typeof galaxy.execution.listTasks === 'function' &&
    typeof galaxy.execution.getTask === 'function' &&
    typeof galaxy.execution.listEvents === 'function' &&
    typeof galaxy.execution.cancelTask === 'function'
  )
}

export function createExecutionAdapter(
  preference: 'auto' | 'fixture',
  galaxy?: GalaxyApiWithOptionalExecution
): ExecutionDataAdapter {
  if (preference === 'fixture') return new FixtureExecutionDataAdapter()
  return new IpcExecutionDataAdapter(hasLiveExecutionApi(galaxy) ? galaxy?.execution : undefined)
}
