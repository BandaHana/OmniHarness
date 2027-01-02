import { basename } from 'node:path'
import { formatAuthorizedMemory } from '@shared/projectMemory'
import type { FileDiff, TaskEntry, ToolItem, ToolKind, ToolMeta } from '@shared/types'
import { inlineMentionsBlock } from '../agent/prompt'
import { TurnWriter, type Session, type Turn } from '../agent/session'
import { saveExternalPlanDraft } from '../omniharness/collaboration/planDraft'
import { runtimeCapabilityRegistry } from '../omniharness/runtime/capabilityRegistry'
import { store } from '../store'
import { runTool } from '../tools'
import { editTool } from '../tools/fs'
import { diffFromUnified } from '../tools/diff'
import { displayPath, errorMessage, isImagePath, oneLine, truncateEnd, which } from '../util'
import { RpcProcess } from './jsonrpc'
import { governedNativeTools } from '../omniharness/runtime/taskTools'
import { prepareCodexSandbox } from '../omniharness/runtime/codexSandbox'

type Json = Record<string, unknown>

interface Connection {
  rpc: RpcProcess
  cwd: string
  threadId: string | null
  idleTimer: NodeJS.Timeout | null
}

const connections = new Map<string, Connection>()
const IDLE_MS = 15 * 60 * 1000

const READ_ONLY_ARGS = [
  '--listen', 'stdio://',
  '--forced-login-method', 'chatgpt',
  '--disable', 'hooks',
  '--disable', 'plugins',
  '--disable', 'apps',
  '--disable', 'multi_agent_v2',
  '-c', 'mcp_servers={}',
  '-c', 'allow_login_shell=false',
  '-c', 'web_search="disabled"'
]
const READ_ONLY_SANDBOX = { type: 'readOnly', networkAccess: false } as const
const INTERRUPT_TIMEOUT_MS = 5000
const SAVE_PLAN = {
  type: 'function', name: 'omniharness_save_plan', deferLoading: false,
  description: 'Submit the complete Markdown proposal to OmniHarness for review and approval.',
  inputSchema: { type: 'object', properties: { markdown: { type: 'string' } }, required: ['markdown'], additionalProperties: false }
}
const READ = {
  type: 'function', name: 'omniharness_read', deferLoading: false,
  description: 'Read a workspace file through the host.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false }
}
const LIST = {
  type: 'function', name: 'omniharness_list', deferLoading: false,
  description: 'List a workspace directory through the host.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false }
}
const EDIT = {
  type: 'function', name: 'omniharness_edit', deferLoading: false,
  description: 'Submit a V4A (apply_patch) patch for manual review. Use workspace-relative paths and bare @@ or context anchors.',
  inputSchema: editTool.parameters
}

function toolResponse(text: string, success: boolean) {
  return { success, contentItems: [{ type: 'inputText', text }] }
}

export async function codexBinary(): Promise<string | null> {
  const configured = store.settings.accounts.codex.binaryPath.trim()
  return which(configured || 'codex')
}

export async function startCodexProcess(extraArgs: string[] = [], cwd?: string, signal?: AbortSignal, governed = false): Promise<RpcProcess> {
  signal?.throwIfAborted()
  const binary = await codexBinary()
  signal?.throwIfAborted()
  if (!binary) throw new Error('Codex CLI was not found. Install it or set its path in Settings → Accounts.')
  if (governed && !cwd) throw new Error('Governed Codex requires a workspace.')
  const sandbox = governed ? await prepareCodexSandbox(binary, cwd!, ['app-server', ...extraArgs]) : null
  const rpc = new RpcProcess(sandbox ? { command: sandbox.command, args: sandbox.args, env: sandbox.env, cwd } :
    { command: binary, args: ['app-server', ...extraArgs], cwd })
  if (sandbox) rpc.onExit(() => { void sandbox.cleanup().catch(() => {}) })
  const stop = (): void => rpc.kill()
  signal?.addEventListener('abort', stop, { once: true })
  try {
    await rpc.request(
      'initialize',
      {
        clientInfo: { name: 'omniharness', title: 'OmniHarness', version: '2.0.0' },
        capabilities: { experimentalApi: true, requestAttestation: false }
      },
      30000
    )
    signal?.throwIfAborted()
    rpc.notify('initialized')
    return rpc
  } catch (error) {
    rpc.kill()
    throw error
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}

// CLI overrides merge tables. Disable only known server keys for this process,
// then inspect the effective project configuration again before starting a thread.
async function activeServers(rpc: RpcProcess, cwd: string): Promise<string[]> {
  const { config } = await rpc.request<{ config: Json }>('config/read', { cwd }, 10000)
  const servers = config?.mcp_servers
  const blocked = new Error('Codex has MCP servers configured. 无法确认所有 MCP 服务均已禁用，已停止只读会话。')
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) throw blocked
  const active: string[] = []
  for (const [name, value] of Object.entries(servers)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw blocked
    if (value.enabled === false) continue
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(name) ||
        (typeof value.command !== 'string' && typeof value.url !== 'string')) throw blocked
    active.push(name)
  }
  return active
}

