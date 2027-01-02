import { isAcpAutoSelected, accountEnabled, usesGalaxyTools, findModel, normalizeEffort, resolveModels } from '@shared/catalog'
import {
  PagePromptInput, PagePromptAnswer,
  ACCOUNT_LABELS,
  ACP_ACCOUNTS,
  SUBSCRIPTION_ACCOUNT,
  acpAgentFor,
  type AgentMode,
  type Chat,
  type Attachment,
  type ChatEvent,
  type Item,
  type NewChatInput,
  type PromptMentions,
  type QueuedMessage,
  type ResolvedModel,
  type SendInput,
  type Subscription,
  type ToolItem,
  type UiEvent,
  type UserItem,
  type WorktreeInfo,
  type WorktreeMergeResult,
  type WorktreeMergeStrategy,
  type WorktreeStatus,
  type AgentRunPatch
} from '@shared/types'
import { acpAgent, disposeAcp, runAcp } from '../engines/acp'
import { compactClaude, runClaude } from '../engines/claude'
import { runGovernedClaude } from '../engines/claudeGoverned'
import { disposeCodex, runCodex } from '../engines/codex'
import { compactChat, runNative } from '../engines/native'
import { changedFiles, removeCheckpoints, restoreFiles, snapshot } from '../services/checkpoints'
import { createRestrictedWorktree, createWorktree, gitInfo, mergeWorktree, removeWorktree, retainRestrictedWorktree, updateWorktree, verifyRestrictedWorktree, worktreeStatus } from '../services/git'
import { browser } from '../services/browser'
import { chromeBrowser } from '../services/chromeBrowser'
import { computer } from '../services/computer'
import { terminals } from '../services/terminal'
import { stopRevertedBackgroundProcesses } from '../tools/shell'
import { generateTitle, MissingKeyError } from '../services/openrouter'
import { store } from '../store'
import { errorMessage, isAbortError, mimeOf, newId, oneLine, truncateMiddle } from '../util'
import { PLAN_ARTIFACT, parseFrontMatter } from '@shared/artifacts'
import { realpath, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Session, type Turn } from './session'
import type { PendingEvent } from '../tools/events'
import { AgentTeam } from './team'
import { observeRuntimeCapabilities, runtimeCapabilityRegistry } from '../omniharness/runtime/capabilityRegistry'
import { isHostEditRuntime, type RuntimeId } from '@shared/omniharness'
import type { ProposalBuildBinding, ProposalBuildRequest, ProposalDecisionInput, ProposalRef, TaskPermission } from '@shared/proposals'
import type { CorrectionRequest, ProposalComparisonRequest, ProposalReviewState } from '@shared/b7C01'
import { ProposalManager, type ApprovedBuild, type ProposalContext } from '../omniharness/collaboration/proposalManager'
import { ProposalRepository } from '../omniharness/collaboration/proposalRepository'
import { createHandoffDraft } from '../omniharness/collaboration/planDraft'
import { handoffBindings, parseHandoffRequest, RuntimeHandoffService } from '../omniharness/collaboration/runtimeHandoff'
import { boundProposal } from '../omniharness/verification/scopeVerification'
import { scopeVerification, verifyScopeWorkspace } from '../omniharness/verification'
import type { HandoffBrief, HandoffRequest, HandoffTarget } from '@shared/runtimeHandoff'
import { assertPlanPath, planDraftPath } from '../omniharness/collaboration/planDraft'
import { sameScope } from '../omniharness/collaboration/proposalModel'
import { runningNowBlock } from './prompt'
import { ExecutionGovernance, captureWorkspace, verifyTaskWorkspace } from '../omniharness/governance/executionGovernance'
import { createExecutionApi } from '../omniharness/governance/executionApi'
import { ExecutionTaskRepository, isTerminalTask } from '../omniharness/governance/taskRepository'
import { projectMemory } from '../omniharness/memory'
import type { MemoryRecipient } from '@shared/projectMemory'
import { persistentFingerprint } from '../omniharness/runtime/persistentFingerprint'
import { ALL_TOOLS, mcpTools } from '../tools'
import { editTool } from '../tools/fs'
import { restrictedBridgeTools, RESTRICTED_OPENCODE_CONFIG } from '../omniharness/runtime/restrictedPolicy'
import type { ExecutionTask } from '@shared/execution'

/** Told to the agent, never shown in the chat, when the user presses Start Multitasking while it works. */
const MULTITASK_STARTED = `<multitask_started>
The user just pressed Start Multitasking. Multitask mode is now on and you are the coordinator: you only have the subagent tools and Ask.
- Hand the work you were doing over to a subagent now. Say in its prompt what is already done and what remains, with the files and results so far, so it carries on from where you stopped.
- Give the user's other pending requests to subagents too, one subagent per independent task, all started in this turn.
</multitask_started>`

const CODEX_NO_MULTITASK = 'Codex Plan and Build require an independent project chat and do not support Multitask.'

function runtimeName(runtimeId: RuntimeId): string {
  const names: Record<RuntimeId, string> = {
    'galaxy-native': 'Galaxy Native', 'opencode-acp': 'OpenCode',
    'codex-app-server': 'Codex', 'claude-agent-sdk': 'Claude'
  }
  return names[runtimeId]
}

function handoffInstructions(runtimeId: RuntimeId): string {
  return `Current target Runtime: ${runtimeName(runtimeId)} (${runtimeId}). Execute only steps clearly assigned to this Runtime. Steps for other runtimes are historical reference only. Re-read relevant files only in your target workspace. Do not read the source workspace or external directories. For read-only tasks, never modify files. If the assignment or required scope is unclear, stop and ask the user.`
}

function correctionMode(runtime?: RuntimeId): ProposalReviewState['correctionMode'] {
  if (runtime === 'galaxy-native') return 'native-plan'
  if (runtime === 'codex-app-server') return 'codex-plan'
  if (runtime === 'claude-agent-sdk') return 'claude-plan'
  return runtime ? 'switch-to-native' : 'unavailable'
}

class ChatManager {
  private sessions = new Map<string, Session>()
  private readonly governance = new ExecutionGovernance(
    new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks')), runtimeCapabilityRegistry)
  readonly execution = createExecutionApi(this.governance.repository, (taskId) => this.cancelExecutionTask(taskId), async (chatId) => {
    const chat = store.chats.get(chatId)
    if (!chat) return null
    const doc = await this.proposals.getDocument(chatId)
    return doc?.proposal.projectId === chat.projectId ? doc : null
  })
  private readonly activeBuilds = new Map<string, { taskId: string; controller: AbortController; authorization: AbortController; cancel?: Promise<void>; cancelDeadline?: ReturnType<typeof setTimeout> }>()
  private readonly chatLocks = new Map<string, Promise<void>>()

  private async withChatLock<T>(chatId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.chatLocks.get(chatId) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => { release = resolve })
    this.chatLocks.set(chatId, current)
    await previous
    try {
      return await operation()
    } finally {
      release()
      if (this.chatLocks.get(chatId) === current) this.chatLocks.delete(chatId)
    }
  }
  private readonly proposals = new ProposalManager(
    new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals')),
    async (chatId) => {
      const active = this.activeBuilds.get(chatId)
      if (active) await this.cancelActive(chatId, 'Proposal approval was revoked or superseded.')
    }
  )
  private emitChat: (event: ChatEvent) => void = () => {}
  private emitUi: (event: UiEvent) => void = () => {}

  connect(emitChat: (event: ChatEvent) => void, emitUi: (event: UiEvent) => void): void {
    this.emitChat = emitChat
    this.emitUi = emitUi
  }

  private session(chatId: string): Session {
    let session = this.sessions.get(chatId)
    if (!session) {
      const chat = store.chats.get(chatId)
      if (!chat) throw new Error('Chat not found')
      session = new Session(
        chat,
        (event) => this.emitChat(event),
        (event) => this.emitUi(event)
      )
      // Listeners do not survive a restart.
      if (chat.resumeAfter) session.patchChat({ resumeAfter: null })
      this.sessions.set(chatId, session)
    }
    return session
  }

  models(): ResolvedModel[] {
    return resolveModels(store.settings)
  }

  private runtimeId(model: ResolvedModel | null | undefined): RuntimeId | null {
    if (model?.subscription === 'Default') return 'galaxy-native'
    if (model?.subscription === 'Codex') return 'codex-app-server'
    if (model?.subscription === 'Claude') return 'claude-agent-sdk'
    if (model && SUBSCRIPTION_ACCOUNT[model.subscription] === 'opencode') return 'opencode-acp'
    return null
  }

  private configurationFingerprint(session: Session, runtimeId: RuntimeId): string {
    const settings = store.settings
    return persistentFingerprint({
      runtimeId, model: session.chat.modelKey, project: session.projectPath,
      permission: session.chat.permissionMode, sessionAllow: session.doc.engine.sessionAllow ?? [],
      accounts: settings.accounts, acpEnabled: settings.acpEnabled, acpConfig: session.chat.acpConfig ?? {},
      acpAgent: runtimeId === 'opencode-acp' ? acpAgent('opencode') : null,
      restrictedPolicy: RESTRICTED_OPENCODE_CONFIG,
      mcp: settings.mcpServers, tools: runtimeId === 'galaxy-native' ? [...ALL_TOOLS, ...mcpTools()].map(({ name, kind }) => [name, kind]) :
        restrictedBridgeTools(ALL_TOOLS).map(({ name, kind }) => [name, kind]),
      computer: settings.computerUse, browser: settings.browserAgentControl, chrome: settings.browserChromeControl,
      autoApproval: settings.autoApprovalModelId, disabledProviders: settings.disabledProviders, autoRouter: settings.autoRouter
    })
  }

  private admissionContext(session: Session, binding: ProposalBuildBinding): ProposalContext {
    const base = this.proposalContext(session)
    const context = { ...base, scope: base.scope ? { ...base.scope, permission: binding.approvalScope.permission } : null }
    const approved = binding.approvalScope
    const actual = context.scope
    return approved.worktreeId === null && actual?.worktreeId && approved.workspace === 'worktree' &&
      sameScope(approved, { ...actual, worktreeId: null })
      ? { ...context, scope: { ...actual, worktreeId: null } } : context
  }

  private async cancelExecutionTask(taskId: string): Promise<ExecutionTask> {
    const task = await this.governance.repository.get(taskId)
    if (isTerminalTask(task) || task.status === 'cancelling') return task
    const session = this.sessions.get(task.chatId)
    if (this.activeBuilds.get(task.chatId)?.taskId === taskId) {
      await this.cancelActive(task.chatId, 'Cancelled by user.')
      return this.governance.repository.get(taskId)
    }
    if (session?.chat.queued.some((entry) => entry.taskId === taskId)) {
      session.patchChat({ queued: session.chat.queued.filter((entry) => entry.taskId !== taskId) })
    }
    if (task.status === 'starting' || task.status === 'running') {
      await this.governance.cancelTask(taskId, 'Cancelled by user.')
      return this.governance.finish(taskId, false, true, true, 'No live host handle can confirm runtime termination.')
    }
    return this.cancelQueued(taskId, 'Cancelled by user.')
  }

  async recoverTasks(): Promise<void> {
    await this.governance.recoverTasks(async (task) => {
      const issues: string[] = []
      const chat = store.chats.get(task.chatId)
      if (!chat) return ['Chat or runtime session is unavailable.']
      const session = this.session(chat.id)
      if (task.workspace) {
        const scope = this.proposalContext(session).scope
        if (scope?.workspace === 'worktree' && scope.worktreeId !== task.workspace.workspaceId) issues.push('Workspace binding no longer matches the chat.')
        try {
          const boundPath = chat.worktree?.path ?? session.projectPath
          if (boundPath) await verifyTaskWorkspace(task.workspace, boundPath)
          else if (task.projectId || chat.worktree) throw new Error('Missing workspace.')
          if (task.runtimeId === 'opencode-acp') {
            const project = store.project(task.projectId)
            if (!project || !chat.worktree) throw new Error('Missing worktree.')
            await verifyRestrictedWorktree(project, chat.id, chat.worktree)
          }
        } catch { issues.push('Workspace or Git worktree no longer validates.') }
      }
      try {
        const context = this.proposalContext(session)
        const approved = task.proposal.approvalScope
        if (!context.scope || !sameScope(approved, { ...context.scope, permission: approved.permission,
          worktreeId: approved.worktreeId ?? null, configurationFingerprint: approved.configurationFingerprint })) throw new Error('Scope changed.')
        // Check the historical approval against its saved scope for diagnosis only.
        await this.proposals.withApproved({ ...context, scope: approved }, task.proposal, () => {})
      } catch { issues.push('Approval or current configuration no longer validates.') }
      if (task.runtimeSessionId) issues.push('Stored runtime session has no live host authorization.')
      return issues
    })
  }

