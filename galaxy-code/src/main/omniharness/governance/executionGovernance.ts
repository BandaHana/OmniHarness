import { realpath, stat } from 'node:fs/promises'
import type { ExecutionTask, TaskStatus, TaskWorkspace } from '@shared/execution'
import { isHostEditRuntime, type CapabilitySnapshot, type RuntimeId } from '@shared/omniharness'
import { sameScope } from '../collaboration/proposalModel'
import type { ProposalBuildBinding } from '@shared/proposals'
import type { Session } from '../../agent/session'
import { run } from '../../util'
import { persistentFingerprint } from '../runtime/persistentFingerprint'
import type { CapabilityRegistry } from '../runtime/capabilityRegistry'
import { ExecutionTaskRepository, isTerminalTask, TaskConflictError, type NewExecutionEvent } from './taskRepository'

export interface TaskExecution {
  readonly taskId: string
  readonly generation: number
  readonly permission: import('@shared/proposals').TaskPermission
  /** The engine calls this immediately before the model loop or ACP prompt. */
  start(snapshot: CapabilitySnapshot, sessionId: string, cwd: string): Promise<void>
  validate(session: Session, cwd: string, runtimeId: RuntimeId): Promise<void>
  assertActive(): void
  record(event: NewExecutionEvent, outcome?: boolean): Promise<void>
  report(event: NewExecutionEvent): void
}

export async function captureWorkspace(session: Session): Promise<TaskWorkspace> {
  const path = await realpath(await session.cwd())
  const identity = await stat(path, { bigint: true })
  if (!identity.isDirectory()) throw new Error('Execution workspace is not a directory.')
  const worktree = session.chat.worktree
  const head = await run('git', ['rev-parse', 'HEAD'], { cwd: path, timeout: 5000 }).catch(() => null)
  return {
    workspaceId: worktree?.restricted?.workspaceId ?? worktree?.branch ?? persistentFingerprint([session.chat.projectId, path]),
    worktreePath: path, baseCommit: worktree?.restricted?.baseCommit ?? (head?.code === 0 ? head.stdout.trim() : null),
    device: String(identity.dev), inode: String(identity.ino)
  }
}

export async function verifyTaskWorkspace(workspace: TaskWorkspace, cwd: string): Promise<void> {
  const path = await realpath(cwd)
  const identity = await stat(path, { bigint: true })
  if (path !== workspace.worktreePath || !identity.isDirectory() || String(identity.dev) !== workspace.device || String(identity.ino) !== workspace.inode) {
    throw new Error('Execution workspace identity changed.')
  }
}

interface LiveTask {
  valid: boolean
  cancellation?: Promise<ExecutionTask>
  eventFailure?: Error
}

/** Only Main owns live generation handles. Historical records never recreate a handle. */
export class ExecutionGovernance {
  private readonly active = new Map<string, LiveTask>()
  private readonly cancellations = new Map<string, Promise<ExecutionTask>>()
  constructor(readonly repository: ExecutionTaskRepository, private readonly capabilities: CapabilityRegistry) {}

  async createTask(proposal: ProposalBuildBinding, snapshot: CapabilitySnapshot): Promise<ExecutionTask> {
    const { projectId, chatId, runtimeId } = proposal.approvalScope
    if (snapshot.runtimeId !== runtimeId || proposal.approvalScope.permissionUnconfirmed ||
        !['read-only', 'controlled-edit'].includes(proposal.approvalScope.permission)) throw new Error('Task runtime or permission capability mismatch.')
    await this.capabilities.persist(snapshot)
    return this.repository.create({ proposal, projectId, chatId, runtimeId, runtimeType: snapshot.runtimeType,
      capabilitySnapshotId: snapshot.capabilitySnapshotId, capabilityFingerprint: snapshot.configurationFingerprint })
  }

  async transition(id: string, status: TaskStatus, reason: string | null = null): Promise<ExecutionTask> {
    if (this.cancellations.has(id)) throw new TaskConflictError('Cancellation is in progress.')
    const task = await this.repository.get(id)
    if (this.cancellations.has(id)) throw new TaskConflictError('Cancellation is in progress.')
    return this.repository.transition(id, task.revision, status, reason)
  }

  private async verifySnapshot(task: ExecutionTask, actual = false): Promise<void> {
    const id = actual ? task.executionCapabilitySnapshotId : task.capabilitySnapshotId
    const expected = actual ? task.executionCapabilityFingerprint : task.capabilityFingerprint
    if (!id) throw new Error('Task capability snapshot is missing.')
    const snapshot = await this.capabilities.historical(id)
    if (snapshot.runtimeId !== task.runtimeId || snapshot.configurationFingerprint !== expected) throw new Error('Task capability snapshot does not match.')
  }

