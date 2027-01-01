import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { RUNTIME_IDS, RUNTIME_TYPES } from '@shared/omniharness'
import type { ExecutionEventDTO, ExecutionTask, TaskStatus } from '@shared/execution'
import { fingerprint, freezeSnapshot } from '../runtime/capabilityModel'
import { writeJsonAtomic } from '../../util'

const id = z.string().min(1)
const uuid = z.uuid()
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const time = z.iso.datetime()
const status = z.enum(['created', 'validating', 'queued', 'starting', 'running', 'cancelling', 'cancelled', 'completed', 'failed', 'interrupted', 'recovery_required'])
const runtimeId = z.enum(RUNTIME_IDS)
const schema = z.strictObject({
  taskId: uuid, projectId: id.nullable(), chatId: id,
  proposal: z.strictObject({
    proposalId: id, version: z.number().int().positive(), contentHash: hash, approvalId: id,
    approvalScope: z.strictObject({ permission: z.enum(['read-only', 'controlled-edit']).optional(), permissionUnconfirmed: z.literal(true).optional(), projectId: id.nullable(), chatId: id, runtimeId, workspace: z.enum(['local', 'worktree']), worktreeId: id.nullable(), configurationFingerprint: hash.optional() }).transform((scope) => ({ ...scope, permission: scope.permission ?? 'read-only' as const, ...(!scope.permission ? { permissionUnconfirmed: true as const } : {}) })),
    executionWorktreeId: id.nullable().optional()
  }),
  runtimeId, runtimeType: z.enum(['native', 'acp', 'app-server', 'agent-sdk']),
  capabilitySnapshotId: uuid, capabilityFingerprint: hash,
  executionCapabilitySnapshotId: uuid.nullable(), executionCapabilityFingerprint: hash.nullable(),
  runtimeSessionId: id.nullable(),
  workspace: z.strictObject({ workspaceId: id, worktreePath: id, baseCommit: id.nullable(), device: id, inode: id }).nullable(),
  status, executionGeneration: z.number().int().positive(), revision: z.number().int().positive(),
  createdAt: time, updatedAt: time, startedAt: time.nullable(), completedAt: time.nullable(),
  cancellationReason: z.string().nullable(), failureReason: z.string().nullable(),
  history: z.array(z.strictObject({ status, at: time, generation: z.number().int().positive(), reason: z.string().nullable() })).min(1)
})
const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
  created: ['validating', 'queued', 'cancelling', 'failed', 'interrupted', 'recovery_required'],
  validating: ['queued', 'starting', 'cancelling', 'failed', 'interrupted', 'recovery_required'],
  queued: ['validating', 'cancelling', 'failed', 'interrupted', 'recovery_required'],
  starting: ['running', 'cancelling', 'failed', 'interrupted', 'recovery_required'],
  running: ['cancelling', 'completed', 'failed', 'recovery_required'],
  cancelling: ['cancelled', 'failed', 'recovery_required'],
  cancelled: [], completed: [], failed: [], interrupted: [], recovery_required: []
}
export class TaskNotFoundError extends Error {
  constructor() { super('Execution task not found.') }
}
export class TaskConflictError extends Error {}

export const isTerminalTask = (task: ExecutionTask): boolean => transitions[task.status].length === 0

export type CreateBinding = Pick<ExecutionTask, 'projectId' | 'chatId' | 'proposal' | 'runtimeId' | 'runtimeType' | 'capabilitySnapshotId' | 'capabilityFingerprint'>
type TransitionBinding = Partial<Pick<ExecutionTask, 'workspace' | 'runtimeSessionId' | 'executionCapabilitySnapshotId' | 'executionCapabilityFingerprint'>>