  private async cancelActive(chatId: string, reason: string): Promise<void> {
    const active = this.activeBuilds.get(chatId)
    if (!active) return
    active.authorization.abort()
    active.cancel ??= (async () => {
      try {
        const pending = await this.governance.cancelTask(active.taskId, reason)
        if (!isTerminalTask(pending)) active.cancelDeadline = setTimeout(() => {
          if (this.activeBuilds.get(chatId) !== active) return
          void this.governance.finish(active.taskId, false, true, true, 'Cancellation timed out before termination could be confirmed.')
            .catch(() => this.sessions.get(chatId)?.notice('error', 'Cancellation recovery state could not be saved.'))
        }, 10_000).unref()
      }
      finally {
        active.controller.abort()
        const session = this.sessions.get(chatId)
        if (this.activeBuilds.get(chatId) === active) {
          session?.team?.abort()
          session?.cancelPending()
        }
      }
    })()
    await active.cancel
  }

  private async cancelQueued(taskId: string, reason: string): Promise<ExecutionTask> {
    await this.governance.cancelTask(taskId, reason)
    return this.governance.finish(taskId, false, true, false, reason)
  }

  private proposalContext(session: Session): ProposalContext {
    const { chat } = session
    let runtimeId = this.runtimeId(findModel(this.models(), chat.modelKey))
    let hostEditFingerprint: string | undefined
    if (isHostEditRuntime(runtimeId)) {
      const project = session.projectPath
      try {
        if (!project || chat.side || session.agentId !== 'main' || chat.worktree?.restricted ||
            (chat.workspace === 'worktree' && !chat.worktree)) throw new Error('The project workspace is unavailable.')
        const path = realpathSync(chat.worktree?.path ?? project)
        const identity = statSync(path, { bigint: true })
        if (!identity.isDirectory()) throw new Error('The project workspace is unavailable.')
        hostEditFingerprint = persistentFingerprint({ runtimeId, model: chat.modelKey, path,
          device: String(identity.dev), inode: String(identity.ino), worktree: chat.worktree?.branch,
          account: store.settings.accounts[runtimeId === 'codex-app-server' ? 'codex' : 'claude'],
          policy: runtimeId === 'codex-app-server' ? 'read-only-with-host-edit-v1' : 'sdk-host-tools-v1' })
      } catch { runtimeId = null }
    }
    return {
      chatId: chat.id, projectId: chat.projectId, knownProposalId: chat.proposalId,
      scope: runtimeId ? {
        permission: 'read-only', runtimeId, chatId: chat.id, projectId: chat.projectId,
        workspace: runtimeId === 'opencode-acp' || chat.worktree || chat.workspace === 'worktree' ? 'worktree' : 'local',
        worktreeId: chat.worktree?.restricted?.workspaceId ?? chat.worktree?.branch ?? null,
        configurationFingerprint: hostEditFingerprint ?? this.configurationFingerprint(session, runtimeId)
      } : null
    }
  }

  private readonly handoffs = new RuntimeHandoffService(
    (chatId, request) => this.readHandoff(chatId, request),
    (brief) => this.deliverHandoff(brief)
  )

  private async handoffTarget(chatId: string): Promise<HandoffTarget & { configuration: string }> {
    const session = this.session(chatId)
    const scope = this.proposalContext(session).scope
    const project = store.project(session.chat.projectId)
    if (!project || session.chat.side || !scope || isHostEditRuntime(scope.runtimeId) || session.running || session.chat.proposalId ||
        session.doc.items.length || session.chat.queued.length || this.activeBuilds.has(chatId) ||
        await this.proposals.hasProposal(this.proposalContext(session)) ||
        (await this.governance.repository.list({ chatId })).length) throw new Error('交接需要同项目的空白独立会话。')
    return this.handoffTargetIdentity(chatId)
  }

  private async handoffTargetIdentity(chatId: string): Promise<HandoffTarget & { configuration: string }> {
    const session = this.session(chatId)
    const scope = this.proposalContext(session).scope
    const project = store.project(session.chat.projectId)
    if (!project || !scope || session.chat.side) throw new Error('目标范围不可用。')
    if (scope.runtimeId === 'opencode-acp' && session.chat.worktree && !session.chat.worktree.restricted) throw new Error('目标受限工作树身份无效。')
    if (session.chat.worktree?.restricted) await verifyRestrictedWorktree(project, chatId, session.chat.worktree)
    const path = await realpath(session.chat.worktree?.path ?? project.path)
    const identity = await stat(path, { bigint: true })
    if (!identity.isDirectory()) throw new Error('目标工作区不可用。')
    const needsWorkspacePreparation = scope.runtimeId === 'opencode-acp' && !session.chat.worktree
    return { chatId, runtimeId: scope.runtimeId, needsWorkspacePreparation, workspace: scope.workspace + ' · ' + path +
      (needsWorkspacePreparation ? '（附带记忆时需先准备独立工作树，否则在 Build 时准备）' : ''),
      label: session.chat.title, configuration: persistentFingerprint([scope, path, String(identity.dev), String(identity.ino)]) }
  }

  async handoffTargets(chatId: string): Promise<HandoffTarget[]> {
    const projectId = this.memoryProject(chatId)
    const targets: HandoffTarget[] = []
    for (const chat of store.chats.values()) {
      if (chat.id === chatId || chat.projectId !== projectId) continue
      try { targets.push(await this.handoffTarget(chat.id)) } catch { /* Ineligible chats are never offered. */ }
    }
    return targets
  }

  private async readHandoff(chatId: string, request: HandoffRequest, preparing = false): Promise<HandoffBrief> {
    const projectId = this.memoryProject(chatId)
    const task = await this.governance.repository.get(request.taskId)
    const source = this.session(chatId)
    const target = this.session(request.targetChatId)
    const terminal = (status: string) => ['completed', 'failed', 'cancelled'].includes(status)
    if (task.chatId !== chatId || task.projectId !== projectId || target.chat.projectId !== projectId ||
        chatId === request.targetChatId || source.running || !terminal(task.status) ||
        !task.workspace || !await verifyScopeWorkspace(task, projectId)) throw new Error('源任务尚未安全结束或工作区身份无法验证。')
    const tasks = await this.governance.repository.list()
    if (tasks.some((t) => t.workspace?.worktreePath === task.workspace!.worktreePath && !terminal(t.status))) {
      throw new Error('工作区仍有活动或终止状态未知的任务。')
    }
    const destination = await this.handoffTarget(request.targetChatId)
    if (destination.runtimeId === task.runtimeId) throw new Error('请选择不同的 Runtime。')
    if (destination.needsWorkspacePreparation && request.memory.length && !preparing) throw new Error('请先准备目标工作树，再预览附带记忆的交接。')
    const targetSession = this.session(request.targetChatId)
    const project = store.project(projectId)!
    const targetPath = await realpath(targetSession.chat.worktree?.path ?? project.path)
    if (tasks.some((t) => t.workspace?.worktreePath === targetPath && !terminal(t.status))) {
      throw new Error('目标工作区仍有活动或终止状态未知的任务。')
    }
    const document = await this.proposals.getDocument(chatId)
    const bound = boundProposal(task, document)
    if (!bound) throw new Error('源批准版本无法验证。')
    const observation = await scopeVerification.inspect(projectId, task.taskId)
    if (observation.rows.length > 500) throw new Error('观察证据过多，请先缩小任务范围。')
    const sourceItem = bound.version.taskContext.sourceUserItemId
    const context = sourceItem ? handoffTranscript(source.doc.items.filter((item) => item.id === sourceItem),
      task.runtimeId === 'galaxy-native' ? 'Default' : task.runtimeId === 'codex-app-server' ? 'Codex' : task.runtimeId === 'claude-agent-sdk' ? 'Claude' : 'OpenCode') : ''
    const refs = request.memory
    let memory: HandoffBrief['memory'] = []
    if (refs.length) {
      let entries
      if (destination.needsWorkspacePreparation && preparing) {
        entries = await projectMemory.validateSelection(projectId, destination.runtimeId, refs)
      } else {
        const recipient = await this.memoryRecipient(request.targetChatId)
        if (recipient.runtimeId !== destination.runtimeId) throw new Error('目标记忆范围已变化。')
        entries = await projectMemory.previewGrant(recipient, refs)
      }
      memory = entries.map(({ id, revision, content }) => ({ id, revision, content }))
    }
    return { permission: request.permission, targetTask: request.targetTask, expectedResult: request.expectedResult, source: { taskId: task.taskId, chatId, projectId, runtimeId: task.runtimeId, status: task.status,
      proposal: { proposalId: bound.version.proposalId, version: bound.version.version, contentHash: bound.version.contentHash },
      workspace: task.workspace.worktreePath }, target: destination, proposalContent: bound.version.content, context,
      observations: observation.rows.map((r) => ({ path: r.path, classification: r.classification, eventId: r.evidence?.eventId ?? null })),
      coverage: observation.coverage, memory, limitations: [...observation.notes,
        '源任务状态和检查点属于历史观察。目标环境可能不同，需重新审阅与批准。'] }
  }

  async prepareHandoffWorkspace(chatId: string, raw: HandoffRequest): Promise<HandoffTarget> {
    const request = parseHandoffRequest(raw)
    const targetId = request.targetChatId
    if (this.chatLocks.has(targetId)) throw new Error('目标工作树正在准备中。')
    return this.withChatLock(targetId, async () => {
      const brief = await this.readHandoff(chatId, request, true)
      if (!request.memory.length || brief.target.runtimeId !== 'opencode-acp') throw new Error('仅附带记忆的受限 OpenCode 交接需要准备工作树。')
      if (!brief.target.needsWorkspacePreparation) return brief.target
      const session = this.session(targetId)
      if (session.removed) throw new Error('目标会话已删除。')
      await this.prepareWorktree(session, 'handoff', true, true, true)
      if (session.removed) throw new Error('目标会话已删除。')
      const prepared = await this.readHandoff(chatId, request)
      return prepared.target
    })
  }

