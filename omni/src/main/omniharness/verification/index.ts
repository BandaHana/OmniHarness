import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import type { ExecutionTask } from '@shared/execution'
import type { TaskEvidenceQuery } from '@shared/scopeVerification'
import { store } from '../../store'
import { run } from '../../util'
import { checkpointEvidence } from '../../services/checkpoints'
import { ProposalRepository } from '../collaboration/proposalRepository'
import { ExecutionTaskRepository } from '../governance/taskRepository'
import { verifyTaskWorkspace } from '../governance/executionGovernance'
import { historyPage, inspectScope } from './scopeVerification'

const tasks = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))
const proposals = new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals'))

export async function verifyScopeWorkspace(task: ExecutionTask, projectId: string): Promise<boolean> {
  const project = store.project(projectId)
  const workspace = task.workspace
  const scope = task.proposal.approvalScope
  if (!project || !workspace || task.projectId !== projectId || scope.projectId !== projectId) return false
  try {
    await verifyTaskWorkspace(workspace, workspace.worktreePath)
    const projectPath = await realpath(project.path)
    if (scope.workspace === 'local') return projectPath === workspace.worktreePath
    if (!task.proposal.executionWorktreeId || task.proposal.executionWorktreeId !== workspace.workspaceId ||
        scope.worktreeId !== workspace.workspaceId) return false
    const common = async (cwd: string) => {
      const result = await run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, timeout: 5000 })
      if (result.code !== 0 || !result.stdout.trim()) throw new Error('Git identity unavailable.')
      return realpath(result.stdout.trim())
    }
    return await common(projectPath) === await common(workspace.worktreePath)
  } catch { return false }
}

export const scopeVerification = {
  async history(projectId: string, query: TaskEvidenceQuery = {}) {
    return historyPage(await tasks.list({ projectId }), projectId, query, (chatId) => proposals.get(chatId))
  },
  async inspect(projectId: string, taskId: string) {
    const task = await tasks.get(taskId)
    if (task.projectId !== projectId) throw new Error('Task does not belong to this project.')
    const [doc, events] = await Promise.all([proposals.get(task.chatId), tasks.events(taskId)])
    const workspaceVerified = await verifyScopeWorkspace(task, projectId)
    const result = await inspectScope(task, doc, events, {
      workspaceVerified, snapshots: (before, after, paths) => checkpointEvidence(task.chatId, before, after, paths)
    })
    if (workspaceVerified && !await verifyScopeWorkspace(task, projectId)) throw new Error('Workspace identity changed.')
    return result
  }
}