const eventFields = {
  eventId: uuid, sequence: z.number().int().positive(), taskId: uuid, runtimeId,
  timestamp: time, operation: z.string().min(1).max(120), filePath: z.string().max(4096).nullable(),
  status: z.string().min(1).max(64), result: z.string().max(500).nullable(),
  metadata: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
}
const eventSchema = z.discriminatedUnion('eventType', [
  z.strictObject({ ...eventFields, eventType: z.literal('AgentActivity'), source: z.enum(['native-agent', 'acp-runtime', 'codex-runtime', 'claude-runtime']), evidence: z.literal('reported') }),
  z.strictObject({ ...eventFields, eventType: z.literal('HostExecutionEvent'), source: z.literal('host'), evidence: z.literal('host-recorded') }),
  z.strictObject({ ...eventFields, eventType: z.literal('WorkspaceChangeEvent'), source: z.literal('workspace-checkpoint'), evidence: z.literal('observed') })
])
export type NewExecutionEvent = ExecutionEventDTO extends infer Event
  ? Event extends ExecutionEventDTO ? Omit<Event, 'eventId' | 'sequence' | 'taskId' | 'runtimeId' | 'timestamp'> : never
  : never

interface TaskRecord { task: ExecutionTask; events: readonly ExecutionEventDTO[] }

function parseRecord(value: unknown, taskId: string): TaskRecord {
  const raw = z.strictObject({
    schemaVersion: z.literal(1), checksum: hash, task: z.unknown(), events: z.array(eventSchema)
  }).parse(value)
  if (fingerprint({ task: raw.task, events: raw.events }) !== raw.checksum) throw new Error('Execution task checksum is invalid.')
  const task = schema.parse(raw.task)
  const events = raw.events
  if (task.taskId !== taskId ||
      task.proposal.approvalScope.chatId !== task.chatId || task.proposal.approvalScope.projectId !== task.projectId ||
      task.proposal.approvalScope.runtimeId !== task.runtimeId || RUNTIME_TYPES[task.runtimeId] !== task.runtimeType ||
      task.revision !== task.history.length || task.history[0].status !== 'created' ||
      task.history.at(-1)?.status !== task.status || task.history.at(-1)?.generation !== task.executionGeneration ||
      task.history.some((entry, i) => i > 0 && (!transitions[task.history[i - 1].status].includes(entry.status) ||
        entry.generation !== task.history[i - 1].generation + (entry.status === 'cancelling' || transitions[entry.status].length === 0 ? 1 : 0))) ||
      (task.startedAt !== null && (!task.workspace || !task.runtimeSessionId || !task.executionCapabilitySnapshotId || !task.executionCapabilityFingerprint))) {
    throw new Error('Execution task integrity validation failed.')
  }
  const eventIds = new Set<string>()
  for (const [index, event] of events.entries()) {
    if (event.taskId !== taskId || event.runtimeId !== task.runtimeId || event.sequence !== index + 1 || eventIds.has(event.eventId)) {
      throw new Error('Execution event integrity validation failed.')
    }
    eventIds.add(event.eventId)
  }
  return freezeSnapshot({ task, events })
}