  async prepare(id: string, workspace: TaskWorkspace, scope: ProposalBuildBinding): Promise<ExecutionTask> {
    const task = await this.repository.get(id)
    if (task.proposal.approvalScope.permissionUnconfirmed || this.cancellations.has(id) || task.status !== 'validating' || task.proposal.approvalId !== scope.approvalId ||
        task.proposal.proposalId !== scope.proposalId || task.proposal.version !== scope.version ||
        task.proposal.contentHash !== scope.contentHash || !sameScope(task.proposal.approvalScope, scope.approvalScope) ||
        task.runtimeId !== scope.approvalScope.runtimeId ||
        (scope.approvalScope.workspace === 'worktree' && workspace.workspaceId !== scope.executionWorktreeId)) throw new Error('Task launch binding mismatch.')
    await this.verifySnapshot(task)
    await verifyTaskWorkspace(workspace, workspace.worktreePath)
    return this.repository.transition(id, task.revision, 'starting', null, { workspace })
  }

  open(task: ExecutionTask, signal: AbortSignal, revalidate: () => Promise<void>, invalidate?: () => void): TaskExecution {
    if (task.proposal.approvalScope.permissionUnconfirmed || !['read-only', 'controlled-edit'].includes(task.proposal.approvalScope.permission) || task.status !== 'starting' || this.active.has(task.taskId) || this.cancellations.has(task.taskId)) throw new Error('Execution task cannot start twice.')
    const live: LiveTask = { valid: true }
    this.active.set(task.taskId, live)
    const assertActive = () => {
      if (live.eventFailure) throw live.eventFailure
      if (!live.valid || signal.aborted || this.active.get(task.taskId) !== live) throw new Error('Execution generation is no longer authorized.')
    }
    const check = async (status: TaskStatus) => {
      assertActive()
      const current = await this.repository.get(task.taskId)
      if (current.status !== status || current.executionGeneration !== task.executionGeneration) throw new Error('Execution generation or status changed.')
      await this.verifySnapshot(current)
      if (status === 'running') await this.verifySnapshot(current, true)
      assertActive()
      return current
    }
    const record = async (event: NewExecutionEvent, outcome = false) => {
      if (!outcome) assertActive()
      try {
        await this.repository.append(task.taskId, [event], outcome ? undefined : task.executionGeneration)
      } catch (err) {
        if (!(err instanceof TaskConflictError)) live.eventFailure = new Error('Execution event could not be persisted.', { cause: err })
        throw err
      }
    }
    return Object.freeze({
      record,
      report: (event: NewExecutionEvent) => {
        void record(event).catch(() => {
          // Generation revocation discards late activity. Failed storage blocks subsequent host operations.
        })
      },
      taskId: task.taskId, generation: task.executionGeneration, permission: task.proposal.approvalScope.permission, assertActive,
      start: async (snapshot: CapabilitySnapshot, sessionId: string, cwd: string) => {
        const current = await check('starting')
        if (snapshot.runtimeId !== task.runtimeId || !current.workspace) throw new Error('Runtime startup identity mismatch.')
        const permission = task.proposal.approvalScope.permission
        const controlled = permission === 'controlled-edit'
        if (permission !== 'read-only' && !controlled) throw new Error('Task permission is missing.')
        const host = snapshot.hostConfiguration
        if (task.runtimeId === 'galaxy-native') {
          const expected = controlled ? ['Read', 'List', 'Edit'] : ['Read', 'List']
          if (!host.tools || host.externalMcpCount !== 0 || host.tools.length !== expected.length ||
              host.tools.some((tool) => !expected.includes(tool))) throw new Error('Native task tool scope is invalid.')
        }
        if (isHostEditRuntime(task.runtimeId)) {
          const scopedRuntime = task.runtimeId === 'codex-app-server' ? host.codex?.threadReadOnly : host.claude?.hostToolsOnly
          const allowed = controlled ? ['Edit', 'Read', 'List'] : ['Read', 'List']
          if (!scopedRuntime || host.externalMcpCount !== 0 || !host.tools ||
              (controlled && !host.tools.includes('Edit')) || (!controlled && host.tools.includes('Edit')) ||
              host.tools.some((tool) => !allowed.includes(tool)) || host.permissionMode !== 'ask') {
            throw new Error('Task requires a scoped runtime and matching host tools.')
          }
        }
        if (task.runtimeId === 'opencode-acp') {
          const acp = host.acp
          const policy = acp?.restrictedPolicy
          const allowed = controlled ? ['Edit'] : []
          if (snapshot.policyStatus !== 'restricted' || !acp?.connected || !acp.sessionEstablished || acp.writeTextFile ||
              acp.terminal || !policy?.active || !policy.worktreeVerified || policy.writeHandlerEnabled ||
              policy.workspaceId !== current.workspace.workspaceId || policy.taskPermission !== permission || !policy.hostEditOnly ||
              host.externalMcpCount !== 0 || policy.bridgeAllowlist.length !== allowed.length ||
              policy.bridgeAllowlist.some((tool) => !allowed.includes(tool))) {
            throw new Error('Restricted ACP capability binding is not active for this workspace and permission.')
          }
        }
        await this.capabilities.persist(snapshot)
        await verifyTaskWorkspace(current.workspace, cwd)
        await revalidate()
        assertActive()
        await this.repository.transition(task.taskId, current.revision, 'running', null, {
          runtimeSessionId: sessionId, executionCapabilitySnapshotId: snapshot.capabilitySnapshotId,
          executionCapabilityFingerprint: snapshot.configurationFingerprint
        })
        await revalidate()
        assertActive()
      },
      validate: async (session: Session, cwd: string, runtimeId: RuntimeId) => {
        try {
          const current = await check('running')
          if (session.id !== task.chatId || session.chat.projectId !== task.projectId || runtimeId !== task.runtimeId || !current.workspace ||
              (session.chat.worktree?.restricted?.workspaceId ?? session.chat.worktree?.branch ?? null) !== (task.proposal.approvalScope.workspace === 'worktree' ? current.workspace.workspaceId : null)) {
            throw new Error('Operation does not belong to the authorized runtime and workspace.')
          }
          await verifyTaskWorkspace(current.workspace, cwd)
          await revalidate()
          assertActive()
        } catch (error) {
          if (invalidate && live.valid && !signal.aborted) {
            live.valid = false
            invalidate()
          }
          throw error
        }
      }
    })
  }