  private async deliverHandoff(brief: HandoffBrief) {
    const chatId = brief.target.chatId
    if (this.chatLocks.has(chatId)) throw new Error('目标正在处理其他请求。')
    return this.withChatLock(chatId, async () => {
      let granted: MemoryRecipient | null = null
      try {
        const fresh = await this.readHandoff(brief.source.chatId, { taskId: brief.source.taskId, targetChatId: chatId,
          memory: brief.memory.map(({ id, revision }) => ({ id, revision })), permission: brief.permission, targetTask: brief.targetTask, expectedResult: brief.expectedResult })
        if (JSON.stringify(fresh) !== JSON.stringify(brief)) throw new Error('交接内容已变化，请重新预览。')
        const destination = await this.handoffTarget(chatId)
        if (destination.configuration !== brief.target.configuration) throw new Error('目标配置已变化。')
        const session = this.session(chatId)
        const refs = brief.memory.map(({ id, revision }) => ({ id, revision }))
        if (refs.length) {
          const recipient = await this.memoryRecipient(chatId)
          await projectMemory.grant(recipient, refs)
          granted = recipient
        }
        const targetScope = this.proposalContext(session).scope
        const workspaceLabel = !refs.length && targetScope?.workspace === 'worktree' && !targetScope.worktreeId
          ? 'worktree (prepared at Build)' : brief.target.workspace
        const content = `## 当前目标任务
${brief.targetTask}

## 预期交付结果
${brief.expectedResult}

## 来源方案（仅供历史参考）
${brief.proposalContent}` + '\n\n## 交接来源与待核对事项\n' +
          JSON.stringify({ source: { taskId: brief.source.taskId, chatId: brief.source.chatId, projectId: brief.source.projectId,
            runtimeId: brief.source.runtimeId, status: brief.source.status, proposal: brief.source.proposal },
            instructions: handoffInstructions(brief.target.runtimeId),
            target: { runtimeId: brief.target.runtimeId, workspace: workspaceLabel, configuration: brief.target.configuration, task: brief.targetTask, permission: brief.permission, expectedResult: brief.expectedResult, allowed: brief.permission === 'read-only' ? ['read workspace files'] : ['read workspace files', 'request approved workspace edits'], prohibited: ['shell', 'external tools', 'outside workspace access', ...(brief.permission === 'read-only' ? ['file changes'] : [])] },
            context: brief.context, observations: brief.observations, coverage: brief.coverage,
            selectedMemory: brief.memory.map(({ id, revision, content }) => ({ id, revision, digest: createHash('sha256').update(content).digest('hex') })),
            limitations: brief.limitations }, null, 2)
        const ref = await this.proposals.createHandoff(() => this.proposalContext(session), content,
          brief.targetTask, () => createHandoffDraft(chatId, content), brief.permission)
        session.patchChat({ proposalId: ref.proposalId, requiresOwnProposal: true })
        return ref
      } catch (error) {
        if (granted) await projectMemory.revoke(brief.source.projectId, chatId, granted.runtimeId)
        throw error
      }
    })
  }

  previewHandoff(chatId: string, request: HandoffRequest) { return this.handoffs.preview(chatId, request) }
  handoffConfirmation(chatId: string, token: string) { return this.handoffs.confirmation(chatId, token) }
  confirmHandoff(chatId: string, token: string) { return this.handoffs.confirm(chatId, token) }
  cancelHandoff(chatId: string, token: string) { this.handoffs.cancel(chatId, token) }

  async experienceScope(taskId: string) {
    const task = await this.governance.repository.get(taskId)
    try {
      const session = this.session(task.chatId)
      if (session.chat.projectId !== task.projectId) return null
      const scope = this.proposalContext(session).scope
      return scope && !task.proposal.approvalScope.permissionUnconfirmed ? { ...scope, permission: task.proposal.approvalScope.permission } : null
    } catch { return null }
  }

  memoryProject(chatId: string): string {
    const session = this.session(chatId)
    const project = store.project(session.chat.projectId)
    if (!project || session.chat.side) throw new Error('A project chat is required for project memory.')
    return project.id
  }

  async memoryRecipient(chatId: string): Promise<MemoryRecipient> {
    const session = this.session(chatId)
    const project = store.project(session.chat.projectId)
    const scope = this.proposalContext(session).scope
    if (!project || !scope || session.chat.side || (scope.workspace === 'worktree' && !scope.worktreeId)) {
      throw new Error('A verified project and workspace are required for memory sharing.')
    }
    if (scope.runtimeId === 'opencode-acp' && !session.chat.worktree?.restricted) throw new Error('A verified restricted workspace is required for memory sharing.')
    if (session.chat.worktree?.restricted) await verifyRestrictedWorktree(project, chatId, session.chat.worktree)
    const { realpath, stat } = await import('node:fs/promises')
    const path = await realpath(session.chat.worktree?.path ?? project.path)
    const identity = await stat(path, { bigint: true })
    if (!identity.isDirectory()) throw new Error('Memory workspace is unavailable.')
    return { projectId: project.id, chatId, runtimeId: scope.runtimeId,
      workspaceKey: persistentFingerprint([path, String(identity.dev), String(identity.ino), scope.worktreeId, scope.configurationFingerprint]) }
  }

  async memoryGrantRecipient(chatId: string): Promise<MemoryRecipient> {
    const session = this.session(chatId)
    if (session.running || session.chat.queued.length) throw new Error('Share memory while the chat is idle.')
    return this.memoryRecipient(chatId)
  }

  async reviewProposal(chatId: string, path: string) {
    const session = this.session(chatId)
    assertPlanPath(chatId, path)
    const review = await this.proposals.review(() => this.proposalContext(session), () => !session.running || this.activeBuilds.has(chatId))
    if (review && !session.chat.proposalId) session.patchChat({ proposalId: review.document.proposal.proposalId })
    if (review?.latestApproval && (await this.governance.repository.list({ chatId })).some((task) => task.proposal.approvalId === review.latestApproval!.approvalId)) {
      return { ...review, canBuild: false }
    }
    return review
  }

  async reviseProposalPermission(chatId: string, ref: ProposalRef, permission: TaskPermission) {
    await this.withChatLock(chatId, async () => {
      const session = this.session(chatId)
      if (session.removed) throw new Error('Chat was removed.')
      if (session.running || session.chat.queued.length || this.activeBuilds.has(chatId)) throw new Error('Stop the current task before revising permission.')
      await this.proposals.revisePermission(() => this.proposalContext(session), ref, permission)
    })
    return this.reviewProposal(chatId, planDraftPath(chatId))
  }

  async decideProposal(chatId: string, input: ProposalDecisionInput) {
    return this.withChatLock(chatId, async () => {
      const session = this.session(chatId)
      if (session.removed) throw new Error('Chat was removed.')
      if ((session.running || session.chat.status === 'running') && input.decision !== 'revoke') throw new Error('Wait for the current turn to finish before deciding on a proposal.')
      if (input.decision === 'approve') {
        const document = await this.proposals.getDocument(chatId)
        const version = document?.versions.find((v) => v.version === input.proposal.version && v.contentHash === input.proposal.contentHash)
        const handoff = version && handoffBindings(version.content)
        if (handoff && (await this.handoffTargetIdentity(chatId)).configuration !== handoff.configuration) {
          throw new Error('交接目标配置已变化，请重新交接。')
        }
      }
      return this.proposals.decide(() => this.proposalContext(session), input)
    })
  }

  compareProposal(chatId: string, from: number, to: number) {
    this.session(chatId)
    return this.proposals.compare(chatId, from, to)
  }

  async getProposalPreview(chatId: string, ref: import('@shared/proposals').ProposalRef) {
    const session = this.session(chatId)
    return this.proposals.getPreview(this.proposalContext(session), ref)
  }

