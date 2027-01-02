import type { ToolDef, ToolEnv } from '../../tools'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { verifyReadBoundary } from './restrictedRead'
import type { Turn } from '../../agent/session'
import type { TaskPermission } from '@shared/proposals'

export type RestrictedTaskPermission = TaskPermission

/** A governed turn must carry the complete main-issued binding. Legacy turns remain separate. */
export function restrictedTaskPermission(turn: Pick<Turn, 'execution' | 'proposalBinding' | 'proposalSignal'>): RestrictedTaskPermission | undefined {
  if (!turn.execution && !turn.proposalBinding && !turn.proposalSignal) return undefined
  const scope = turn.proposalBinding?.approvalScope as { runtimeId?: unknown; workspace?: unknown; permission?: unknown } | undefined
  if (!turn.execution || !turn.proposalSignal || !turn.proposalBinding || scope?.runtimeId !== 'opencode-acp' ||
      scope.workspace !== 'worktree' || (scope.permission !== 'read-only' && scope.permission !== 'controlled-edit') ||
      !turn.proposalBinding.executionWorktreeId || !turn.execution.taskId ||
      !Number.isSafeInteger(turn.execution.generation) || turn.execution.generation < 1 ||
      turn.execution.permission !== scope.permission) {
    throw new Error('Restricted OpenCode requires a verified task permission and execution binding.')
  }
  turn.proposalSignal.throwIfAborted()
  turn.execution.assertActive()
  return scope.permission
}

/** Keep file-changing, process, browser, memory and recursive-agent tools closed until governed. */
export const RESTRICTED_ACP_ALLOWLIST = Object.freeze(['Ask', 'TodoWrite'] as const)
// OpenCode V2 uses ordered rules. The final external-directory denial is
// defense in depth; the process sandbox also covers paths OpenCode considers internal.
export const RESTRICTED_OPENCODE_CONFIG = JSON.stringify({
  update: 'disable', snapshots: false, formatter: false,
  permissions: [
    { action: '*', resource: '*', effect: 'deny' },
    ...['read', 'glob', 'grep', 'question', 'todowrite', 'galaxy_*', 'webfetch'].map((action) => ({ action, resource: '*', effect: 'allow' })),
    ...['edit', 'shell'].map((action) => ({ action, resource: '*', effect: 'ask' })),
    { action: 'external_directory', resource: '*', effect: 'deny' }
  ]
})

/** Native mutations and subprocesses are never approved for governed turns.
 * Controlled edits use the independently gated host Bridge tool.
 */
export function governedOpenCodeConfig(permission: RestrictedTaskPermission): string {
  return JSON.stringify({
    update: 'disable', snapshots: false, formatter: false,
    permissions: [
      { action: '*', resource: '*', effect: 'deny' },
      ...['read', 'glob', 'grep'].map((action) => ({ action, resource: '*', effect: 'allow' })),
      ...(permission === 'controlled-edit' ? [{ action: 'galaxy_*', resource: '*', effect: 'allow' }] : []),
      { action: 'edit', resource: '*', effect: 'deny' },
      { action: 'shell', resource: '*', effect: 'deny' },
      { action: 'external_directory', resource: '*', effect: 'deny' }
    ]
  })
}

/** Reject explicit external paths before presenting a permission prompt. */
export function isRestrictedExternalPermission(call: Record<string, unknown>, root: string): boolean {
  const input = call.rawInput && typeof call.rawInput === 'object' ? call.rawInput as Record<string, unknown> : {}
  const kind = String(call.kind ?? '').toLowerCase()
  const title = String(call.title ?? '').toLowerCase()
  const action = String(input.action ?? input.permission ?? '').toLowerCase()
  if (kind === 'external_directory' || action === 'external_directory' ||
      /external[ _-]directory/.test(title)) return true
  const paths = [
    ...[input.path, input.filePath, input.file_path, input.directory, input.cwd].filter((value): value is string => typeof value === 'string'),
    ...(Array.isArray(call.locations) ? call.locations.flatMap((entry: unknown) =>
      entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).path === 'string'
        ? [(entry as { path: string }).path] : []) : [])
  ]
  return paths.some((path) => {
    const tail = relative(root, isAbsolute(path) ? path : resolve(root, path))
    return tail === '..' || tail.startsWith('..' + sep) || isAbsolute(tail)
  })
}

export interface RestrictedBridgePolicy {
  readonly runtimeId: 'opencode-acp'
  readonly taskId: string
  readonly workspaceId: string
  readonly execution?: { readonly taskId: string; readonly generation: number }
  readonly permission?: RestrictedTaskPermission
  readonly isActive: () => boolean
}

export function restrictedBridgeTools(tools: readonly ToolDef[], permission?: RestrictedTaskPermission): ToolDef[] {
  if (permission) return permission === 'controlled-edit' ? tools.filter((tool) => tool.name === 'Edit' && tool.kind === 'edit') : []
  return tools.filter((tool) =>
    (tool.name === 'Ask' && tool.kind === 'ask') || (tool.name === 'TodoWrite' && tool.kind === 'task'))
}

export async function assertRestrictedBridgeCall(policy: RestrictedBridgePolicy, env: ToolEnv, name?: string): Promise<void> {
  const { session } = env
  const worktree = session.chat.worktree
  const binding = worktree?.restricted
  if (policy.execution?.taskId !== env.execution?.taskId || policy.execution?.generation !== env.execution?.generation) {
    throw new Error('Restricted ACP Bridge execution binding is invalid.')
  }
  if (policy.runtimeId !== 'opencode-acp' || !binding || binding.runtimeId !== policy.runtimeId ||
      session.id !== policy.taskId || session.agentId !== 'main' || binding.taskId !== policy.taskId ||
      binding.workspaceId !== policy.workspaceId || binding.projectId !== session.chat.projectId ||
      env.cwd !== worktree.path || env.signal.aborted || session.removed) {
    throw new Error('Restricted ACP Bridge identity or worktree is invalid.')
  }
  const allowed = policy.permission ? policy.permission === 'controlled-edit' && name === 'Edit'
    : RESTRICTED_ACP_ALLOWLIST.some((tool) => tool === name)
  if (policy.permission && (!policy.execution || !env.execution || env.runtimeId !== 'opencode-acp' ||
      !env.proposalSignal || env.permissionMode !== 'ask')) throw new Error('Restricted ACP task permission binding is invalid.')
  if (name !== undefined && (!policy.isActive() || !allowed)) {
    throw new Error('Restricted ACP Bridge tool is not allowed in this active connection.')
  }
  await verifyReadBoundary({ root: worktree.path, device: binding.rootDevice, inode: binding.rootInode })
  if (name !== undefined && env.execution) await env.execution.validate(session, env.cwd, 'opencode-acp')
  if (env.signal.aborted || env.proposalSignal?.aborted || (name !== undefined && !policy.isActive())) throw new Error('Restricted ACP Bridge connection stopped.')
}
