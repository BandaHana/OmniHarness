import type { ToolDef, ToolEnv } from '../../tools'
import { verifyReadBoundary } from './restrictedRead'

/** Keep file-changing, process, browser, memory and recursive-agent tools closed until governed. */
export const RESTRICTED_ACP_ALLOWLIST = Object.freeze(['Ask', 'TodoWrite'] as const)
export const RESTRICTED_OPENCODE_CONFIG = '{"permission":{"edit":"ask","bash":"ask","webfetch":"allow"}}'

export interface RestrictedBridgePolicy {
  readonly runtimeId: 'opencode-acp'
  readonly taskId: string
  readonly workspaceId: string
  readonly execution?: { readonly taskId: string; readonly generation: number }
  readonly isActive: () => boolean
}

export function restrictedBridgeTools(tools: readonly ToolDef[]): ToolDef[] {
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
  if (name !== undefined && (!policy.isActive() || !RESTRICTED_ACP_ALLOWLIST.some((tool) => tool === name))) {
    throw new Error('Restricted ACP Bridge tool is not allowed in this active connection.')
  }
  await verifyReadBoundary({ root: worktree.path, device: binding.rootDevice, inode: binding.rootInode })
  if (name !== undefined && env.execution) await env.execution.validate(session, env.cwd, 'opencode-acp')
  if (env.signal.aborted || env.proposalSignal?.aborted || (name !== undefined && !policy.isActive())) throw new Error('Restricted ACP Bridge connection stopped.')
}