  async getProposalReviewState(chatId: string): Promise<ProposalReviewState> {
    const session = this.session(chatId)
    const context = this.proposalContext(session)
    const document = await this.proposals.getDocument(chatId)
    if (!document) return { governed: false, latest: null, versions: [], planPath: null, correctionMode: correctionMode(context.scope?.runtimeId) }
    if (document.proposal.chatId !== chatId || document.proposal.projectId !== context.projectId) throw new Error('Proposal belongs to a different chat or project.')
    const latest = document.versions.at(-1)!
    const approval = document.approvals.filter((entry) => entry.version === latest.version).at(-1)
    const tasks = await this.governance.repository.list({ chatId })
    let buildBlocker: import('@shared/b7C01').BuildBlocker | null = null
    if (tasks.some((task) => task.proposal.proposalId === latest.proposalId && task.proposal.version === latest.version && task.proposal.approvalId === approval?.approvalId)) buildBlocker = 'approval-consumed'
    else if (session.running || session.chat.queued.length) buildBlocker = 'busy'
    else if (!approval) buildBlocker = 'approval-required'
    else if (approval.status === 'rejected') buildBlocker = 'rejected'
    else if (approval.status === 'revoked') buildBlocker = 'revoked'
    else if (approval.status === 'superseded') buildBlocker = 'superseded'
    else if (latest.permissionUnconfirmed || !context.scope || !sameScope(approval.approvalScope, { ...context.scope, permission: latest.permission })) buildBlocker = 'scope-changed'
    else {
      try { if (!await this.proposals.draftMatches(chatId, latest)) buildBlocker = 'draft-changed' }
      catch { buildBlocker = 'unknown' }
    }
    return { governed: true, latest: { ref: { proposalId: latest.proposalId, version: latest.version, contentHash: latest.contentHash }, status: document.proposal.status, buildBlocker },
      versions: document.versions.map((version) => ({ ref: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash }, parentVersion: version.parentVersion, createdAt: version.createdAt,
        status: document.approvals.filter((entry) => entry.version === version.version).at(-1)?.status ?? 'awaiting-approval' })),
      planPath: planDraftPath(chatId), correctionMode: correctionMode(context.scope?.runtimeId) }
  }

  async compareProposalRefs(input: ProposalComparisonRequest) {
    this.session(input.chatId)
    return this.proposals.compareRefs(input)
  }

  async reviseProposal(input: CorrectionRequest): Promise<{ accepted: true }> {
    if (!input || typeof input.chatId !== 'string' || !input.expected ||
        !['misunderstanding', 'goal-mismatch', 'missing-requirement', 'outcome-change'].includes(input.category) ||
        typeof input.text !== 'string' || input.text.trim().length < 1 || input.text.trim().length > 4000) throw new Error('Invalid correction request.')
    const chatId = input.chatId
    return this.withChatLock(chatId, async () => {
      const session = this.session(chatId)
      if (session.removed) throw new Error('Chat was removed.')
      const context = this.proposalContext(session)
      if (context.scope?.runtimeId !== 'galaxy-native' && !isHostEditRuntime(context.scope?.runtimeId)) throw new Error('Proposal revision requires Plan in Galaxy Native, Codex, or Claude.')
      if (session.running || session.chat.queued.length) throw new Error('A chat turn is already active.')
      const document = await this.proposals.getDocument(chatId)
      const current = document?.versions.at(-1)
      if (!current || current.proposalId !== input.expected.proposalId || current.version !== input.expected.version || current.contentHash !== input.expected.contentHash) {
        throw new Error('Proposal version or hash is stale. Review the latest version.')
      }
      if (!await this.proposals.draftMatches(chatId, input.expected)) throw new Error('Plan draft changed. Review the current plan before correcting it.')
      const revision = `The user explicitly corrected the previous understanding (${input.category}). Preserve the original user goal and produce a complete revised proposal. Write the full plan, not a patch, using exactly these six section headings: ## 任务目标, ## 预期结果, ## 主要步骤, ## 预计文件或模块, ## 技术假设, ## 不确定性. Also include ## 前次理解错误 with the specific earlier misunderstanding you can verify from the previous plan, and ## 纠错类别 with the exact category ${input.category}. If the earlier misunderstanding cannot be established, explicitly write 未知. Do not invent files.\n\nOriginal user goal: ${current.taskContext.userGoal || '请从对话历史还原；无法确认时明确标记未知。'}\n\nPrevious frozen proposal:\n${current.content}\n\nUser correction:\n${input.text.trim()}`
      // runTurn installs its controller synchronously before its first await. Keep the lock
      // until then so no second invoke can pass validation or enter the ordinary queue.
      void this.runTurn(session, revision, [], undefined, { mode: 'plan' })
      return { accepted: true }
    })
  }

  private async guardOrdinaryTurn(session: Session, mode?: AgentMode): Promise<void> {
    if (findModel(this.models(), session.chat.modelKey)?.subscription === 'Codex') return
    const context = this.proposalContext(session)
    const parent = session.chat.parentChatId ? store.chats.get(session.chat.parentChatId) : undefined
    const inherited = session.chat.requiresOwnProposal || !!(parent && this.hasPlanningContext(parent))
    const hasProposal = await this.proposals.hasProposal(context)
    if ((inherited || hasProposal) &&
        !((mode === 'ask' || mode === 'plan') && (context.scope?.runtimeId === 'galaxy-native' || context.scope?.runtimeId === 'claude-agent-sdk'))) {
      throw new Error('This chat has a versioned proposal. Revise it in Plan with Galaxy Native, Codex, or Claude, or Build an approved version.')
    }
  }

  private hasPlanningContext(chat: Chat): boolean {
    return !!(chat.proposalId || chat.requiresOwnProposal || existsSync(planDraftPath(chat.id)) ||
      store.doc(chat.id).items.some((item) => item.kind === 'user' && item.plan !== undefined))
  }

  private buildText(build: ApprovedBuild): string {
    const handoff = handoffBindings(build.content)
    if (handoff) {
      const runtimeId = build.binding.approvalScope.runtimeId
      const target = `${runtimeName(runtimeId)} (${runtimeId})`
      return `${target} is the current target Runtime.
Current target task: ${handoff.targetTask}
Expected result: ${handoff.expectedResult}
Approved permission: ${build.binding.approvalScope.permission}.
The source proposal is historical context. Only the current target task and expected result define this execution.

Frozen proposal v${build.binding.version} (SHA-256 ${build.binding.contentHash}):

${build.content}

Use only the target workspace and the permitted host tools. Do not use shell or external tools. If the assignment is unclear, stop and ask the user.`
    }
    return `Build approved proposal v${build.binding.version} (SHA-256 ${build.binding.contentHash}). Permission: ${build.binding.approvalScope.permission}. Use the permitted workspace tools and verify the result. Do not use shell or external tools.\n\n${build.content}`
  }

  create(input: NewChatInput): Chat {
    const now = Date.now()
    const parent = input.side && input.parentChatId ? store.chats.get(input.parentChatId) : undefined
    if (input.side && input.parentChatId && !parent) throw new Error('The parent chat no longer exists.')
    // Resolve inheritance here as well as in the renderer so every creation path
    // selects the parent's provider and engine, including Codex, Claude and ACP.
    if (parent) input = {
      ...input,
      projectId: parent.projectId,
      modelKey: parent.modelKey,
      effort: parent.effort,
      fast: parent.fast,
      ultrafast: parent.ultrafast,
      permissionMode: parent.permissionMode,
      acpConfig: parent.acpConfig ? { ...parent.acpConfig } : undefined
    }
    const chat: Chat = {
      id: newId('c_'),
      projectId: input.projectId,
      title: 'New chat',
      createdAt: now,
      updatedAt: now,
      status: 'idle',
      unread: false,
      modelKey: input.modelKey,
      initialSubscription: parent?.initialSubscription ?? input.modelKey.split(':', 1)[0],
      effort: input.effort,
      ultra: input.ultra,
      fast: input.fast,
      ultrafast: input.ultrafast === true,
      context: input.context ?? null,
      permissionMode: input.permissionMode,
      workspace: input.projectId ? input.workspace : 'local',
      worktree: null,
      usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 },
      queued: [],
      ...(parent && this.hasPlanningContext(parent) ? { requiresOwnProposal: true } : {}),
      ...(input.acpConfig ? { acpConfig: { ...input.acpConfig } } : {}),
      ...(input.side ? { side: true, workspace: 'local' as const, ...(parent ? { parentChatId: parent.id, worktree: parent.worktree } : {}) } : {})
    }
    store.saveChat(chat)
    if (parent) this.inheritContext(chat, parent)
    this.emitChat({ type: 'chat', chat: { ...chat } })
    return chat
  }

  /**
   * A copy of a chat: its timeline and, where the engine allows, its context, in a new chat with the same settings.
   * The copy starts without a worktree or any agent session of its own.
   */
  fork(chatId: string): Chat {
    const source = this.session(chatId)
    if (source.running) throw new Error('Wait for the chat to finish before forking it.')
    source.flushDeltas()
    const chat = this.create({
      projectId: source.chat.projectId,
      modelKey: source.chat.modelKey,
      effort: source.chat.effort,
      ultra: source.chat.ultra,
      fast: source.chat.fast,
      ultrafast: source.chat.ultrafast,
      context: source.chat.context,
      permissionMode: source.chat.permissionMode,
      workspace: 'local',
      acpConfig: source.chat.acpConfig
    })
    const session = this.session(chat.id)
    session.replaceItems(structuredClone(source.doc.items))
    const engine = source.doc.engine
    if (engine.history?.length) session.doc.engine.history = structuredClone(engine.history)
    if (engine.sessionAllow) session.doc.engine.sessionAllow = [...engine.sessionAllow]
    session.patchChat({ title: source.chat.title, usage: { ...source.chat.usage },
      ...(this.hasPlanningContext(source.chat) ? { requiresOwnProposal: true } : {}) })
    store.flushDocs()
    return session.chat
  }

  /**
   * Gives a side chat its main chat's context and nothing else: the timeline starts empty, and the
   * agent continues from a copy of its session where the engine allows.
   */
  private inheritContext(chat: Chat, parent: Chat): void {
    const source = this.session(parent.id)
    source.flushDeltas()
    const doc = store.doc(chat.id)
    const engine = source.doc.engine
    const sameModel = parent.modelKey === chat.modelKey
    // Engines whose session cannot be copied get the transcript on the first turn.
    if (sameModel && engine.history?.length) doc.engine.history = structuredClone(engine.history)
    if (sameModel && engine.claudeSessionId) Object.assign(doc.engine, { claudeSessionId: engine.claudeSessionId, forkClaude: true })
    doc.engine.parentSeen = doc.engine.history || doc.engine.claudeSessionId ? source.doc.items.length : 0
    if (engine.sessionAllow) doc.engine.sessionAllow = [...engine.sessionAllow]
    store.touchDoc(chat.id)
  }

  items(chatId: string): Item[] {
    const session = this.session(chatId)
    session.flushDeltas()
    return session.doc.items
  }

  /** The turns the last revert took out, kept for redo; the timeline shows them dimmed until something new is sent. */
  undoneItems(chatId: string): Item[] {
    return this.session(chatId).doc.engine.undone?.items ?? []
  }

  async update(chatId: string, patch: Partial<Chat>): Promise<Chat> {
    return this.withChatLock(chatId, async () => {
      const session = this.session(chatId)
      if (session.removed) throw new Error('Chat was removed.')
      const allowed: Partial<Chat> = {}
      if (patch.title !== undefined) allowed.title = patch.title.trim().slice(0, 120) || session.chat.title
      if (this.activeBuilds.has(chatId) && (patch.permissionMode !== undefined || patch.modelKey !== undefined || patch.acpConfig !== undefined || patch.projectId !== undefined)) throw new Error('Cancel the execution task before changing runtime settings.')
      if (patch.permissionMode !== undefined) allowed.permissionMode = patch.permissionMode
      if (patch.unread !== undefined) allowed.unread = patch.unread
      if (patch.pinned !== undefined) allowed.pinned = patch.pinned
      if (patch.archived !== undefined) allowed.archived = patch.archived
      if (patch.workspace !== undefined && patch.workspace !== session.chat.workspace) {
        throw new Error('Workspace cannot be changed for an existing chat.')
      }
      if (patch.worktree !== undefined) {
        throw new Error('Worktree cannot be changed for an existing chat.')
      }
      if (patch.projectId !== undefined && patch.projectId !== session.chat.projectId) {
        if (session.running) throw new Error('Wait for the chat to finish before moving it.')
        if (session.chat.worktree) throw new Error('A chat with a worktree cannot be moved to another project.')
        if (session.chat.proposalId) throw new Error('A chat with a versioned proposal cannot be moved to another project.')
        if (patch.projectId && !store.project(patch.projectId)) throw new Error('That project no longer exists.')
        allowed.projectId = patch.projectId
        allowed.workspace = patch.projectId ? session.chat.workspace : 'local'
      }
      let switchFrom: string | null = null
      if (patch.modelKey !== undefined) {
        const models = this.models()
        const fromModel = findModel(models, session.chat.modelKey)
        const toModel = findModel(models, patch.modelKey)
        const from = session.chat.modelKey.split(':', 1)[0]
        const to = patch.modelKey.split(':', 1)[0]
        const fromRuntime = this.runtimeId(fromModel)
        const toRuntime = this.runtimeId(toModel)
        const runtimeChanged = fromRuntime !== toRuntime
        if (from !== to || runtimeChanged) {
          if (session.running || session.chat.status === 'running' || session.chat.status === 'awaiting' || this.activeBuilds.has(chatId) || session.chat.queued.some((m) => !!m.taskId)) {
            throw new Error('Stop the chat before switching to another provider.')
          }
          switchFrom = from
        }
        if (runtimeChanged) {
          if (!toModel) throw new Error('The selected model is not available.')
          await this.proposals.revokeUnusedForRuntimeChange(
            () => this.proposalContext(session),
            async (approvalId) => (await this.governance.repository.list({ chatId })).some((task) => task.proposal.approvalId === approvalId)
          )
        }
        allowed.modelKey = patch.modelKey
      }
      if (switchFrom !== null) this.switchHarness(session, switchFrom)
      if (patch.effort !== undefined) allowed.effort = patch.effort
      if (patch.ultra !== undefined) allowed.ultra = patch.ultra
      if (patch.fast !== undefined) allowed.fast = patch.fast
      if (patch.ultrafast !== undefined) allowed.ultrafast = patch.ultrafast
      if (patch.context !== undefined) allowed.context = patch.context
      if (patch.acpConfig !== undefined) allowed.acpConfig = { ...(session.chat.acpConfig ?? {}), ...patch.acpConfig }
      if (patch.modelKey !== undefined && patch.modelKey !== session.chat.modelKey) {
        // Another agent's options mean nothing here.
        allowed.acpConfig = patch.acpConfig ?? {}
        allowed.acpOptions = []
        allowed.usage = { ...session.chat.usage, contextWindow: undefined }
      } else if (patch.acpConfig !== undefined) {
        const prev = session.chat.acpConfig ?? {}
        const modelOptionIds = new Set(
          (session.chat.acpOptions ?? []).filter((o) => o.category === 'model' || o.id === 'model').map((o) => o.id)
        )
        modelOptionIds.add('model')
        const changedModel = [...modelOptionIds].some(
          (id) => Object.prototype.hasOwnProperty.call(patch.acpConfig!, id) && patch.acpConfig![id] !== prev[id]
        )
        if (changedModel) allowed.usage = { ...session.chat.usage, contextWindow: undefined }
      }
      session.patchChat(allowed)
      return session.chat
    })
  }

  /**
   * Moves a chat onto another harness. The old one's session cannot be carried over, so it is dropped and the next turn
   * hands the new harness the whole conversation so far: messages, tool calls with their results, and file changes.
   */
  private switchHarness(session: Session, from: string): void {
    Object.assign(session.doc.engine, { history: undefined, claudeSessionId: undefined, codexThreadId: undefined, acpSessionId: undefined, acpAccount: undefined, forkClaude: undefined, replay: { from }, sessionAllow: undefined })
    disposeCodex(session.id)
    disposeAcp(session.id)
    store.flushDocs()
  }

  markRead(chatId: string): void {
    const chat = store.chats.get(chatId)
    if (chat?.unread) this.session(chatId).patchChat({ unread: false })
  }

  async remove(chatId: string): Promise<void> {
    const session = this.sessions.get(chatId)
    if (session) session.removed = true
    if (session?.running) await this.stop(chatId)
    // A deleted chat takes its subagents with it, including those of the run just stopped.
    session?.team?.abort()
    if (session) this.stopListening(session)
    disposeCodex(chatId)
    disposeAcp(chatId)
    const chat = store.chats.get(chatId)
    // A side chat borrows its main chat's worktree.
    if (chat?.worktree?.restricted && !chat.side) {
      await retainRestrictedWorktree(chat.worktree)
    } else if (chat?.worktree && !chat.side) {
      const project = store.project(chat.projectId)
      if (project) void removeWorktree(project.path, chat.worktree).catch(() => {})
    }
    this.sessions.delete(chatId)
    void removeCheckpoints(chatId).catch(() => {})
    store.removeChat(chatId)
    this.emitChat({ type: 'chat-removed', chatId })
  }

  async removeProjectChats(projectId: string): Promise<void> {
    for (const chat of [...store.chats.values()]) {
      if (chat.projectId === projectId) await this.remove(chat.id)
    }
  }

  /** The user's message to a running subagent: it reads it before its next step, and the timeline of that subagent shows it. */
  /** The Stop button on a subagent: it ends, and the others keep going. */
  stopAgent(chatId: string, agentId: string): boolean {
    return this.sessions.get(chatId)?.stopAgent(agentId) ?? false
  }

  /** A model, effort or speed picked on one subagent's message box: it applies to that subagent only, from its next step. */
  setAgentRun(chatId: string, agentId: string, patch: AgentRunPatch): boolean {
    const session = this.sessions.get(chatId)
    if (!session || this.activeBuilds.has(chatId)) return false
    const next: Partial<Pick<Turn, 'model' | 'effort' | 'fast' | 'ultrafast' | 'ultra' | 'permissionMode'>> = {}
    if (patch.modelKey) {
      const model = findModel(this.models(), patch.modelKey)
      if (!model?.enabled) return false
      next.model = model
      next.effort = normalizeEffort(model, patch.effort ?? null)
    } else if (patch.effort !== undefined) next.effort = patch.effort
    if (patch.fast !== undefined) next.fast = patch.fast
    if (patch.ultrafast !== undefined) next.ultrafast = patch.ultrafast
    if (patch.ultra !== undefined) next.ultra = patch.ultra
    if (patch.permissionMode) next.permissionMode = patch.permissionMode
    return session.configureAgent(agentId, next)
  }

  tellAgent(chatId: string, agentId: string, text: string): boolean {
    const session = this.sessions.get(chatId)
    const message = text.trim()
    if (!session || !message) return false
    return session.tellAgent(agentId, message)
  }

  approve(chatId: string, approvalId: string, decision: 'allow' | 'allow-session' | 'deny', note?: string): void {
    this.sessions.get(chatId)?.resolveApproval(approvalId, this.activeBuilds.has(chatId) && decision === 'allow-session' ? 'allow' : decision, note)
  }

  answer(chatId: string, itemId: string, answers: Record<string, string> | null): void {
    this.sessions.get(chatId)?.resolveAnswer(itemId, answers)
  }

  login(chatId: string, itemId: string, values: string[] | null): void {
    this.sessions.get(chatId)?.resolveLogin(itemId, values)
  }

  answerPrompt(chatId: string, itemId: string, answer: PagePromptAnswer | null): void {
    this.sessions.get(chatId)?.resolvePrompt(itemId, answer)
  }

  promptFrames(chatId: string, itemId: string): Promise<(string | null)[]> {
    return this.sessions.get(chatId)?.promptFrames(itemId) ?? Promise.resolve([])
  }

  promptInput(chatId: string, itemId: string, index: number, input: PagePromptInput): Promise<void> {
    return this.sessions.get(chatId)?.promptInput(itemId, index, input) ?? Promise.resolve()
  }

  /** The user is done with a tab the agent handed over: the agent resumes on a message the user does not see. */
  continueControl(chatId: string, itemId: string): void {
    const session = this.session(chatId)
    const item = session.item<ToolItem>(itemId)
    const control = item?.meta?.control
    if (session.controller || !item || !control || control.done) return
    session.update<ToolItem>(itemId, { meta: { ...item.meta, control: { ...control, done: true } } })
    const asked = [...session.doc.items].reverse().find((entry): entry is UserItem => entry.kind === 'user' && !entry.event && !entry.parentId)
    const where = control.browser === 'chrome' ? 'Google Chrome' : 'the built-in browser'
    void this.runTurn(session, `<user_control_returned>\nThe user used the tab you handed over in ${where} and pressed Continue. Take a snapshot to see its current state. If they filled something in or solved a CAPTCHA and the page still waits for a Confirm, Verify or Continue press, press it right away without asking. Then carry on with the task.\n</user_control_returned>`, [], undefined, { event: 'Continue', mode: asked?.mode })
  }

  async unqueue(chatId: string, messageId: string): Promise<void> {
    const session = this.session(chatId)
    const taskId = session.chat.queued.find((m) => m.id === messageId)?.taskId
    session.patchChat({ queued: session.chat.queued.filter((m) => m.id !== messageId) })
    if (taskId) await this.cancelQueued(taskId, 'Removed from queue.')
  }

  async stop(chatId: string): Promise<void> {
    const session = this.sessions.get(chatId)
    // Stopping a run stops the main agent only: subagents keep running and their events stay set.
    // With no run in flight, it cancels the events and the subagents.
    if (session && !session.controller) this.stopListening(session)
    if (!session) return
    // Stopping also drops anything waiting behind the current turn.
    const queued = session.chat.queued
    if (queued.length) session.patchChat({ queued: [] })
    const active = this.activeBuilds.get(chatId)
    if (active) {
      await this.cancelActive(chatId, 'Cancelled by user.')
      await Promise.all(queued.flatMap((entry) => entry.taskId ? [this.cancelQueued(entry.taskId, 'Cancelled by user.')] : []))
      return
    }
    const stoppingManagedRuntime = session.running && isHostEditRuntime(this.runtimeId(findModel(this.models(), session.chat.modelKey)))
    session.controller?.abort()
    session.cancelPending()
    await Promise.all(queued.flatMap((entry) => entry.taskId ? [this.cancelQueued(entry.taskId, 'Cancelled by user.')] : []))
    // Managed runtime turns publish their final state after cancellation has settled.
    computer.finishRun(chatId)
    if (!stoppingManagedRuntime) session.patchChat({ status: 'idle' })
  }

  async send(input: SendInput): Promise<void> {
    return this.withChatLock(input.chatId, async () => {
      const session = this.session(input.chatId)
      if (session.removed) throw new Error('Chat was removed.')
      const runtime = this.runtimeId(findModel(this.models(), session.chat.modelKey))
      if (runtime === 'codex-app-server' && (input.mode === 'multitask' || input.multitaskStart)) throw new Error(CODEX_NO_MULTITASK)
      if (isHostEditRuntime(runtime) && input.mode === 'plan') this.assertHostEditPlanWorkspace(session)
      let text = input.text.trim()
      let proposal: ProposalBuildRequest | undefined
      let taskId: string | undefined
      if (input.plan !== undefined || input.proposal !== undefined) {
        if (!input.plan || !input.proposal || input.mode || input.attachments.length || input.mentions || input.multitaskStart) {
          throw new Error('Build requires an exact approved proposal reference and no additional task instructions.')
        }
        assertPlanPath(session.id, input.plan)
        const build = await this.proposals.withApproved(() => this.proposalContext(session), input.proposal, async (entry) => {
          const handoff = handoffBindings(entry.content)
          if (handoff) {
            if ((await this.handoffTargetIdentity(session.id)).configuration !== handoff.configuration) throw new Error('交接目标配置已变化，请重新审阅。')
            if (handoff.memory.length) await projectMemory.assertHandoffGrant(await this.memoryRecipient(session.id), handoff.memory)
          }
          const runtime = entry.binding.approvalScope.runtimeId
          const snapshot = runtimeCapabilityRegistry.observe(runtime, {
            session, turn: { permissionMode: runtime === 'galaxy-native' ? session.chat.permissionMode : 'ask' },
            cwd: session.chat.worktree?.path ?? session.projectPath ?? '',
            tools: runtime === 'galaxy-native' ? [...ALL_TOOLS, ...mcpTools()] :
              isHostEditRuntime(runtime) ? [editTool] : restrictedBridgeTools(ALL_TOOLS)
          })
          const task = await this.governance.createTask(entry.binding, snapshot)
          taskId = task.taskId
          return entry
        })
        const { proposalId, version, contentHash, approvalId } = build.binding
        proposal = { proposalId, version, contentHash, approvalId }
        text = this.buildText(build)
      } else {
        await this.guardOrdinaryTurn(session, input.mode)
      }
      if (!text && input.attachments.length === 0) return
      // A new message starts from the reverted point; the undone turns can no longer be redone.
      if (session.chat.reverted || session.doc.engine.undone) {
        delete session.doc.engine.undone
        session.patchChat({ reverted: null })
      }
      if (session.running && taskId) await this.governance.transition(taskId, 'queued')
      if (session.removed) {
        if (taskId) await this.cancelQueued(taskId, 'Chat removed before launch.')
        throw new Error('Chat was removed before launch.')
      }
      if (session.running) {
        const followsRuntimeStop = isHostEditRuntime(runtime) && session.controller?.signal.aborted === true
        const queued: QueuedMessage = { id: newId('q_'), text, attachments: input.attachments, mentions: input.mentions, steer: input.steer === true || followsRuntimeStop, ...(input.mode ? { mode: input.mode } : {}), ...(input.plan ? { plan: input.plan } : {}), ...(proposal ? { proposal, taskId } : {}), ...(input.multitaskStart ? { multitaskStart: true } : {}) }
        session.patchChat({ queued: input.steer ? [queued, ...session.chat.queued] : [...session.chat.queued, queued] })
        if (input.steer) {
          if (this.activeBuilds.has(session.id)) await this.cancelActive(session.id, 'Superseded by user message.')
          else { session.controller?.abort(); session.cancelPending() }
        }
        return
      }
      // runTurn installs session.controller and activeBuilds synchronously before its first await.
      void this.runTurn(session, text, input.attachments, input.mentions, { mode: input.mode, plan: input.plan, proposal, taskId, multitaskStart: input.multitaskStart })
    })
  }

  private async recordWorkspaceEvidence(taskId: string, session: Session, mark?: { before: string; after?: string }): Promise<void> {
    const task = await this.governance.repository.get(taskId)
    if (!task.workspace || isTerminalTask(task)) return
    let paths: string[] | null = null
    try {
      await verifyTaskWorkspace(task.workspace, await session.cwd())
      if (mark?.after) paths = await changedFiles(session.id, mark.before, mark.after)
    } catch { /* The workspace or snapshot could not be observed. */ }
    if (!paths) {
      await this.governance.repository.append(taskId, [{ eventType: 'HostExecutionEvent', source: 'host',
        evidence: 'host-recorded', operation: 'workspace.diff', status: 'unavailable', result: null, filePath: null, metadata: {} }])
      return
    }
    const limit = 500
    await this.governance.repository.append(taskId, [
      { eventType: 'WorkspaceChangeEvent', source: 'workspace-checkpoint', evidence: 'observed',
        operation: 'workspace.diff', status: 'observed', result: null, filePath: null, metadata: { changedCount: paths.length, truncated: paths.length > limit, beforeSnapshotId: mark!.before, afterSnapshotId: mark!.after! } },
      ...paths.slice(0, limit).map((filePath) => ({
        eventType: 'WorkspaceChangeEvent' as const, source: 'workspace-checkpoint' as const, evidence: 'observed' as const,
        operation: 'workspace.diff', status: 'changed', result: null, filePath, metadata: {}
      }))
    ])
  }

  /** Snapshot of the chat's folder, or null when it cannot be taken. */
  private async checkpoint(session: Session, fresh = false): Promise<string | null> {
    try {
      return await snapshot(session.id, await session.cwd(), fresh)
    } catch {
      return null
    }
  }

  /**
   * Puts files and the timeline back to just before a user message. Every later turn's
   * edits go too. Fails without changing anything when a file it would restore was
   * changed by someone else since the chat's last turn. `messageOnly` leaves the files
   * alone and only takes the turns out of the timeline. Returns why the files could not be restored, without throwing,
   * so the renderer can offer a message-only revert; null when it reverted.
   */
  async revert(chatId: string, itemId: string, messageOnly = false): Promise<string | null> {
    const session = this.session(chatId)
    if (session.running) throw new Error('Stop the chat before reverting.')
    const items = session.doc.items
    const index = items.findIndex((item) => item.id === itemId && item.kind === 'user' && !item.parentId)
    if (index < 0) throw new Error('That message is no longer in this chat.')
    const message = items[index] as UserItem
    const checkpoints = session.doc.engine.checkpoints ?? {}
    const later = items.slice(index).filter((item): item is UserItem => item.kind === 'user' && !item.parentId)
    let target = ''
    let source = ''
    let files: string[] = []
    if (!messageOnly) {
      if (!checkpoints[message.id]?.before || later.some((item) => !checkpoints[item.id]?.after)) {
        return 'This message was sent before checkpoints were recorded, so its changes cannot be reverted.'
      }
      target = checkpoints[message.id]!.before
      source = checkpoints[later[later.length - 1].id].after!
      const now = await snapshot(chatId, await session.cwd())
      if (!now) return 'This folder has too many files to revert safely.'
      files = await changedFiles(chatId, target, source)
      const touched = new Set(await changedFiles(chatId, source, now))
      const conflicts = files.filter((path) => touched.has(path))
      if (conflicts.length) return conflictMessage('revert', conflicts)
    }
    const revertedItemIds = new Set(items.slice(index).map((item) => item.id))
    await terminals.stopReverted(chatId, revertedItemIds)
    stopRevertedBackgroundProcesses(chatId, revertedItemIds)
    this.dropRevertedAgents(session, revertedItemIds)
    if (files.length) await restoreFiles(chatId, await session.cwd(), target, files)

    const { undone: _undone, ...engine } = session.doc.engine
    session.doc.engine.undone = { items: items.slice(index), engine: structuredClone(engine), files, target, source }
    for (const item of later) delete checkpoints[item.id]
    session.replaceItems(items.slice(0, index))
    // The agent's own session still remembers the removed turns, so start it afresh.
    Object.assign(session.doc.engine, { history: undefined, claudeSessionId: undefined, codexThreadId: undefined, acpSessionId: undefined, parentSeen: undefined, replay: true })
    disposeCodex(chatId)
    disposeAcp(chatId)
    session.patchChat({ reverted: { text: message.text, attachments: message.attachments, ...(message.prompt ? { mentions: message.prompt } : {}) } })
    store.flushDocs()
    return null
  }

  /** A chat's worktree with its project, for the actions on its branch. */
  private worktreeOf(chatId: string): { session: Session; project: string; worktree: WorktreeInfo } {
    const session = this.session(chatId)
    const worktree = session.chat.worktree
    const project = store.project(session.chat.projectId)
    if (!worktree || !project) throw new Error('This chat has no worktree.')
    return { session, project: project.path, worktree }
  }

  async worktreeStatus(chatId: string): Promise<WorktreeStatus | null> {
    const chat = store.chats.get(chatId)
    return chat?.worktree ? worktreeStatus(this.worktreeOf(chatId).project, chat.worktree) : null
  }

  async mergeWorktree(chatId: string, strategy: WorktreeMergeStrategy): Promise<WorktreeMergeResult> {
    const { session, project, worktree } = this.worktreeOf(chatId)
    if (session.running) throw new Error('Wait for the chat to finish before merging.')
    const result = await mergeWorktree(project, worktree, strategy)
    if (result.merged) session.notice('info', `Merged ${worktree.branch} into ${worktree.baseBranch} (${result.hash})`)
    return result
  }

  async updateWorktree(chatId: string): Promise<WorktreeMergeResult> {
    const { session, worktree } = this.worktreeOf(chatId)
    if (session.running) throw new Error('Wait for the chat to finish before updating the branch.')
    const result = await updateWorktree(worktree)
    if (result.merged) session.notice('info', `Updated ${worktree.branch} from ${worktree.baseBranch}`)
    return result
  }

  /** /compact: folds the chat's history into a summary now. Claude Code compacts its own session. */
  async compact(chatId: string): Promise<void> {
    const session = this.session(chatId)
    if (session.running) throw new Error('Wait for the chat to finish before compacting.')
    const model = findModel(this.models(), session.chat.modelKey)
    const claude = model?.subscription === 'Claude'
    if (!model || (!claude && !usesGalaxyTools(model.subscription))) throw new Error('/compact works with Galaxy models and Claude only.')
    const controller = new AbortController()
    session.controller = controller
    session.patchChat({ status: 'running' })
    try {
      if (claude) {
        await compactClaude(session, model, controller.signal)
        return
      }
      // A chat that began on another engine, or before the history was kept, has a timeline but no stored history; summarize that.
      const engine = session.doc.engine
      if (!engine.history?.length) {
        const lines = transcriptLines(session.doc.items)
        if (lines) engine.history = [{ role: 'user', content: `<earlier_conversation>\n${lines}\n</earlier_conversation>` }]
      }
      if (!(await compactChat(session, model.id, controller.signal))) {
        session.notice('info', 'There is nothing to compact yet.')
        return
      }
      // The summary is now the whole context; estimate its size until the next reply reports it.
      const summary = JSON.stringify(session.doc.engine.history ?? [])
      session.patchChat({ usage: { ...session.chat.usage, contextTokens: Math.ceil(summary.length / 4) } })
    } catch (err) {
      if (!controller.signal.aborted) session.notice('error', `Could not compact: ${errorMessage(err)}`)
    } finally {
      session.controller = null
      session.patchChat({ status: 'idle' })
      store.flushDocs()
    }
  }

  /** Undoes the last revert while nothing new has been sent. */
  async redo(chatId: string): Promise<void> {
    const session = this.session(chatId)
    if (session.running) throw new Error('Stop the chat before redoing.')
    const undone = session.doc.engine.undone
    if (!undone) throw new Error('There is nothing to redo.')
    // A message-only revert left the files alone, so there is nothing to put back.
    if (undone.files.length) {
      const root = await session.cwd()
      const now = await snapshot(chatId, root)
      if (!now) throw new Error('This folder has too many files to redo safely.')
      const touched = new Set(await changedFiles(chatId, undone.target, now))
      const conflicts = undone.files.filter((path) => touched.has(path))
      if (conflicts.length) throw new Error(conflictMessage('redo', conflicts))
      await restoreFiles(chatId, root, undone.source, undone.files)
    }
    const checkpoints = session.doc.engine.checkpoints ?? {}
    session.doc.engine = { ...undone.engine, checkpoints: { ...(undone.engine.checkpoints ?? {}), ...checkpoints } }
    session.replaceItems([...session.doc.items, ...undone.items])
    disposeCodex(chatId)
    disposeAcp(chatId)
    session.patchChat({ reverted: null })
    store.flushDocs()
  }

  private assertHostEditPlanWorkspace(session: Session): void {
    if (!session.projectPath || session.chat.side || session.agentId !== 'main' || session.chat.worktree?.restricted) {
      throw new Error('Plan requires an independent project chat with its own workspace.')
    }
  }

  private async prepareWorktree(session: Session, hint: string, restricted = false, requireWorktree = false, silent = false): Promise<void> {
    const chat = session.chat
    if (restricted) {
      if (chat.side || session.agentId !== 'main') throw new Error('Restricted OpenCode requires its own main project chat.')
      session.patchChat({ workspace: 'worktree' })
      const project = store.project(chat.projectId)
      if (!project) throw new Error('Restricted OpenCode requires a Git project.')
      if (chat.worktree) {
        await verifyRestrictedWorktree(project, chat.id, chat.worktree)
        return
      }
      const worktree = await createRestrictedWorktree(project, chat.id)
      if (session.removed) {
        await retainRestrictedWorktree(worktree)
        throw new Error('The chat was removed while preparing its worktree.')
      }
      session.patchChat({ worktree })
      // Checkpoints from a previous local checkout must never restore files into this new checkout.
      session.doc.engine.checkpoints = {}
      session.doc.engine.acpSessionId = undefined
      session.doc.engine.acpAccount = undefined
      session.doc.engine.restrictedAcpBindingId = undefined
      store.touchDoc(session.id)
      if (!silent) session.notice('info', `Restricted OpenCode worktree: ${worktree.path}. Base ${worktree.restricted!.baseCommit}. Uncommitted project changes are not copied. OpenCode's own tools remain under its runtime policy.`)
      return
    }
    if (chat.workspace !== 'worktree' || chat.worktree) return
    const project = store.project(chat.projectId)
    if (!project) return
    try {
      const info = await gitInfo(project.path)
      if (!info.isRepo) throw new Error('This project is not a git repository.')
      const worktree = await createWorktree(project.path, hint, requireWorktree)
      session.patchChat({ worktree })
      session.notice('info', `Working in a new worktree on branch ${worktree.branch}`)
    } catch (err) {
      if (requireWorktree) throw err
      session.patchChat({ workspace: 'local' })
      session.notice('error', `Could not create a worktree, working in the project folder instead. ${errorMessage(err)}`)
    }
  }

  private async nameChat(session: Session, text: string, localOnly = false): Promise<void> {
    const fallback = oneLine(text, 48) || 'New chat'
    session.patchChat({ title: fallback })
    if (localOnly) return
    const title = await generateTitle(text)
    // Leave it alone if the user renamed the chat in the meantime.
    if (title && session.chat.title === fallback) session.patchChat({ title })
  }

  private async runEngine(session: Session, turn: Turn): Promise<void> {
    if (turn.proposalBinding && (turn.proposalSignal?.aborted ||
        this.runtimeId(turn.model) !== turn.proposalBinding.approvalScope.runtimeId)) {
      throw new Error('Proposal authorization ended or the runtime changed.')
    }
    const subscription = turn.model.subscription
    if (subscription === 'Default') return runNative(session, turn)
    const account = SUBSCRIPTION_ACCOUNT[subscription]
    if (!accountEnabled(store.settings, account)) {
      const where = ACP_ACCOUNTS.includes(account) ? 'Settings → ACP agents' : 'Settings → AI accounts'
      throw new Error(`${ACCOUNT_LABELS[account]} is turned off. Enable it in ${where}.`)
    }
    if (account === 'claude') {
      if ((turn.proposalBinding || turn.execution) &&
          (!turn.execution || turn.proposalBinding?.approvalScope.runtimeId !== 'claude-agent-sdk')) {
        throw new Error('Claude Build requires a live Claude task bound to an approved proposal.')
      }
      if (turn.execution || turn.mode === 'plan' || (turn.mode === 'ask' && session.agentId === 'main')) return runGovernedClaude(session, turn)
      return runClaude(session, turn)
    }
    if (account === 'codex') {
      if (turn.mode === 'multitask') throw new Error(CODEX_NO_MULTITASK)
      if ((turn.proposalBinding || turn.execution) &&
          (!turn.execution || turn.proposalBinding?.approvalScope.runtimeId !== 'codex-app-server')) {
        throw new Error('Codex Build requires a live Codex task bound to an approved proposal.')
      }
      return runCodex(session, turn)
    }
    return runAcp(account, session, turn)
  }

  /**
   * After a turn that set events: shows "Will resume after …" and listens. Each event resumes
   * the agent once when it fires, and the others stay set, also while the user sends new messages.
   */
  /** `mode` is the composer mode of the turn that set the events; the resumed turn keeps it. */
  private listen(session: Session, events: PendingEvent[], mode?: AgentMode): void {
    for (const event of events) {
      let done = false
      let stop = (): void => {}
      const entry = {
        label: event.label,
        itemId: event.itemId,
        cancel: () => {
          if (done) return
          done = true
          stop()
          session.listening.delete(entry)
          this.showListening(session)
        }
      }
      session.listening.add(entry)
      stop = event.start((detail) => {
        if (done) return
        entry.cancel()
        this.resume(session, `The event you set fired: ${event.label}.\n\n${detail}\n\nContinue the task.`, event.label, mode, event.itemId)
      })
      if (done) stop()
    }
    this.showListening(session)
  }

  private showListening(session: Session): void {
    // Only the most recently set event is shown.
    const resumeAfter = [...session.listening].at(-1)?.label ?? null
    if (session.chat.resumeAfter !== resumeAfter) session.patchChat({ resumeAfter })
  }

  /** Resumes the agent now, or after the turn in flight. */
  private resume(session: Session, text: string, label: string, mode?: AgentMode, itemId?: string): void {
    if (session.running) session.pendingResumes.push({ text, label, mode, itemId })
    else void this.runTurn(session, text, [], undefined, { event: label, mode })
  }

  /**
   * Subagents a stopped turn left running with no event set for them have nobody to report to. Their reports wait
   * for the user's next message instead of being lost.
   */
  private holdReports(session: Session, team: AgentTeam): void {
    for (const worker of team.status().filter((entry) => entry.state === 'running')) {
      void team.wait(worker.id).then((report) => {
        if (!session.background.has(team)) return
        session.pendingResumes.push({ text: `Subagent ${worker.id} (${worker.name}) finished. Its report:\n\n${report}`, label: `${worker.name} finishes`, itemId: worker.id })
        session.notice('info', `${worker.name} finished while the agent was stopped. Its report goes to the agent with your next message.`)
      })
    }
  }

  /** A revert discards what the removed turns set in motion: their events, whether waiting or already fired, and their subagents. */
  private dropRevertedAgents(session: Session, itemIds: Set<string>): void {
    for (const entry of [...session.listening]) if (entry.itemId && itemIds.has(entry.itemId)) entry.cancel()
    session.pendingResumes = session.pendingResumes.filter((entry) => !entry.itemId || !itemIds.has(entry.itemId))
    for (const team of [...session.background]) {
      if (!team.status().some((worker) => itemIds.has(worker.id))) continue
      session.background.delete(team)
      team.abort()
      team.close()
    }
  }

  /** Cancels every event, and aborts subagents still running from earlier turns. */
  private stopListening(session: Session): void {
    for (const entry of [...session.listening]) entry.cancel()
    for (const team of session.background) team.abort()
    session.background.clear()
    session.pendingResumes = []
  }

  private async runTurn(session: Session, text: string, attachments: SendInput['attachments'], mentions: PromptMentions = { skills: [], files: [], chats: [], browser: false, tools: [] }, extra: { mode?: AgentMode; plan?: string; proposal?: ProposalBuildRequest; taskId?: string; event?: string; multitaskStart?: boolean } = {}): Promise<void> {
    const chat = session.chat
    // Galaxy Code's own tools enforce every mode, also for Claude Code. ACP agents switch to their own Ask or Plan mode, and multitask with Galaxy's Agent tool.
    const subscription = findModel(this.models(), chat.modelKey)?.subscription
    const isCodex = subscription === 'Codex'
    const isClaude = subscription === 'Claude'
    const mode = extra.mode && (usesGalaxyTools(subscription) || isCodex || subscription === 'Claude' || acpAgentFor(subscription)) ? extra.mode : undefined
    const controller = new AbortController()
    session.controller = controller
    const startedAt = Date.now()
    const isFirst = !session.doc.items.some((item) => item.kind === 'user')

    session.lastUserText = text
    session.events = []
    // Events that fired while an earlier turn was stopped were never delivered. A message from the user brings them along.
    const missed = extra.event ? [] : session.pendingResumes.splice(0)
    // A turn an event resumed still runs in its mode, but its message shows no mode label.
    const userItem = session.add<UserItem>({ kind: 'user', text, ...(extra.event ? { event: extra.event } : {}), attachments, prompt: mentions, ...(mentions.chips?.length ? { mentions: mentions.chips } : {}), ...(mode && !extra.event ? { mode } : {}), ...(extra.plan ? { plan: extra.plan } : {}) })
    const externalMemory = (isCodex || isClaude) && !!chat.projectId && !chat.side && session.agentId === 'main' && !extra.event
    const ephemeralMemory = externalMemory && projectMemory.hasGrant(session.id, userItem.id)
    // Restarts and one-turn memory sessions rebuild context from the visible conversation.
    const freshThread = ephemeralMemory || (isCodex && !session.doc.engine.codexThreadId) || (isClaude && (mode === 'ask' || mode === 'plan'))
    const pending = session.doc.engine.replay ?? freshThread
    const replay = !pending ? '' : pending === true ? replayTranscript(session.doc.items.slice(0, -1)) : handoffTranscript(session.doc.items.slice(0, -1), pending.from)
    const parent = this.parentContext(session)
    // The main chat's attachments go along as real attachments, so images can be seen too.
    const shared = parent.attachments.filter((file) => !attachments.some((own) => own.path === file.path))
    session.patchChat({ status: 'running', updatedAt: startedAt, unread: false, error: undefined })
    if (isFirst) void this.nameChat(session, text || attachments[0]?.name || '', isCodex || isClaude)

    let failed = false
    let failureReason: string | null = null
    let enteredEngine = false
    let delegatedEffects = false
    let runtimeExitUnconfirmed = false
    const protectedBuild = extra.plan !== undefined || extra.proposal !== undefined
    const authorization = new AbortController()
    if (protectedBuild && extra.taskId) {
      this.activeBuilds.set(session.id, { taskId: extra.taskId, controller, authorization })
      controller.signal.addEventListener('abort', () => authorization.abort(), { once: true })
    }
    try {
      if (isCodex && (extra.mode === 'multitask' || extra.multitaskStart)) throw new Error(CODEX_NO_MULTITASK)
      if ((isCodex || isClaude) && mode === 'plan') this.assertHostEditPlanWorkspace(session)
      let initialBuild: ApprovedBuild | undefined
      if (protectedBuild) {
        if (!extra.plan || !extra.proposal || !extra.taskId || mode || attachments.length || extra.event || extra.multitaskStart) throw new Error('Build requires a valid proposal reference.')
        assertPlanPath(session.id, extra.plan)
        await this.governance.transition(extra.taskId, 'validating')
        if ([...session.background].some((team) => team.hasRunning())) throw new Error('Stop existing background agents before building this proposal.')
        initialBuild = await this.proposals.withApproved(() => this.proposalContext(session), extra.proposal, (entry) => entry)
        text = this.buildText(initialBuild)
        session.lastUserText = text
        session.update<UserItem>(userItem.id, { text })
      } else {
        await this.guardOrdinaryTurn(session, mode)
      }
      const model = findModel(this.models(), chat.modelKey)
      if (!model) throw new Error('The model for this chat is no longer available. Pick another model.')
      const restricted = model.subscription !== 'Default' && SUBSCRIPTION_ACCOUNT[model.subscription] === 'opencode'
      if (restricted && mode) throw new Error('Restricted OpenCode currently supports worktree execution. Use Galaxy Native for Ask, Plan or Multitask.')
      if (mode === 'plan') {
        const document = await this.proposals.beginRevision(() => this.proposalContext(session))
        if (document && !chat.proposalId) session.patchChat({ proposalId: document.proposal.proposalId })
      }
      try {
        if ((!isCodex && !(isClaude && (mode === 'ask' || protectedBuild))) || mode === 'plan') {
          await this.prepareWorktree(session, text || 'chat', restricted, (isCodex || isClaude) && mode === 'plan')
        }
      } catch (err) {
        if (restricted) observeRuntimeCapabilities('opencode-acp', {
          session, turn: { permissionMode: 'ask', mode }, cwd: '', tools: []
        })
        throw err
      }
      if (controller.signal.aborted || authorization.signal.aborted) return
      if (initialBuild?.binding.approvalScope.workspace === 'worktree' && !session.chat.worktree) throw new Error('Approved worktree creation failed.')
      const before = !protectedBuild && (isCodex || (isClaude && !!mode && mode !== 'multitask')) ? null : await this.checkpoint(session, protectedBuild)
      if (before) {
        session.doc.engine.checkpoints = { ...session.doc.engine.checkpoints, [userItem.id]: { before } }
        session.update<UserItem>(userItem.id, { revertible: true })
      }

      // Auto routing and Multitask run without Ultra, even if the chat has it saved.
      // The native engine reads what runs on every step; the others get it once, with the message.
      const native = model.subscription === 'Default'
      const ultra = chat.ultra && !model.auto && !isAcpAutoSelected(chat.acpOptions ?? [], chat.acpConfig ?? {}) && store.settings.ultraMode !== false && mode !== 'multitask'
      delete session.doc.engine.replay
      const turn: Turn = {
        text: protectedBuild ? text : [parent.text, replay, extra.multitaskStart ? MULTITASK_STARTED : '', native ? '' : runningNowBlock(session), missed.length ? `<events_while_stopped>\nThese events fired while you were stopped:\n\n${missed.map((entry) => entry.text).join('\n\n')}\n</events_while_stopped>` : '', text].filter(Boolean).join('\n\n'),
        attachments: protectedBuild ? [] : [...shared, ...attachments],
        mentions,
        model,
        effort: normalizeEffort(model, chat.effort),
        ultra,
        fast: chat.fast && model.fastMode,
        ultrafast: chat.fast && chat.ultrafast === true && model.ultrafastMode,
        permissionMode: chat.permissionMode,
        mode,
        signal: controller.signal,
        ephemeralMemory
      }
      const handoff = initialBuild ? handoffBindings(initialBuild.content) : null
      const requiredMemory = handoff?.memory.length ? handoff.memory : undefined
      if (chat.projectId && (native || restricted || ephemeralMemory || requiredMemory) && session.agentId === 'main') {
        turn.dispatchMemory = async (send) => {
          if (controller.signal.aborted || authorization.signal.aborted) throw new Error('Turn stopped.')
          if (!requiredMemory && !projectMemory.hasGrant(session.id, userItem.id)) return send('')
          const target = await this.memoryRecipient(session.id)
          return projectMemory.dispatch(target, userItem.id, turn.execution?.taskId ?? null, turn.execution?.generation ?? null, (text) => {
            if (controller.signal.aborted || authorization.signal.aborted) throw new Error('Turn stopped.')
            turn.execution?.assertActive()
            return send(text)
          }, async () => {
            try {
              return !controller.signal.aborted && !authorization.signal.aborted &&
                (!requiredMemory || (await this.handoffTargetIdentity(session.id)).configuration === handoff!.configuration) &&
                JSON.stringify(await this.memoryRecipient(session.id)) === JSON.stringify(target)
            } catch { return false }
          }, requiredMemory)
        }
      }
      const startEngine = (): Promise<void> => {
        if (controller.signal.aborted || authorization.signal.aborted || session.removed) throw new Error('Execution stopped before launch.')
        session.team = new AgentTeam(session, turn, (worker, workerTurn) => this.runEngine(worker, workerTurn))
        return this.runEngine(session, turn)
      }
      if (initialBuild && extra.proposal) {
        const workspace = await captureWorkspace(session)
        const actualContext = this.proposalContext(session)
        const started = await this.proposals.withApproved(() => this.admissionContext(session, initialBuild.binding), extra.proposal, async (build) => {
          if (controller.signal.aborted || authorization.signal.aborted || session.removed) throw new Error('Execution stopped before launch.')
          const binding = Object.freeze({ ...build.binding, executionWorktreeId: actualContext.scope?.worktreeId ?? null })
          const task = await this.governance.prepare(extra.taskId!, workspace, binding)
          if (authorization.signal.aborted) throw new Error('Execution stopped before launch.')
          turn.proposalBinding = binding
          turn.proposalSignal = authorization.signal
          turn.execution = this.governance.open(task, authorization.signal, async () => {
            if (session.removed || (this.proposalContext(session).scope?.worktreeId ?? null) !== binding.executionWorktreeId) {
              throw new Error('Execution workspace binding changed.')
            }
            await verifyTaskWorkspace(workspace, await session.cwd())
            await this.proposals.withApproved(this.admissionContext(session, binding), binding, () => {
              const current = this.admissionContext(session, binding).scope
              if (!current || !sameScope(binding.approvalScope, current)) throw new Error('Execution configuration changed.')
            })
          }, () => {
            void this.cancelActive(session.id, 'Task authorization no longer validates.')
              .catch(() => session.notice('error', 'Task cancellation could not be saved.'))
          })
          turn.noteDelegatedEffect = () => { delegatedEffects = true }
          turn.executionSessionId = userItem.id
          turn.noteRuntimeExit = (closed) => { runtimeExitUnconfirmed = !closed }
          turn.text = this.buildText(build)
          session.update<UserItem>(userItem.id, { text: turn.text, proposal: binding, taskId: task.taskId })
          enteredEngine = true
          return { promise: startEngine() }
        })
        await started.promise
      } else {
        await this.guardOrdinaryTurn(session, mode)
        await startEngine()
      }
      // Subagents an event waits for may outlive the turn, and so do they when the turn is stopped.
      if (session.team && !session.events.some((event) => event.keepsTeam)) await Promise.race([session.team.wait(), new Promise((resolve) => controller.signal.addEventListener('abort', resolve, { once: true }))])
    } catch (err) {
      if (!controller.signal.aborted && !authorization.signal.aborted && (!isAbortError(err) || protectedBuild)) {
        failed = true
        failureReason = enteredEngine ? 'The runtime failed during execution.' : 'Build admission or workspace preparation failed.'
        const message = err instanceof MissingKeyError ? err.message : errorMessage(err)
        session.patchChat({ error: message })
      }
    } finally {
      // Events stay set when the turn is stopped, since the subagents they wait for keep running.
      const events = failed || protectedBuild ? [] : session.events
      session.events = []
      const team = session.team
      if (protectedBuild) {
        this.activeBuilds.get(session.id)?.authorization.abort()
        if (team?.hasRunning()) {
          team.abort()
          let timer: ReturnType<typeof setTimeout> | undefined
          try {
            await Promise.race([team.wait(), new Promise<void>((resolve) => { timer = setTimeout(resolve, 2000) })])
          } finally { clearTimeout(timer) }
        }
        // Keep the cancellation handle until the durable terminal transition.
      }
      const background = !!team && team.hasRunning() && (protectedBuild || controller.signal.aborted || events.some((event) => event.keepsTeam))
      if (!background) await team?.wait()
      browser.finishRun(session.id)
      computer.finishRun(session.id)
      // Subagents left running keep Chrome's cursor and glow until they finish.
      if (!background) chromeBrowser.finishRun(session.id)
      if (background) {
        session.background.add(team!)
        if (!protectedBuild && controller.signal.aborted && events.length === 0) this.holdReports(session, team!)
        void team!.wait().then(() => { session.background.delete(team!); team!.close(); if (!session.controller && session.background.size === 0) chromeBrowser.finishRun(session.id) })
      }
      else team?.close()
      session.team = null
      const interrupted = controller.signal.aborted || (protectedBuild && authorization.signal.aborted && !!this.activeBuilds.get(session.id)?.cancel)
      session.cancelPending()
      // Subagents still running keep their items live, including those an earlier turn left in the background.
      const running = new Set([...session.background].flatMap((entry) => [...entry.runningIds()]))
      session.settle(interrupted, (item) => running.has(item.id) || !!item.parentId && running.has(item.parentId))
      const mark = session.doc.engine.checkpoints?.[userItem.id]
      if (mark) {
        const after = await this.checkpoint(session, protectedBuild)
        if (after) mark.after = after
        else delete session.doc.engine.checkpoints![userItem.id]
      }
      if (protectedBuild && extra.taskId) {
        try {
          if (enteredEngine) await this.recordWorkspaceEvidence(extra.taskId, session, mark)
        } catch {
          failed = true
          failureReason = 'Workspace evidence could not be persisted.'
        }
        try {
          const active = this.activeBuilds.get(session.id)
          await active?.cancel
          const cancelled = controller.signal.aborted || !!active?.cancel
          const uncertain = runtimeExitUnconfirmed || background || !!(cancelled && enteredEngine && (subscription !== 'Default' && !isCodex && !isClaude || background || delegatedEffects))
          await this.governance.finish(extra.taskId, failed, cancelled, uncertain,
            uncertain ? 'Runtime or delegated work termination could not be confirmed.' : failureReason)
        } catch (err) {
          failed = true
          session.patchChat({ error: errorMessage(err) })
        } finally {
          clearTimeout(this.activeBuilds.get(session.id)?.cancelDeadline)
          this.activeBuilds.delete(session.id)
        }
      }
      // A plan written or revised this turn ends the turn as a Created Plan or Updated Plan card under its name. It does not open by itself.
      if ((mode === 'plan' || (mode === 'ask' && !isCodex && !isClaude)) && !failed && !interrupted) {
        const file = join(homedir(), '.galaxy', session.id, 'artifacts', PLAN_ARTIFACT)
        const info = await stat(file).catch(() => null)
        if (info?.isFile() && info.mtimeMs >= startedAt) {
          try {
            const version = await this.proposals.capturePlan(() => this.proposalContext(session), {
              createdByRuntime: this.proposalContext(session).scope?.runtimeId ?? 'legacy', taskContext: { sourceUserItemId: userItem.id, userGoal: userItem.text }
            })
            if (!session.chat.proposalId) session.patchChat({ proposalId: version.proposalId })
            const name = parseFrontMatter(version.content).meta.name?.trim() || 'Plan'
            const title = info.birthtimeMs >= startedAt ? 'Created Plan' : 'Updated Plan'
            session.add<ToolItem>({ id: newId(), kind: 'tool', tool: 'present', name: 'Present', title, input: { files: [file] }, status: 'done', endedAt: Date.now(), meta: { files: [{ path: file, name, mime: mimeOf(file), size: info.size }] } })
          } catch (err) {
            failed = true
            session.patchChat({ error: errorMessage(err) })
          }
        }
      }
      session.add({ kind: 'turn', durationMs: Date.now() - startedAt, interrupted })
      session.controller = null
      session.patchChat({ status: failed ? 'error' : 'idle', updatedAt: Date.now(), unread: true })
      store.flushDocs()

      if (events.length) this.listen(session, events, mode)
      if (interrupted && session.pendingResumes.length && !session.chat.queued.length) session.notice('info', 'A subagent finished while the agent was stopped. Its report goes to the agent with your next message.')
      const next = session.chat.queued[0]
      const resume = interrupted ? undefined : session.pendingResumes.shift()
      if (next && (next.steer || (!interrupted && !failed))) {
        session.patchChat({ queued: session.chat.queued.slice(1) })
        if (resume) session.pendingResumes.unshift(resume)
        void this.runTurn(session, next.text, next.attachments, next.mentions, { mode: next.mode, plan: next.plan, proposal: next.proposal, taskId: next.taskId, multitaskStart: next.multitaskStart })
      } else if (next && (interrupted || failed)) {
        const dropped = session.chat.queued.filter((entry) => entry.taskId)
        session.patchChat({ queued: session.chat.queued.filter((entry) => !entry.taskId) })
        await Promise.all(dropped.map((entry) => this.cancelQueued(entry.taskId!, 'Previous turn ended before queued task started.')
          .catch((err) => session.notice('error', errorMessage(err)))))
      } else if (resume) {
        void this.runTurn(session, resume.text, [], undefined, { event: resume.label, mode: resume.mode })
      }
    }
  }

  /**
   * For a side chat, the parent chat's conversation the agent has not seen yet: all of it on the
   * first turn, then only what was said there since. Marks it seen.
   */
  private parentContext(session: Session): { text: string; attachments: Attachment[] } {
    const parentId = session.chat.parentChatId
    if (!parentId || !store.chats.has(parentId)) return { text: '', attachments: [] }
    const items = this.items(parentId)
    const seen = session.doc.engine.parentSeen ?? 0
    const start = seen <= items.length ? seen : 0
    session.doc.engine.parentSeen = items.length
    const fresh = items.slice(start)
    const attachments = fresh.flatMap((item) => (item.kind === 'user' ? item.attachments : []))
    const lines = parentTranscript(fresh)
    if (!lines) return { text: '', attachments }
    const title = store.chats.get(parentId)?.title ?? 'the main chat'
    const text = start === 0
      ? `<main_chat title="${title.replace(/"/g, "'")}">\nThis is a side chat opened from the user's main chat. You share its context: below is that conversation so far, with its tool calls, file changes and attachments, for reference. Answer and work in this side chat; the main chat's agent may still be working in the same folder, so re-read files before editing them.\n\n${lines}\n</main_chat>`
      : `<main_chat_update>\nNew in the main chat since your last message:\n\n${lines}\n</main_chat_update>`
    return { text, attachments }
  }

  stopAll(): void {
    for (const active of this.activeBuilds.values()) active.authorization.abort()
    for (const session of this.sessions.values()) {
      session.controller?.abort()
      session.cancelPending()
    }
  }
}