async function readOnlyProcess(cwd: string, signal: AbortSignal, governed = false): Promise<RpcProcess> {
  const launchArgs = governed ? [...READ_ONLY_ARGS, '--disable', 'shell_tool',
    '--disable', 'unified_exec', '--disable', 'shell_snapshot'] : READ_ONLY_ARGS
  let rpc = await startCodexProcess(launchArgs, cwd, signal, governed)
  const stop = (): void => rpc.kill()
  signal.addEventListener('abort', stop, { once: true })
  try {
    signal.throwIfAborted()
    const names = await activeServers(rpc, cwd)
    if (names.length) {
      rpc.kill()
      if (!await rpc.waitForClose(2500)) throw new Error('无法确认 Codex 配置检查进程已退出。')
      const overrides = names.flatMap((name) => ['-c', 'mcp_servers.' + name + '.enabled=false'])
      rpc = await startCodexProcess([...launchArgs, ...overrides], cwd, signal, governed)
      if ((await activeServers(rpc, cwd)).length) throw new Error('Codex MCP 服务仍在启用，已停止只读会话。')
    }
    signal.throwIfAborted()
    return rpc
  } catch (error) {
    rpc.kill()
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
  }
}

async function connect(chatId: string, cwd: string, signal: AbortSignal, governed = false): Promise<Connection> {
  const existing = connections.get(chatId)
  if (existing?.rpc.alive && existing.cwd === cwd) return existing
  if (existing) disposeCodex(chatId)

  const rpc = await readOnlyProcess(cwd, signal, governed)
  const connection: Connection = { rpc, cwd, threadId: null, idleTimer: null }
  connections.set(chatId, connection)
  rpc.onExit(() => {
    if (connections.get(chatId) === connection) {
      if (connection.idleTimer) clearTimeout(connection.idleTimer)
      connections.delete(chatId)
    }
  })
  return connection
}

export function disposeCodex(chatId: string): void {
  const connection = connections.get(chatId)
  if (!connection) return
  connections.delete(chatId)
  if (connection.idleTimer) clearTimeout(connection.idleTimer)
  connection.rpc.kill()
}

export function disposeAllCodex(): void {
  for (const id of [...connections.keys()]) disposeCodex(id)
}