  cancelTask(id: string, reason: string): Promise<ExecutionTask> {
    const pending = this.cancellations.get(id)
    if (pending) return pending
    const live = this.active.get(id)
    if (live) {
      live.valid = false
      if (live.cancellation) return live.cancellation
    }
    const cancel = async () => {
      for (;;) {
        const task = await this.repository.get(id)
        if (isTerminalTask(task) || task.status === 'cancelling') return task
        try { return await this.repository.transition(id, task.revision, 'cancelling', reason) }
        catch (err) {
          if ((await this.repository.get(id)).revision === task.revision) throw err
        }
      }
    }
    const result = cancel()
    this.cancellations.set(id, result)
    if (live) live.cancellation = result
    return result
  }

  async finish(id: string, failed: boolean, interrupted: boolean, uncertain: boolean, reason: string | null): Promise<ExecutionTask> {
    const live = this.active.get(id)
    if (live) live.valid = false
    try {
      await this.cancellations.get(id)
      for (;;) {
        let task = await this.repository.get(id)
        if (isTerminalTask(task)) return task
        if (interrupted && task.status !== 'cancelling') task = await this.cancelTask(id, reason ?? 'Execution cancelled.')
        const status = uncertain ? 'recovery_required' : failed || live?.eventFailure ? 'failed' : task.status === 'cancelling' ? 'cancelled' :
          task.status === 'running' ? 'completed' : 'failed'
        try {
          return await this.repository.transition(id, task.revision, status, reason ?? live?.eventFailure?.message ?? null)
        } catch (err) {
          if (!(err instanceof TaskConflictError) || (await this.repository.get(id)).revision === task.revision) throw err
        }
      }
    } finally {
      this.active.delete(id)
      this.cancellations.delete(id)
    }
  }

  /** A restarted process cannot prove that an old engine or its descendants finished. */
  async recoverTasks(inspect: (task: ExecutionTask) => Promise<string[]>, unreadable = (file: string) => {
    console.error('Execution recovery skipped an unreadable task record', file)
  }): Promise<void> {
    for (const task of await this.repository.list({}, unreadable)) {
      if (isTerminalTask(task)) continue
      let issues: string[]
      try { issues = await inspect(task) }
      catch { issues = ['Recovery inspection unavailable; previous execution state could not be verified.'] }
      try { await this.verifySnapshot(task); if (task.startedAt) await this.verifySnapshot(task, true) }
      catch { issues.push('Capability snapshot missing or invalid.') }
      if (task.workspace) {
        try { await verifyTaskWorkspace(task.workspace, task.workspace.worktreePath) }
        catch { issues.push('Workspace missing or identity changed.') }
      }
      const neverStarted = ['created', 'validating', 'queued'].includes(task.status)
      const status = neverStarted && !issues.length ? 'interrupted' : 'recovery_required'
      await this.repository.transition(task.taskId, task.revision, status,
        ['Host restarted. No execution was resumed.', ...issues, ...(!neverStarted ? ['Previous runtime termination is unconfirmed.'] : [])].join(' '))
    }
  }
}