function conflictMessage(action: 'revert' | 'redo', paths: string[]): string {
  const list = paths.slice(0, 8).join('\n')
  const more = paths.length > 8 ? `\n…and ${paths.length - 8} more` : ''
  return `Cannot ${action}: these files were changed outside this chat since then.\n\n${list}${more}\n\nUndo or commit those changes first${action === 'revert' ? ', or revert the message only' : ''}.`
}

/** The visible conversation, for an agent starting over after a revert. */
function transcriptLines(items: Item[]): string {
  return items
    .flatMap((item) => (item.kind === 'user' || item.kind === 'assistant') && !item.parentId && item.text.trim() ? [`${item.kind === 'user' ? 'User' : 'Assistant'}: ${item.text.trim()}`] : [])
    .join('\n\n')
    .slice(-24000)
}

/** The main chat as a side chat sees it: messages, tool calls with their results, file changes and attachments. */
function parentTranscript(items: Item[]): string {
  const blocks: string[] = []
  for (const item of items) {
    const by = item.parentId ? ' (subagent)' : ''
    if (item.kind === 'user' && !item.parentId) {
      const files = item.attachments.map((file) => `- ${file.name} (${file.mime}) at ${file.path}`).join('\n')
      blocks.push(`User: ${item.text.trim()}${files ? `\nAttached files:\n${files}` : ''}`)
    } else if (item.kind === 'assistant' && item.text.trim()) {
      blocks.push(`Assistant${by}: ${item.text.trim()}`)
    } else if (item.kind === 'tool') {
      const lines = [`Tool${by} ${item.name} [${item.status}]: ${item.title}${item.detail ? ` — ${oneLine(item.detail, 300)}` : ''}`]
      if (item.input && typeof item.input === 'object' && Object.keys(item.input).length) lines.push(`Input: ${truncateMiddle(JSON.stringify(item.input), 1500)}`)
      if (item.error) lines.push(`Error: ${item.error}`)
      else if (item.output?.trim()) lines.push(`Result: ${truncateMiddle(item.output.trim(), 2000)}`)
      for (const diff of item.meta?.diffs ?? []) {
        const change = diff.created ? 'created' : diff.deleted ? 'deleted' : 'changed'
        lines.push(`File ${change}: ${diff.path} (+${diff.added} -${diff.removed})${diff.patch ? `\n${truncateMiddle(diff.patch, 4000)}` : ''}`)
      }
      blocks.push(lines.join('\n'))
    }
  }
  const text = blocks.join('\n\n')
  return text.length > 80_000 ? `[Earlier part of the main chat omitted]\n\n${text.slice(-80_000)}` : text
}

function replayTranscript(items: Item[]): string {
  const lines = transcriptLines(items)
  return lines ? `<earlier_conversation>\nThis is the visible conversation up to this point:\n\n${lines}\n</earlier_conversation>` : ''
}

/** What a harness the chat moved to is told about the conversation it did not see. */
function handoffTranscript(items: Item[], from: string): string {
  const text = parentTranscript(items.filter((item) => !item.parentId || item.kind === 'tool'))
  if (!text) return ''
  const label = from === 'Default' ? 'Galaxy' : (ACCOUNT_LABELS[SUBSCRIPTION_ACCOUNT[from as Exclude<Subscription, 'Default'>]] ?? from)
  return `<earlier_conversation>\nThe user moved this chat to you from ${label}. Everything below happened before you joined. Re-read the relevant files in your target workspace before continuing. Uncommitted changes may not have been copied or synchronized. Continue from the verified current state.\n\n${text}\n</earlier_conversation>`
}

export const manager = new ChatManager()