/** Single Main writer. Each transition is a compare-and-swap with an appended lifecycle entry. */
export class ExecutionTaskRepository {
  private tail: Promise<unknown> = Promise.resolve()
  constructor(private readonly root: () => string, private readonly write = writeJsonAtomic) {}

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation)
    this.tail = result.catch(() => {})
    return result
  }

  file(taskId: string): string { return join(this.root(), uuid.parse(taskId) + '.json') }

  private async read(taskId: string): Promise<TaskRecord> {
    try {
      return parseRecord(JSON.parse(await readFile(this.file(taskId), 'utf8')), taskId)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new TaskNotFoundError()
      throw new Error('Execution task record is unreadable or invalid.', { cause: err })
    }
  }

  async get(taskId: string): Promise<ExecutionTask> { return (await this.read(taskId)).task }

  async events(taskId: string): Promise<readonly ExecutionEventDTO[]> { return (await this.read(taskId)).events }

  async list(filter: { chatId?: string; projectId?: string | null } = {}, unreadable?: (file: string) => void): Promise<ExecutionTask[]> {
    const files = await readdir(this.root()).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return []
      throw err
    })
    const tasks = await Promise.all(files.filter((file) => file.endsWith('.json')).map(async (file) => {
      try { return await this.get(file.slice(0, -5)) }
      catch (error) {
        if (!unreadable) throw error
        unreadable(file)
        return null
      }
    }))
    return tasks.filter((task): task is ExecutionTask => task !== null).filter((task) => (filter.chatId === undefined || filter.chatId === task.chatId) &&
      (filter.projectId === undefined || filter.projectId === task.projectId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.taskId.localeCompare(a.taskId))
  }

  private async save(task: ExecutionTask, events: readonly ExecutionEventDTO[]): Promise<ExecutionTask> {
    const record = { schemaVersion: 1, checksum: fingerprint({ task, events }), task, events }
    const validated = parseRecord(record, task.taskId)
    await this.write(this.file(task.taskId), record)
    return validated.task
  }

  private event(task: ExecutionTask, sequence: number, fields: NewExecutionEvent): ExecutionEventDTO {
    return { ...fields, eventId: randomUUID(), sequence, taskId: task.taskId, runtimeId: task.runtimeId, timestamp: new Date().toISOString() }
  }

  private lifecycleEvent(task: ExecutionTask, next: TaskStatus, sequence: number, generation: number): ExecutionEventDTO {
    return this.event(task, sequence, { eventType: 'HostExecutionEvent', source: 'host', evidence: 'host-recorded',
      operation: 'task.lifecycle', status: next, filePath: null, result: null, metadata: { generation } })
  }

  append(taskId: string, fields: readonly NewExecutionEvent[], generation?: number): Promise<void> {
    if (!fields.length) return Promise.resolve()
    return this.serialize(async () => {
      const { task, events } = await this.read(taskId)
      if (isTerminalTask(task) || generation !== undefined && (task.status !== 'running' || task.executionGeneration !== generation)) {
        throw new TaskConflictError('Task generation no longer accepts these events.')
      }
      await this.save(task, [...events, ...fields.map((field, i) => this.event(task, events.length + i + 1, field))])
    })
  }

  create(binding: CreateBinding): Promise<ExecutionTask> {
    return this.serialize(async () => {
      const prior = await this.list()
      if (prior.some((task) => task.proposal.approvalId === binding.proposal.approvalId)) {
        throw new TaskConflictError('This approval already has an execution task. Review and approve again to start another task.')
      }
      const now = new Date().toISOString()
      const task: ExecutionTask = {
        ...binding, taskId: randomUUID(), workspace: null, runtimeSessionId: null,
        executionCapabilitySnapshotId: null, executionCapabilityFingerprint: null,
        status: 'created', revision: 1, executionGeneration: 1, createdAt: now, updatedAt: now,
        startedAt: null, completedAt: null, cancellationReason: null, failureReason: null,
        history: [{ status: 'created', at: now, generation: 1, reason: null }]
      }
      return this.save(task, [this.lifecycleEvent(task, 'created', 1, 1)])
    })
  }

  transition(taskId: string, revision: number, next: TaskStatus, reason: string | null = null, binding: TransitionBinding = {}): Promise<ExecutionTask> {
    return this.serialize(async () => {
      const { task, events } = await this.read(taskId)
      if (task.revision !== revision || !transitions[task.status].includes(next)) throw new TaskConflictError('Execution task state changed or transition is invalid.')
      if (Object.keys(binding).some((key) => !['workspace', 'runtimeSessionId', 'executionCapabilitySnapshotId', 'executionCapabilityFingerprint'].includes(key))) throw new Error('Execution task binding is immutable.')
      if (binding.workspace !== undefined && (task.workspace || next !== 'starting') ||
          Object.keys(binding).some((key) => key !== 'workspace' && next !== 'running')) throw new Error('Execution binding can only be set once at launch.')
      if (next === 'starting' && !binding.workspace || next === 'running' &&
          (!binding.runtimeSessionId || !binding.executionCapabilitySnapshotId || !binding.executionCapabilityFingerprint)) {
        throw new Error('Execution startup requires a complete binding.')
      }
      const now = new Date().toISOString()
      const terminal = transitions[next].length === 0
      const generation = task.executionGeneration + (next === 'cancelling' || terminal ? 1 : 0)
      return this.save({ ...task, ...binding, status: next, revision: revision + 1, executionGeneration: generation,
        updatedAt: now, startedAt: next === 'running' ? now : task.startedAt,
        completedAt: terminal ? now : null,
        cancellationReason: next === 'cancelling' ? reason : task.cancellationReason,
        failureReason: ['failed', 'interrupted', 'recovery_required'].includes(next) ? reason : task.failureReason,
        history: [...task.history, { status: next, at: now, generation, reason }] }, [...events, this.lifecycleEvent(task, next, events.length + 1, generation)])
    })
  }
}