/** Codex wraps commands as `/bin/zsh -lc '<command>'`; show what the user would have typed. */
function unwrapShell(command: string): string {
  const match = command.match(/^(?:\S*\/)?(?:zsh|bash|sh)\s+-l?c\s+([\s\S]+)$/)
  if (!match) return command
  const inner = match[1].trim()
  if (inner.length >= 2 && inner[0] === inner[inner.length - 1] && (inner[0] === "'" || inner[0] === '"')) {
    return inner[0] === "'" ? inner.slice(1, -1).replace(/'\\''/g, "'") : inner.slice(1, -1).replace(/\\(["\\$`])/g, '$1')
  }
  return inner
}

interface Presented {
  kind: ToolKind
  title: string
  detail?: string
  meta?: ToolMeta
}

function presentCommand(item: Json, cwd: string): Presented {
  const command = unwrapShell(String(item.command ?? ''))
  const actions = Array.isArray(item.commandActions) ? (item.commandActions as Json[]) : []
  const meta: ToolMeta = { command, cwd: String(item.cwd ?? cwd) }
  // Codex explores through the shell; show recognizable reads and searches as such.
  if (actions.length > 0 && actions.every((a) => a.type === 'read' || a.type === 'listFiles' || a.type === 'search')) {
    const first = actions[0]
    if (first.type === 'read') {
      const names = actions.map((a) => String(a.name ?? basename(String(a.path ?? ''))))
      return { kind: 'read', title: `Read ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''}`, detail: command, meta }
    }
    if (first.type === 'search') {
      const where = first.path ? ` in ${displayPath(cwd, String(first.path))}` : ''
      return { kind: 'grep', title: `Grep ${JSON.stringify(String(first.query ?? ''))}${where}`, detail: command, meta: { ...meta, query: String(first.query ?? '') } }
    }
    return { kind: 'list', title: `List ${first.path ? displayPath(cwd, String(first.path)) : '.'}`, detail: command, meta }
  }
  return { kind: 'bash', title: oneLine(command, 80), detail: command, meta }
}

function fileDiffs(item: Json): FileDiff[] {
  const changes = Array.isArray(item.changes) ? (item.changes as Json[]) : []
  return changes.map((change) => {
    const kind = (change.kind as Json | undefined)?.type
    return diffFromUnified(String(change.path ?? ''), String(change.diff ?? ''), { created: kind === 'add', deleted: kind === 'delete' })
  })
}

function presentItem(item: Json, cwd: string): Presented | null {
  switch (item.type) {
    case 'commandExecution':
      return presentCommand(item, cwd)
    case 'fileChange': {
      const diffs = fileDiffs(item)
      const first = diffs[0]
      const allNew = diffs.length > 0 && diffs.every((d) => d.created)
      const label = diffs.length === 1 ? basename(first.path) : `${diffs.length} files`
      return {
        kind: allNew ? 'create' : 'edit',
        title: `${allNew ? 'Create' : 'Edit'} ${label}`,
        detail: diffs.length === 1 ? displayPath(cwd, first.path) : undefined,
        meta: { diffs }
      }
    }
    case 'mcpToolCall': {
      const preview = oneLine(JSON.stringify(item.arguments ?? {}), 120)
      return { kind: 'mcp', title: `${String(item.server)}: ${String(item.tool)}`, detail: preview === '{}' ? undefined : preview, meta: { server: String(item.server) } }
    }
    case 'webSearch': {
      const action = item.action as Json | null
      if (action?.type === 'open_page') return { kind: 'webfetch', title: `Fetched ${oneLine(String(action.url ?? '').replace(/^https?:\/\/(www\.)?/, ''), 70)}`, meta: { url: String(action.url ?? '') } }
      const query = String(item.query || (action?.query as string | undefined) || ((action?.queries as string[] | undefined) ?? [])[0] || '')
      return { kind: 'websearch', title: `Searched ${JSON.stringify(query)}`, meta: { query } }
    }
    case 'collabAgentToolCall': {
      if (item.tool !== 'spawnAgent') return null
      return { kind: 'agent', title: oneLine(String(item.prompt ?? 'Subagent').split('\n')[0], 80), detail: String(item.prompt ?? ''), meta: { agentType: 'general' } }
    }
    case 'imageView':
      return { kind: 'read', title: `Viewed ${basename(String(item.path ?? 'image'))}` }
    case 'imageGeneration':
      return { kind: 'image', title: 'Generated an image' }
    case 'dynamicToolCall':
      return { kind: 'other', title: String(item.tool ?? 'Tool') }
    default:
      return null
  }
}

function mcpResultText(item: Json): string {
  const error = item.error as Json | null
  if (error?.message) return String(error.message)
  const content = (item.result as Json | null)?.content
  if (!Array.isArray(content)) return ''
  return content.map((part: Json) => (part.type === 'text' ? String(part.text ?? '') : '')).filter(Boolean).join('\n')
}

interface ReadOnlyThread {
  thread: { id: string }
  approvalPolicy: string
  sandbox: { type: string; networkAccess?: boolean }
  modelProvider: string
}

async function openThread(connection: Connection, session: Session, turn: Turn, ephemeral: boolean, tool?: typeof SAVE_PLAN | typeof EDIT): Promise<string> {
  const { rpc, cwd } = connection
  const params = {
    cwd,
    model: turn.model.id,
    modelProvider: 'openai',
    approvalPolicy: 'never',
    sandbox: 'read-only',
    developerInstructions: turn.execution
      ? 'Use omniharness_read and omniharness_list for workspace inspection. Shell and external tools are unavailable. ' +
        (turn.execution.permission === 'controlled-edit' ? 'Use omniharness_edit for each edit and wait for the user decision. Never work around a denial.' : 'This task is read-only. Do not change files.')
      : !tool
      ? 'Answer the user in read-only mode. Inspect files when needed and explain proposed changes in the chat.'
      : tool === SAVE_PLAN
        ? 'Inspect the project in read-only mode. Use omniharness_save_plan to submit the full proposal in Markdown, using these exact second-level headings in order: ## 任务目标, ## 预期结果, ## 主要步骤, ## 预计文件或模块, ## 技术假设, ## 不确定性. Under ## 预计文件或模块 put each confirmed workspace-relative file path alone on a separate bullet without descriptions. Use 未知 when uncertain. Add a separate bullet 范围完整：是 only if the list is exhaustive. Do not edit project files.'
        : 'Follow the frozen approved proposal. Use omniharness_edit for every project edit and wait for the user decision. Use the host read and list tools for inspection. Never work around a denied edit.',
    ...(ephemeral ? { ephemeral: true } : {}),
    ...(turn.execution ? { dynamicTools: [READ, LIST, ...(tool ? [tool] : [])] } : tool ? { dynamicTools: [tool] } : {})
  }
  const saved = ephemeral ? undefined : session.doc.engine.codexThreadId
  const result = saved
    ? await rpc.request<ReadOnlyThread>('thread/resume', { threadId: saved, ...params }, 30000)
    : await rpc.request<ReadOnlyThread>('thread/start', params, 30000)
  if (!result.thread?.id || result.approvalPolicy !== 'never' || result.sandbox?.type !== 'readOnly' ||
      result.sandbox.networkAccess === true || result.modelProvider !== 'openai') {
    throw new Error('Codex did not confirm the required read-only settings.')
  }
  connection.threadId = result.thread.id
  if (!ephemeral) {
    session.doc.engine.codexThreadId = result.thread.id
    store.touchDoc(session.id)
  }
  return result.thread.id
}

/** Codex runs read-only. A bound Build can request writes through the host Edit tool. */
export async function runCodex(session: Session, turn: Turn): Promise<void> {
  const cwd = await session.cwd()
  const { signal, execution, proposalSignal } = turn
  const hostTools = execution ? await governedNativeTools(cwd, execution.permission) : []
  const tool = execution?.permission === 'controlled-edit' ? EDIT : turn.mode === 'plan' ? SAVE_PLAN : undefined
  const ephemeral = !!execution || !!tool || !!turn.ephemeralMemory
  if (ephemeral) disposeCodex(session.id)
  if (turn.ephemeralMemory) {
    delete session.doc.engine.codexThreadId
    session.doc.engine.replay = true
    store.touchDoc(session.id)
  }
  const connection = await connect(session.id, cwd, signal, !!execution)
  if (connection.idleTimer) clearTimeout(connection.idleTimer)
  const { rpc } = connection
  const stopStarting = (): void => disposeCodex(session.id)
  signal.addEventListener('abort', stopStarting, { once: true })
  let threadId: string
  try {
    signal.throwIfAborted()
    threadId = connection.threadId ?? await openThread(connection, session, turn, ephemeral, tool)
    signal.throwIfAborted()
    proposalSignal?.throwIfAborted()
    if (execution) {
      const snapshot = runtimeCapabilityRegistry.observe('codex-app-server', {
        session, cwd, turn: { permissionMode: 'ask' }, tools: hostTools, codex: { threadReadOnly: true }
      })
      await execution.start(snapshot, threadId, cwd)
    }
  } catch (error) {
    disposeCodex(session.id)
    const closed = await rpc.waitForClose(2500)
    turn.noteRuntimeExit?.(closed)
    throw error
  } finally {
    signal.removeEventListener('abort', stopStarting)
  }

  const writer = new TurnWriter(session)
  const items = new Map<string, string>()
  const streamedMessages = new Set<string>()
  let turnId: string | null = null
  let failure: string | null = null
  let planMarkdown: string | null = null
  let editSucceeded = false
  const toolLifetime = new AbortController()
  const callIds = new Set<string>()
  let pendingEdit: Promise<ReturnType<typeof toolResponse>> | undefined
  const closeTools = (): void => {
    toolLifetime.abort()
    if (pendingEdit) session.cancelPending()
  }
  let finish: (status: string) => void = () => {}
  const completed = new Promise<string>((resolve) => {
    finish = resolve
  })

  const upsert = (raw: Json, done: boolean): void => {
    const id = String(raw.id ?? '')
    const presented = presentItem(raw, cwd)
    if (!presented || !id) return
    const status = String(raw.status ?? '')
    const failed = status === 'failed' || raw.success === false || !!raw.error
    const declined = status === 'declined'
    const patch: Partial<ToolItem> = {
      tool: presented.kind,
      title: presented.title,
      detail: presented.detail
    }
    let output: string | undefined
    const meta: ToolMeta = { ...(presented.meta ?? {}) }
    if (raw.type === 'commandExecution') {
      if (typeof raw.aggregatedOutput === 'string') output = truncateEnd(raw.aggregatedOutput, 60000)
      if (done) meta.exitCode = typeof raw.exitCode === 'number' ? raw.exitCode : null
    } else if (raw.type === 'mcpToolCall' && done) {
      output = truncateEnd(mcpResultText(raw), 60000)
    }

    const existing = items.get(id)
    if (existing) {
      const current = session.item<ToolItem>(existing)
      const keepStatus = current?.status === 'denied' || current?.status === 'awaiting'
      session.update<ToolItem>(existing, {
        ...patch,
        meta: { ...(current?.meta ?? {}), ...meta },
        ...(output !== undefined && output !== '' ? { output } : {}),
        ...(done
          ? {
              status: declined || current?.status === 'denied' ? 'denied' : failed ? 'error' : 'done',
              error: failed && !declined ? oneLine(output || 'Failed', 200) : current?.error,
              endedAt: Date.now()
            }
          : keepStatus
            ? {}
            : { status: 'running' })
      })
      return
    }
    writer.end()
    const created = session.add<ToolItem>({
      kind: 'tool',
      tool: presented.kind,
      name: String(raw.type),
      title: presented.title,
      detail: presented.detail,
      input: raw.type === 'commandExecution' ? { command: raw.command } : raw.type === 'mcpToolCall' ? raw.arguments : {},
      status: done ? (declined ? 'denied' : failed ? 'error' : 'done') : 'running',
      output,
      meta,
      ...(done ? { endedAt: Date.now() } : {})
    })
    items.set(id, created.id)
  }

  const showPlan = (steps: Json[]): void => {
    const tasks: TaskEntry[] = steps.map((s) => ({
      content: String(s.step ?? ''),
      status: s.status === 'completed' ? 'completed' : s.status === 'inProgress' ? 'in_progress' : 'pending'
    }))
    const done = tasks.filter((t) => t.status === 'completed').length
    const title = done === 0 ? `Planned ${tasks.length} tasks` : `Updated tasks (${done}/${tasks.length} done)`
    writer.end()
    session.add<ToolItem>({ kind: 'tool', tool: 'task', name: 'update_plan', title, input: {}, status: 'done', meta: { tasks }, endedAt: Date.now() })
  }

  rpc.onNotification = (method, rawParams) => {
    const params = (rawParams ?? {}) as Json
    if (params.threadId && params.threadId !== threadId) return
    const eventTurnId = params.turnId ?? (params.turn as Json | undefined)?.id
    if (eventTurnId && turnId && eventTurnId !== turnId) return
    if (signal.aborted && method !== 'turn/started' && method !== 'turn/completed') return
    switch (method) {
      case 'turn/started':
        if (typeof eventTurnId === 'string') turnId = eventTurnId
        if (signal.aborted) interrupt()
        break
      case 'item/started': {
        const item = params.item as Json
        if (item.type === 'reasoning' || item.type === 'agentMessage') writer.end()
        else upsert(item, false)
        break
      }
      case 'item/agentMessage/delta':
        streamedMessages.add(String(params.itemId))
        writer.text(String(params.delta ?? ''))
        break
      case 'item/reasoning/summaryTextDelta':
      case 'item/reasoning/textDelta':
        writer.reasoning(String(params.delta ?? ''))
        break
      case 'item/reasoning/summaryPartAdded':
        writer.reasoning('\n\n')
        break
      case 'item/commandExecution/outputDelta': {
        const itemId = items.get(String(params.itemId))
        if (itemId) session.append(itemId, 'output', String(params.delta ?? ''))
        break
      }
      case 'item/completed': {
        const item = params.item as Json
        if (item.type === 'agentMessage') {
          if (!streamedMessages.has(String(item.id)) && item.text) writer.text(String(item.text))
          writer.end()
        } else if (item.type === 'reasoning') {
          writer.end()
        } else if (item.type === 'contextCompaction') {
          session.notice('info', 'Earlier conversation was summarized to free up context.')
        } else {
          upsert(item, true)
        }
        break
      }
      case 'turn/plan/updated':
        if (Array.isArray(params.plan)) showPlan(params.plan as Json[])
        break
      case 'thread/tokenUsage/updated': {
        const usage = params.tokenUsage as { last?: { inputTokens?: number; outputTokens?: number }; modelContextWindow?: number } | undefined
        const windowSize = typeof usage?.modelContextWindow === 'number' && Number.isFinite(usage.modelContextWindow) && usage.modelContextWindow > 0
          ? usage.modelContextWindow
          : undefined
        if (usage?.last || windowSize) {
          session.addUsage(usage?.last?.inputTokens ?? 0, usage?.last?.outputTokens ?? 0, 0, usage?.last?.inputTokens ?? undefined, true, windowSize)
        }
        break
      }
      case 'error': {
        const error = params.error as Json | undefined
        if (!params.willRetry && error?.message) failure = String(error.message)
        break
      }
      case 'turn/completed': {
        const done = params.turn as Json
        if (done.status === 'failed') failure = String((done.error as Json | null)?.message ?? failure ?? 'Codex could not complete the turn')
        closeTools()
        finish(String(done.status))
        break
      }
      default:
        break
    }
  }

  rpc.onRequest = async (method, rawParams) => {
    switch (method) {
      case 'item/tool/call': {
        const params = (rawParams ?? {}) as Json
        const { callId } = params
        const requested = execution ? [READ, LIST, ...(tool ? [tool] : [])].find((entry) => entry.name === params.tool) :
          tool?.name === params.tool ? tool : undefined
        if (!requested || params.namespace || !turnId || params.threadId !== threadId || params.turnId !== turnId ||
            typeof callId !== 'string' || !callId || callIds.has(callId) || signal.aborted || proposalSignal?.aborted || toolLifetime.signal.aborted) {
          return toolResponse('The tool call does not belong to an active authorized Codex turn.', false)
        }
        callIds.add(callId)
        const args = params.arguments as Json | null
        if (requested === SAVE_PLAN) {
          if (typeof args?.markdown !== 'string' || !args.markdown.trim() || Buffer.byteLength(args.markdown) > 256 * 1024) {
            return toolResponse('Submit complete nonempty Markdown up to 256 KiB.', false)
          }
          if (!/^## 预计文件或模块[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*(?!#)\S/m.test(args.markdown)) {
            return toolResponse('Resubmit the full proposal with a ## 预计文件或模块 section. List one relative path per line or 未知.', false)
          }
          planMarkdown = args.markdown
          return toolResponse('Proposal received for the user to review when this turn completes.', true)
        }
        if (execution && (requested === READ || requested === LIST)) {
          const name = requested === READ ? 'Read' : 'List'
          const { result } = await runTool(hostTools, { session, cwd, signal: AbortSignal.any([signal, toolLifetime.signal]),
            proposalSignal, execution, runtimeId: 'codex-app-server', permissionMode: 'ask', skills: [] }, name, args)
          return toolResponse(result.text, !result.isError)
        }
        if (!execution || !proposalSignal || pendingEdit || typeof args?.patch !== 'string' || Buffer.byteLength(args.patch) > 256 * 1024) {
          return toolResponse('Send one patch of up to 256 KiB at a time during an approved Build.', false)
        }
        writer.end()
        pendingEdit = runTool([editTool], {
          session, cwd, signal: AbortSignal.any([signal, toolLifetime.signal]), proposalSignal, execution,
          runtimeId: 'codex-app-server', permissionMode: 'ask', skills: []
        }, 'Edit', { patch: args.patch }).then(({ result }) => {
          if (!result.isError) editSucceeded = true
          return toolResponse(result.text, !result.isError)
        }).catch((error) => toolResponse(errorMessage(error), false))
        try { return await pendingEdit } finally { pendingEdit = undefined }
      }
      case 'item/commandExecution/requestApproval':
      case 'item/fileChange/requestApproval':
        return { decision: 'decline' }
      case 'execCommandApproval':
      case 'applyPatchApproval':
        return { decision: 'denied' }
      case 'item/tool/requestUserInput':
        return { answers: {} }
      case 'mcpServer/elicitation/request':
        return { action: 'decline', content: null, _meta: null }
      case 'item/permissions/requestApproval':
        return { permissions: {}, scope: 'turn' }
      default:
        throw new Error(`Unsupported request: ${method}`)
    }
  }

  const input: Json[] = []
  const others: string[] = []
  for (const attachment of turn.attachments) {
    if (isImagePath(attachment.path)) input.push({ type: 'localImage', path: attachment.path })
    else others.push(attachment.path)
  }
  const note = others.length ? `\n\nAttached files:\n${others.map((p) => `- ${p}`).join('\n')}` : ''
  input.unshift({ type: 'text', text: `${inlineMentionsBlock(turn.mentions)}\n\n${turn.text || 'See the attached files.'}${note}`, text_elements: [] })

  const removeExitListener = rpc.onExit((reason) => {
    failure ??= reason
    closeTools()
    finish('failed')
  })
  let interruptSent = false
  let interruptDeadline: ReturnType<typeof setTimeout> | undefined
  const interrupt = (): void => {
    if (!turnId || interruptSent) return
    interruptSent = true
    void rpc.request('turn/interrupt', { threadId, turnId }, INTERRUPT_TIMEOUT_MS)
      .catch(() => disposeCodex(session.id))
  }
  const onAbort = (): void => {
    closeTools()
    interruptDeadline ??= setTimeout(() => disposeCodex(session.id), INTERRUPT_TIMEOUT_MS)
    interrupt()
  }
  signal.addEventListener('abort', onAbort, { once: true })

  try {
    signal.throwIfAborted()
    const send = (memory: string) => rpc.request<{ turn: { id: string } }>('turn/start', {
      threadId,
      input: memory ? [{ type: 'text', text: formatAuthorizedMemory(memory), text_elements: [] }, ...input] : input,
      cwd,
      model: turn.model.id,
      approvalPolicy: 'never',
      sandboxPolicy: READ_ONLY_SANDBOX,
      ...(turn.effort ? { effort: turn.effort } : {}),
      summary: 'auto',
      serviceTier: turn.fast && turn.model.fastMode ? 'priority' : null
    }, 30000)
    const started = await (turn.ephemeralMemory && turn.dispatchMemory ? turn.dispatchMemory(send) : send(''))
    turnId = started.turn.id
    if (signal.aborted) onAbort()
    const status = await completed
    await pendingEdit
    if (!signal.aborted && !proposalSignal?.aborted) {
      if (status !== 'completed') throw new Error(failure ?? 'Codex could not complete the turn.')
      if (tool === SAVE_PLAN) {
        if (!planMarkdown) throw new Error('Codex finished without submitting a proposal.')
        await saveExternalPlanDraft(session.id, planMarkdown, signal)
      }
      if (tool === EDIT && !editSucceeded) throw new Error('Codex finished without applying an approved edit.')
    }
  } catch (error) {
    disposeCodex(session.id)
    if (!signal.aborted) throw error
  } finally {
    signal.removeEventListener('abort', onAbort)
    if (interruptDeadline) clearTimeout(interruptDeadline)
    removeExitListener()
    writer.end()
    rpc.onNotification = () => {}
    closeTools()
    await pendingEdit
    if (ephemeral) {
      disposeCodex(session.id)
      turn.noteRuntimeExit?.(await rpc.waitForClose(2500))
    } else if (!rpc.alive && signal.aborted) await rpc.waitForClose(2500)
    if (connections.get(session.id) === connection) {
      connection.idleTimer = setTimeout(() => disposeCodex(session.id), IDLE_MS)
    }
  }
}
