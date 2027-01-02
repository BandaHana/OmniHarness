import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { AcpAgents, type AcpAgentSpec } from '@shared/acp-registry'
import { ACCOUNT_LABELS, type AccountId, type AgentMode, type AcpConfigChoice, type AcpConfigOption, type FileDiff, type TaskEntry, type ToolItem, type ToolKind, type ToolMeta } from '@shared/types'
import { commandPrefix, gate } from '../agent/approval'
import { acpSystemPrompt, gatherContext, inlineMentionsBlock, restrictedAcpSystemPrompt } from '../agent/prompt'
import { TurnWriter, type Session, type Turn } from '../agent/session'
import { bridge, BRIDGE_SERVER_NAME, bridgeStdioCommand, type BridgeHandle } from '../services/bridge'
import { installedRegistryLaunch, registryLaunch } from '../services/acpRegistry'
import { store } from '../store'
import { ALL_TOOLS, type ToolDef, type ToolEnv } from '../tools'
import { makeDiff } from '../tools/diff'
import { displayPath, errorMessage, isImagePath, oneLine, resolvePath, truncateEnd, which } from '../util'
import { RpcError, RpcProcess } from './jsonrpc'
import { hostExecutionEvent } from '../omniharness/governance/events'
import { runtimeCapabilityRegistry } from '../omniharness/runtime/capabilityRegistry'
import { opaqueFingerprint, readAcpLaunchPermissions } from '../omniharness/runtime/capabilityModel'
import { readRestrictedText, restrictedReadSupported, verifyReadBoundary, type ReadBoundary } from '../omniharness/runtime/restrictedRead'
import { governedOpenCodeConfig, isRestrictedExternalPermission, RESTRICTED_OPENCODE_CONFIG, restrictedBridgeTools, restrictedTaskPermission, type RestrictedTaskPermission } from '../omniharness/runtime/restrictedPolicy'
import { prepareRestrictedLaunch } from '../omniharness/runtime/restrictedSandbox'
import { realpath } from 'node:fs/promises'
import { verifyRestrictedWorktree } from '../services/git'
import type { AcpLaunchPermissions } from '@shared/omniharness'

type Json = Record<string, unknown>

/** Every Galaxy Code tool, lent to ACP agents, which pick between them and their own. */
const ACP_TOOLS: ToolDef[] = ALL_TOOLS.filter((tool) => tool.name !== 'Memory')

export function acpAgent(id: AccountId): AcpAgentSpec | null {
  return AcpAgents.find((agent) => agent.ID === id) ?? null
}

function requireAgent(id: AccountId): AcpAgentSpec {
  const agent = acpAgent(id)
  if (!agent) throw new Error(`${id} is not in the ACP registry`)
  return agent
}

/** The inherited environment minus what the registry entry unsets. */
export function acpBaseEnv(agent: AcpAgentSpec): NodeJS.ProcessEnv {
  const unset = (agent.UnsetEnv ?? []).map((pattern) => new RegExp(pattern, 'i'))
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !unset.some((pattern) => pattern.test(name))))
}

/** How a registry entry starts as an Agent Client Protocol server on stdio. */
function launchFor(agent: AcpAgentSpec, mode: Turn['permissionMode']): { args: string[]; env: NodeJS.ProcessEnv } {
  const full = mode === 'full'
  return {
    args: full && agent.FullAccessArgs ? agent.FullAccessArgs : agent.Args,
    env: { ...acpBaseEnv(agent), ...(full && agent.FullAccessEnv ? agent.FullAccessEnv : (agent.Env ?? {})) }
  }
}

/** True when the permission mode is fixed at launch, so changing it means a new process. */
function modeAtLaunch(agent: AcpAgentSpec): boolean {
  return !!(agent.FullAccessArgs || agent.FullAccessEnv)
}

export async function acpBinary(id: AccountId): Promise<string | null> {
  const configured = store.settings.accounts[id]?.binaryPath.trim()
  if (configured) return which(configured)
  const agent = acpAgent(id)
  for (const name of agent?.Binaries ?? []) {
    const found = await which(name)
    if (found) return found
  }
  if (agent?.Runner) return which(process.platform === 'win32' && agent.Runner.Command === 'npx' ? 'npx.cmd' : agent.Runner.Command)
  if (agent?.RegistryId) return (await installedRegistryLaunch(agent.RegistryId))?.command ?? null
  return null
}

/** The command that starts an agent's CLI: its own binary, or the registry's package runner with its pinned release. */
export async function acpCommand(id: AccountId): Promise<{ command: string; prefix: string[] } | null> {
  const command = await acpBinary(id)
  if (!command) return null
  const runner = acpAgent(id)?.Runner
  const viaRunner = !store.settings.accounts[id]?.binaryPath.trim() && runner && basename(command).replace(/\.cmd$/i, '') === runner.Command
  return { command, prefix: viaRunner ? runner.Args : [] }
}

export async function acpLaunch(id: AccountId, mode: Turn['permissionMode']): Promise<{ command: string; args: string[]; env: NodeJS.ProcessEnv }> {
  const agent = requireAgent(id)
  const launch = launchFor(agent, mode)
  if (agent.RegistryId && !store.settings.accounts[id]?.binaryPath.trim()) {
    const release = await registryLaunch(agent.RegistryId)
    return { command: release.command, args: [...release.args, ...launch.args], env: { ...launch.env, ...release.env } }
  }
  const found = await acpCommand(id)
  if (!found) throw new Error(`${agent.DisplayName} CLI was not found. Install it${agent.Runner ? ` or ${agent.Runner.Command}` : ''}, or set its path in Settings → ACP agents.`)
  return { command: found.command, args: [...found.prefix, ...launch.args], env: launch.env }
}

/** Restricted launches use an installed executable and never install or run a package runner. */
async function restrictedOpenCodeLaunch(): Promise<{ command: string; args: string[] }> {
  const found = await acpCommand('opencode')
  if (!found) throw new Error('Install the OpenCode CLI before using Restricted OpenCode.')
  const command = await which(found.command)
  if (!command) throw new Error('Restricted OpenCode requires an installed executable.')
  return { command, args: [...found.prefix, ...requireAgent('opencode').Args] }
}

// Session config options

/** Option ids that came from the older `models` / `modes` session fields, which have their own setters. */
const LEGACY_MODEL = 'model'
const LEGACY_MODE = 'mode'

/** Agents can list a choice in more than one group, such as Recent and its provider; it is offered once, where it first appears. */
function uniqueChoices(choices: AcpConfigChoice[]): AcpConfigChoice[] {
  const seen = new Set<string>()
  return choices.filter((choice) => !seen.has(choice.value) && !!seen.add(choice.value))
}

function choicesOf(raw: unknown): AcpConfigChoice[] {
  const out: AcpConfigChoice[] = []
  for (const entry of Array.isArray(raw) ? (raw as Json[]) : []) {
    if (Array.isArray(entry.options)) {
      const group = String(entry.name ?? entry.group ?? '')
      for (const choice of choicesOf(entry.options)) out.push({ ...choice, group })
    } else if (entry.value !== undefined) {
      out.push({ value: String(entry.value), name: String(entry.name ?? entry.value), ...(entry.description ? { description: String(entry.description) } : {}) })
    }
  }
  return out
}

/**
 * Reads the options an agent reports with a session: the standard
 * `configOptions`, or the older `models` and `modes` fields from agents that
 * predate them. The second value lists the ids that use the older setters.
 */
function optionsOf(result: Json): { options: AcpConfigOption[]; legacy: Set<string> } {
  const legacy = new Set<string>()
  if (Array.isArray(result.configOptions)) {
    const options = (result.configOptions as Json[])
      .filter((option) => option.type === undefined || option.type === 'select')
      .map((option) => ({
        id: String(option.id ?? ''),
        name: String(option.name ?? option.id ?? ''),
        ...(option.description ? { description: String(option.description) } : {}),
        category: typeof option.category === 'string' ? option.category : null,
        currentValue: String(option.currentValue ?? ''),
        options: uniqueChoices(choicesOf(option.options))
      }))
      .filter((option) => option.id && option.options.length > 0)
    return { options, legacy }
  }
  const options: AcpConfigOption[] = []
  const models = result.models as Json | undefined
  if (models && Array.isArray(models.availableModels) && models.availableModels.length > 0) {
    legacy.add(LEGACY_MODEL)
    options.push({
      id: LEGACY_MODEL,
      name: 'Model',
      category: 'model',
      currentValue: String(models.currentModelId ?? ''),
      options: uniqueChoices((models.availableModels as Json[]).map((m) => ({ value: String(m.modelId ?? ''), name: String(m.name ?? m.modelId ?? ''), ...(m.description ? { description: String(m.description) } : {}) })))
    })
  }
  const modes = result.modes as Json | undefined
  if (modes && Array.isArray(modes.availableModes) && modes.availableModes.length > 0) {
    legacy.add(LEGACY_MODE)
    options.push({
      id: LEGACY_MODE,
      name: 'Mode',
      category: 'mode',
      currentValue: String(modes.currentModeId ?? ''),
      options: (modes.availableModes as Json[]).map((m) => ({ value: String(m.id ?? ''), name: String(m.name ?? m.id ?? ''), ...(m.description ? { description: String(m.description) } : {}) }))
    })
  }
  return { options, legacy }
}

/** Moves the session onto the values the user picked, skipping any the agent no longer offers. */
async function applyConfig(connection: Connection, sessionId: string, wanted: Record<string, string>): Promise<void> {
  for (const [id, value] of Object.entries(wanted)) {
    const option = connection.options.find((o) => o.id === id)
    if (!option || option.currentValue === value || !option.options.some((c) => c.value === value)) continue
    if (connection.legacy.has(id)) {
      if (id === LEGACY_MODEL) await connection.rpc.request('session/set_model', { sessionId, modelId: value }, 15000)
      else await connection.rpc.request('session/set_mode', { sessionId, modeId: value }, 15000)
      option.currentValue = value
      continue
    }
    const result = await connection.rpc.request<Json>('session/set_config_option', { sessionId, configId: id, value }, 15000)
    // Changing one option can change others, so take the full list the agent sends back.
    if (Array.isArray(result?.configOptions)) connection.options = optionsOf(result).options
    else option.currentValue = value
  }
}

const probes = new Map<string, Promise<AcpConfigOption[]>>()

/**
 * Sign-in state an ACP agent has shown: false after it asked for sign-in, true after a sign-in through Galaxy Code.
 * Agents have no standard way to report it up front, so Settings shows what was last seen.
 */
export const acpSignedIn = new Map<AccountId, boolean>()

function isAuthError(err: unknown): boolean {
  return err instanceof RpcError && (err.code === -32000 || /auth/i.test(err.message))
}

/** An agent that asked for sign-in before it would open a session. */
class AcpSignInError extends Error {}

/** Records a sign-in request and turns it into a message that says where to sign in. */
function signInError(id: AccountId, err: unknown): unknown {
  if (!isAuthError(err)) return err
  acpSignedIn.set(id, false)
  return new AcpSignInError(`${ACCOUNT_LABELS[id]} is not signed in. Open Settings → ACP agents and sign in, then try again.`)
}

/**
 * probeAcpOptions for the renderer: a failure comes back as a value, so it never reaches the terminal as an
 * unhandled IPC error, and says when the agent only needs a sign-in.
 */
export async function acpOptionsResult(id: AccountId, cwd: string, fresh = false): Promise<{ options: AcpConfigOption[]; error?: string; signIn?: boolean }> {
  try {
    return { options: await probeAcpOptions(id, cwd, fresh) }
  } catch (err) {
    return { options: [], error: err instanceof Error ? err.message : String(err), ...(err instanceof AcpSignInError ? { signIn: true } : {}) }
  }
}

/**
 * The options an agent offers before any chat exists, read from a throwaway
 * session. Cached per agent until `fresh` is set.
 */
export function probeAcpOptions(id: AccountId, cwd: string, fresh = false): Promise<AcpConfigOption[]> {
  const cached = probes.get(id)
  if (cached && !fresh) return cached
  const probe = (async () => {
    // Metadata discovery has no task or host services. Do not start OpenCode in a user's
    // project (or home folder) just to populate the model picker.
    const scratch = id === 'opencode' ? await realpath(await mkdtemp(join(tmpdir(), 'omni-acp-options-'))) : null
    let rpc: RpcProcess | undefined
    try {
      const probeCwd = scratch ? join(scratch, 'workspace') : cwd
      if (scratch) await mkdir(probeCwd)
      const launch = scratch
        ? await prepareRestrictedLaunch({ ...await restrictedOpenCodeLaunch(), root: probeCwd,
          state: join(scratch, 'state'), config: RESTRICTED_OPENCODE_CONFIG })
        : await acpLaunch(id, 'ask')
      rpc = new RpcProcess({ ...launch, cwd: probeCwd, strict: true })
      await rpc.request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'galaxy-code', title: 'Galaxy Code', version: '2.0.0' } }, 30000)
      const opened = await rpc.request<Json>('session/new', { cwd: probeCwd, mcpServers: [] }, 60000)
      acpSignedIn.set(id, true)
      return optionsOf(opened).options
    } catch (err) {
      throw signInError(id, err)
    } finally {
      rpc?.kill()
      if (scratch) await rm(scratch, { recursive: true, force: true }).catch(() => {})
    }
  })()
  probes.set(id, probe)
  probe.catch(() => {
    if (probes.get(id) === probe) probes.delete(id)
  })
  return probe
}

interface Connection {
  account: AccountId
  rpc: RpcProcess
  handle: BridgeHandle
  cwd: string
  mode: Turn['permissionMode']
  sessionId: string | null
  options: AcpConfigOption[]
  legacy: Set<string>
  capabilities: Json
  capabilityConnectionId: string
  clientCapabilities: { fs: { readTextFile: boolean; writeTextFile: boolean }; terminal: boolean }
  launchPermissions: AcpLaunchPermissions
  reportedAgentVersion: unknown
  externalMcpCount: number
  externalMcpFingerprint?: string
  bridgeTransport: 'http' | 'stdio' | null
  restricted?: RestrictedConnection
  /** True while a resumed session replays its history at us. */
  replaying: boolean
  idleTimer: NodeJS.Timeout | null
}

interface RestrictedConnection {
  readonly boundary: ReadBoundary
  readonly workspaceId: string
  readonly permission?: RestrictedTaskPermission
  active: boolean
  verified: boolean
}

const connections = new Map<string, Connection>()
const IDLE_MS = 15 * 60 * 1000

export function disposeAcp(chatId: string): void {
  const connection = connections.get(chatId)
  if (!connection) return
  connections.delete(chatId)
  if (connection.restricted) connection.restricted.active = false
  if (connection.idleTimer) clearTimeout(connection.idleTimer)
  connection.handle.dispose()
  connection.rpc.kill()
}

export function disposeAllAcp(): void {
  for (const id of [...connections.keys()]) disposeAcp(id)
}

function mcpServerList(bridgeUrl: string, capabilities: Json, restricted = false): Json[] {
  const mcpCaps = (capabilities.mcpCapabilities ?? {}) as Json
  const servers: Json[] = []
  if (mcpCaps.http) servers.push({ type: 'http', name: BRIDGE_SERVER_NAME, url: bridgeUrl, headers: [] })
  else {
    // Every ACP agent takes stdio servers; those without HTTP reach the bridge through a relay.
    const relay = bridgeStdioCommand(bridgeUrl)
    servers.push({ name: BRIDGE_SERVER_NAME, command: relay.command, args: relay.args, env: Object.entries(relay.env).map(([name, value]) => ({ name, value })) })
  }
  if (restricted) return servers
  for (const config of store.settings.mcpServers) {
    if (!config.enabled) continue
    if (config.name.trim().toLowerCase() === BRIDGE_SERVER_NAME) continue
    if (config.transport === 'stdio' && config.command) {
      servers.push({
        name: config.name,
        command: config.command,
        args: config.args ?? [],
        env: Object.entries(config.env ?? {}).map(([name, value]) => ({ name, value }))
      })
    } else if (config.transport === 'http' && config.url && mcpCaps.http) {
      servers.push({
        type: 'http',
        name: config.name,
        url: config.url,
        headers: Object.entries(config.headers ?? {}).map(([name, value]) => ({ name, value }))
      })
    }
  }
  return servers
}

async function connect(account: AccountId, session: Session, env: ToolEnv, mode: Turn['permissionMode'], restricted?: RestrictedConnection): Promise<Connection> {
  const agent = requireAgent(account)
  const existing = connections.get(session.id)
  const modeChanged = modeAtLaunch(agent) && existing && (existing.mode === 'full') !== (mode === 'full')
  if (!restricted && existing?.rpc.alive && existing.account === account && existing.cwd === env.cwd && !modeChanged) {
    existing.handle.update(env)
    return existing
  }
  if (existing) disposeAcp(session.id)

  const label = ACCOUNT_LABELS[account]
  const launch = restricted
    ? await prepareRestrictedLaunch({
      ...await restrictedOpenCodeLaunch(), root: restricted.boundary.root,
      state: join(await realpath(store.dataDir), 'omniharness', 'runtime-state',
        restricted.permission ? randomUUID() : restricted.workspaceId),
      source: session.chat.worktree!.restricted!.repoRoot,
      worktreesParent: dirname(restricted.boundary.root),
      config: restricted.permission ? governedOpenCodeConfig(restricted.permission) : RESTRICTED_OPENCODE_CONFIG,
      governed: !!restricted.permission
    })
    : await acpLaunch(account, mode)
  const handle = await bridge.register(restricted ? restrictedBridgeTools(ACP_TOOLS, restricted.permission) : ACP_TOOLS, env, restricted ? {
    runtimeId: 'opencode-acp', taskId: session.id, workspaceId: restricted.workspaceId,
    permission: restricted.permission,
    execution: env.execution ? { taskId: env.execution.taskId, generation: env.execution.generation } : undefined,
    isActive: () => restricted.active && connections.get(session.id)?.restricted === restricted
  } : undefined)
  const clientCapabilities = { fs: { readTextFile: !restricted || restrictedReadSupported, writeTextFile: !restricted }, terminal: false }
  if (restricted) {
    try {
      await verifyReadBoundary(restricted.boundary)
      if (env.signal.aborted || session.removed) throw new Error('Restricted OpenCode was stopped before launch.')
      env.execution?.assertActive()
    } catch (err) {
      handle.dispose()
      throw err
    }
  }
  const rpc = new RpcProcess({
    command: launch.command,
    args: launch.args,
    cwd: env.cwd,
    env: launch.env,
    strict: true
  })
  const stopStarting = () => rpc.kill()
  if (restricted) env.signal.addEventListener('abort', stopStarting, { once: true })
  try {
    if (env.signal.aborted) throw new Error('ACP startup cancelled.')
    const init = await rpc.request<Json>(
      'initialize',
      {
        protocolVersion: 1,
        clientCapabilities,
        clientInfo: { name: 'galaxy-code', title: 'Galaxy Code', version: '2.0.0' }
      },
      30000
    )
    const connection: Connection = {
      account,
      rpc,
      handle,
      cwd: env.cwd,
      mode,
      sessionId: null,
      options: [],
      legacy: new Set(),
      capabilities: (init.agentCapabilities ?? {}) as Json,
      capabilityConnectionId: randomUUID(),
      clientCapabilities,
      launchPermissions: readAcpLaunchPermissions(launch.env.OPENCODE_CONFIG_CONTENT),
      reportedAgentVersion: (init.agentInfo as Json | undefined)?.version,
      externalMcpCount: 0,
      bridgeTransport: null,
      restricted,
      replaying: false,
      idleTimer: null
    }
    connections.set(session.id, connection)
    rpc.onExit(() => {
      if (connections.get(session.id) === connection) {
        connections.delete(session.id)
        handle.dispose()
      }
    })
    return connection
  } catch (err) {
    handle.dispose()
    rpc.kill()
    if (env.execution) {
      const closed = await rpc.waitForClose(3000)
      env.noteRuntimeExit?.(closed)
      await env.execution.record(hostExecutionEvent('acp.process', closed ? 'closed' : 'unknown', { directChild: true }), true)
    }
    throw new Error(`Could not start ${label}: ${errorMessage(err)}`)
  } finally {
    env.signal.removeEventListener('abort', stopStarting)
  }
}

const KIND_MAP: Record<string, ToolKind> = {
  read: 'read',
  edit: 'edit',
  delete: 'edit',
  move: 'edit',
  search: 'grep',
  execute: 'bash',
  fetch: 'webfetch',
  think: 'other',
  switch_mode: 'other',
  other: 'other'
}

const KIND_VERB: Record<string, string> = { read: 'Read', edit: 'Edit', delete: 'Delete', move: 'Move', search: 'Search', fetch: 'Fetch' }

/** Some agents title a call with just the path; give it the verb the kind implies. */
function titleFor(kindName: string, rawTitle: string, path: string): string {
  const title = rawTitle.trim()
  const verb = KIND_VERB[kindName]
  if (!title) return path ? `${verb ?? kindName} ${basename(path)}` : (verb ?? kindName)
  if (verb && !/\s/.test(title)) return `${verb} ${title.includes('/') ? basename(title) : title}`
  return title
}

const BRIDGE_TOOL_NAMES = ACP_TOOLS.map((t) => t.name).join('|')
const BRIDGE_EXACT_TOOL_NAMES = new Set(ACP_TOOLS.map((t) => t.name))
const BRIDGE_TOOL_NAME_SET = new Set(ACP_TOOLS.map((t) => t.name.toLowerCase()))
const BRIDGE_TITLE = new RegExp(
  `^(?:mcp\\s+tool\\s*[:/-]?\\s*)?(?:mcp[_-]{1,2})?${BRIDGE_SERVER_NAME}(?:\\s*(?:__|[_.:/-])\\s*|\\s+)(${BRIDGE_TOOL_NAMES})$`,
  'i'
)

const WRAPPED_SERVER_KEYS = ['ServerName', 'serverName', 'server_name'] as const
const WRAPPED_TOOL_KEYS = ['ToolName', 'toolName', 'tool_name'] as const
const META_SERVER_KEYS = ['serverName', 'mcpServer', 'server'] as const
const META_TOOL_KEYS = ['toolName', 'tool', 'name'] as const

function hasAnyKey(record: Json, keys: readonly string[]): boolean {
  return keys.some((key) => key in record && record[key] !== undefined)
}

function parseSingleField(record: Json, keys: readonly string[]): string | null {
  let found: string | null = null
  for (const key of keys) {
    if (!(key in record) || record[key] === undefined) continue
    if (typeof record[key] !== 'string') return null
    const trimmed = (record[key] as string).trim()
    if (!trimmed) return null
    if (found !== null && found !== trimmed) return null
    found = trimmed
  }
  return found
}

function parseOptionalWrappedMcp(value: unknown): { present: boolean; identity: { server: string; tool: string } | null } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { present: false, identity: null }
  const record = value as Json
  const present = hasAnyKey(record, WRAPPED_SERVER_KEYS) || hasAnyKey(record, WRAPPED_TOOL_KEYS)
  if (!present) return { present: false, identity: null }
  const server = parseSingleField(record, WRAPPED_SERVER_KEYS)
  const tool = parseSingleField(record, WRAPPED_TOOL_KEYS)
  if (!server || !tool) return { present: true, identity: null }
  return { present: true, identity: { server, tool } }
}

function parseMetaIdentity(meta: unknown): {
  present: boolean
  server: string | null
  tool: string | null
  bridgeToolFromMeta: string | null
  valid: boolean
} {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return { present: false, server: null, tool: null, bridgeToolFromMeta: null, valid: true }
  }
  const m = meta as Json
  const hasServer = hasAnyKey(m, META_SERVER_KEYS)
  const hasTool = hasAnyKey(m, META_TOOL_KEYS)
  if (!hasServer && !hasTool) {
    return { present: false, server: null, tool: null, bridgeToolFromMeta: null, valid: true }
  }
  const server = hasServer ? parseSingleField(m, META_SERVER_KEYS) : null
  const tool = hasTool ? parseSingleField(m, META_TOOL_KEYS) : null
  if ((hasServer && !server) || (hasTool && !tool)) {
    return { present: true, server, tool, bridgeToolFromMeta: null, valid: false }
  }
  const metaMatch = tool ? BRIDGE_TITLE.exec(tool) : null
  const bridgeToolFromMeta = metaMatch ? metaMatch[1] : null
  if (server && bridgeToolFromMeta && server.toLowerCase() !== BRIDGE_SERVER_NAME) {
    return { present: true, server, tool, bridgeToolFromMeta, valid: false }
  }
  return { present: true, server, tool, bridgeToolFromMeta, valid: true }
}

/**
 * True for calls to Galaxy Code's own bridge tools, which draw their own
 * timeline items. Structured identity fields are evaluated before `title`, and
 * any conflict or malformed identity fails closed. Pass
 * `{ allowTitleFallback: false }` for authorization decisions so title-only
 * matches are restricted to timeline display deduplication.
 */
export function isBridgeCall(
  update: Json,
  allowedTools?: ReadonlySet<string>,
  options?: { allowTitleFallback?: boolean }
): boolean {
  const hasRegisteredTool = (name: string, exactOnly = false): boolean => {
    if (allowedTools) {
      if (exactOnly) return allowedTools.has(name)
      if (allowedTools.has(name)) return true
      const lower = name.toLowerCase()
      for (const candidate of allowedTools) {
        if (candidate.toLowerCase() === lower) return true
      }
      return false
    }
    return exactOnly ? BRIDGE_EXACT_TOOL_NAMES.has(name) : BRIDGE_TOOL_NAME_SET.has(name.toLowerCase())
  }

  const titleMatch = BRIDGE_TITLE.exec(String(update.title ?? '').trim())
  const titleTool = titleMatch ? titleMatch[1] : null
  const name = String(update.name ?? '').trim()
  const nameBridgeMatch = name ? BRIDGE_TITLE.exec(name) : null
  const rawInfo = parseOptionalWrappedMcp(update.rawInput)
  const argsInfo = parseOptionalWrappedMcp(update.args)
  const metaInfo = parseMetaIdentity(update._meta)

  // 1. Structured call_mcp_tool wrapper identity.
  if (name === 'call_mcp_tool') {
    const hasRaw = update.rawInput !== undefined
    const hasArgs = update.args !== undefined
    if (!hasRaw && !hasArgs) return false
    if (hasRaw && (!rawInfo.present || !rawInfo.identity)) return false
    if (hasArgs && (!argsInfo.present || !argsInfo.identity)) return false
    if (
      rawInfo.identity &&
      argsInfo.identity &&
      (rawInfo.identity.server.toLowerCase() !== argsInfo.identity.server.toLowerCase() ||
        rawInfo.identity.tool !== argsInfo.identity.tool)
    ) {
      return false
    }
    const identity = rawInfo.identity ?? argsInfo.identity
    if (!identity) return false
    if (identity.server.toLowerCase() !== BRIDGE_SERVER_NAME || !hasRegisteredTool(identity.tool, true)) return false
    if (metaInfo.present) {
      if (!metaInfo.valid) return false
      if (metaInfo.server && metaInfo.server.toLowerCase() !== BRIDGE_SERVER_NAME) return false
      const metaTool = metaInfo.bridgeToolFromMeta ?? metaInfo.tool
      if (metaTool && metaTool.toLowerCase() !== identity.tool.toLowerCase()) return false
    }
    if (titleTool && titleTool.toLowerCase() !== identity.tool.toLowerCase()) return false
    return true
  }

  // 2. Non-call_mcp_tool carrying wrapped MCP server/tool fields fails closed.
  if (rawInfo.present || argsInfo.present) return false

  // 3. Structured _meta identity.
  if (metaInfo.present) {
    if (!metaInfo.valid) return false
    let resolvedTool: string | null = null
    if (metaInfo.bridgeToolFromMeta) {
      if (metaInfo.server && metaInfo.server.toLowerCase() !== BRIDGE_SERVER_NAME) return false
      if (!hasRegisteredTool(metaInfo.bridgeToolFromMeta)) return false
      resolvedTool = metaInfo.bridgeToolFromMeta
    } else if (metaInfo.server) {
      if (metaInfo.server.toLowerCase() !== BRIDGE_SERVER_NAME || !metaInfo.tool || !hasRegisteredTool(metaInfo.tool)) {
        return false
      }
      resolvedTool = metaInfo.tool
    } else {
      return false
    }
    if (titleTool && titleTool.toLowerCase() !== resolvedTool.toLowerCase()) return false
    if (name) {
      const nameMatches =
        (nameBridgeMatch && nameBridgeMatch[1].toLowerCase() === resolvedTool.toLowerCase()) ||
        name.toLowerCase() === resolvedTool.toLowerCase()
      if (!nameMatches) return false
    }
    return true
  }

  // 4. Explicit update.name check.
  if (name) {
    if (!nameBridgeMatch) return false
    if (!hasRegisteredTool(nameBridgeMatch[1])) return false
    if (titleTool && titleTool.toLowerCase() !== nameBridgeMatch[1].toLowerCase()) return false
    return true
  }

  // 5. Title-only fallback is restricted to timeline display deduplication,
  // never permission approval bypass.
  if (options?.allowTitleFallback === false) return false
  return Boolean(titleTool && hasRegisteredTool(titleTool))
}

/**
 * Checks whether a permission request refers to a host-controlled Galaxy bridge call.
 * A previously recorded bridge `toolCallId` is only honored if the request carries
 * no identity fields of its own that failed strict `isBridgeCall()` verification.
 */
export function isBridgePermissionCall(
  call: Json,
  bridgeToolNames: ReadonlySet<string>,
  bridgeCallIds: ReadonlySet<string>
): boolean {
  if (isBridgeCall(call, bridgeToolNames, { allowTitleFallback: false })) return true
  const callId = String(call.toolCallId ?? '')
  if (!callId || !bridgeCallIds.has(callId)) return false
  return (
    !String(call.name ?? '').trim() &&
    !parseMetaIdentity(call._meta).present &&
    !parseOptionalWrappedMcp(call.rawInput).present &&
    !parseOptionalWrappedMcp(call.args).present &&
    !String(call.title ?? '').trim()
  )
}

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue)
  if (value && typeof value === 'object') {
    const record = value as Json
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, canonicalValue(record[key])])
    )
  }
  return value
}

/** Canonical fingerprint for coalescing concurrent identical in-flight ACP permission prompts. */
export function acpPermissionFingerprint(
  call: Json,
  permissionMode: Turn['permissionMode'],
  cwd: string
): string {
  return JSON.stringify([
    String(call.name ?? ''),
    String(call.kind ?? ''),
    String(call.title ?? ''),
    canonicalValue(call.rawInput ?? null),
    canonicalValue(call.args ?? null),
    canonicalValue(call._meta ?? null),
    canonicalValue(call.locations ?? null),
    canonicalValue(call.content ?? null),
    permissionMode,
    cwd
  ])
}

/**
 * Coalesces only currently in-flight identical permission requests. Settled
 * decisions are removed immediately so they are never cached or replayed.
 */
export function createInFlightPermissionTracker() {
  const inFlight = new Map<string, Promise<boolean>>()
  return {
    run(key: string, evaluate: () => Promise<boolean>): Promise<boolean> {
      if (!key) return evaluate()
      const existing = inFlight.get(key)
      if (existing) return existing
      const pending = evaluate().finally(() => {
        if (inFlight.get(key) === pending) inFlight.delete(key)
      })
      inFlight.set(key, pending)
      return pending
    }
  }
}

export function parseAcpUsageUpdate(update: Json): { used?: number; size?: number } {
  const rawUsed = Number(update.used ?? 0)
  const rawSize = Number(update.size ?? update.contextWindow ?? update.context_window ?? update.limit ?? 0)
  return {
    ...(Number.isFinite(rawUsed) && rawUsed > 0 ? { used: Math.round(rawUsed) } : {}),
    ...(Number.isFinite(rawSize) && rawSize > 0 ? { size: Math.round(rawSize) } : {})
  }
}

/** A call's input in a fixed key order, to match an agent's report of a call with the bridge's; empty for no input. */
function inputKey(input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length === 0) return ''
  const sorted = (value: unknown): unknown => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value as Json).sort().map((key) => [key, sorted((value as Json)[key])]))
    : value
  return JSON.stringify(sorted(input))
}

function contentOf(update: Json, cwd: string): { output?: string; diffs?: FileDiff[] } {
  const content = Array.isArray(update.content) ? (update.content as Json[]) : []
  const texts: string[] = []
  const diffs: FileDiff[] = []
  for (const block of content) {
    if (block.type === 'diff') {
      const oldText = typeof block.oldText === 'string' ? block.oldText : null
      diffs.push(makeDiff(resolvePath(cwd, String(block.path ?? '')), oldText, String(block.newText ?? '')))
    } else if (block.type === 'content') {
      const inner = block.content as Json | undefined
      if (inner?.type === 'text' && inner.text) texts.push(String(inner.text))
    }
  }
  const rawOutput = update.rawOutput
  if (texts.length === 0 && rawOutput !== undefined && rawOutput !== null) {
    const out = rawOutput as Json
    texts.push(typeof rawOutput === 'string' ? rawOutput : String(out.output ?? out.stdout ?? out.content ?? '') || '')
  }
  return {
    output: texts.length ? truncateEnd(texts.join('\n'), 60000) : undefined,
    diffs: diffs.length ? diffs : undefined
  }
}

const MODE_PATTERNS: Record<'ask' | 'plan', RegExp> = {
  plan: /plan/i,
  ask: /\b(ask|chat|read[\s_-]?only|question)/i
}

/** For agents with no Ask or Plan mode of their own. */
const MODE_NOTES: Record<AgentMode, string> = {
  multitask: '<mode>Multitask: split this request into independent tasks and give each to its own subagent with the galaxy Agent tool, all in one turn so they run in parallel. Then collect their reports with the galaxy Message tool (action wait) and answer from them.</mode>',
  ask: '<mode>Ask: answer with read-only actions. Do not create, edit or delete files, and do not run commands that change anything.</mode>',
  plan: '<mode>Plan: research read-only and write a complete plan for this request before building it. Do not change project files; if galaxy.Edit is available, save the structured plan to plan.md in the chat artifacts folder, and give a concise summary in your reply for user review and approval.</mode>'
}

/** The agent's own session mode that matches Galaxy Code's Ask or Plan, if it has one. */
function agentModeFor(options: AcpConfigOption[], mode: 'ask' | 'plan'): { option: string; value: string } | null {
  const option = options.find((entry) => entry.category === 'mode' || entry.id === LEGACY_MODE)
  const choice = option?.options.find((entry) => MODE_PATTERNS[mode].test(entry.value) || MODE_PATTERNS[mode].test(entry.name))
  return option && choice ? { option: option.id, value: choice.value } : null
}

/** Runs a turn through a CLI that speaks the Agent Client Protocol. */
export async function runAcp(account: AccountId, session: Session, turn: Turn): Promise<void> {
  try {
    await runAcpTurn(account, session, turn)
  } finally {
    // Each restricted turn gets a fresh connection and token. No idle or stale host services.
    if (account === 'opencode') disposeAcp(session.id)
  }
}

async function runAcpTurn(account: AccountId, session: Session, turn: Turn): Promise<void> {
  let restricted: RestrictedConnection | undefined
  if (account === 'opencode') {
    if (turn.mode) throw new Error('Restricted OpenCode currently supports worktree execution. Use Galaxy Native for Ask, Plan or Multitask.')
    const project = store.project(session.chat.projectId)
    const worktree = session.chat.worktree
    if (!project || !worktree?.restricted || session.agentId !== 'main' || session.chat.side) {
      throw new Error('Restricted OpenCode requires a verified independent Git worktree.')
    }
    const boundary = await verifyRestrictedWorktree(project, session.id, worktree)
    const permission = restrictedTaskPermission(turn)
    if (permission && turn.proposalBinding?.executionWorktreeId !== worktree.restricted.workspaceId) {
      throw new Error('Restricted OpenCode task does not match the approved worktree.')
    }
    restricted = { boundary, workspaceId: worktree.restricted.workspaceId, permission, active: false, verified: true }
    // Full access and remembered broad grants do not apply to this external connection.
    if (turn.permissionMode !== 'ask') session.notice('info', 'Restricted OpenCode uses per-request permission decisions for external operations. The runtime itself controls enforcement.')
    turn = { ...turn, permissionMode: 'ask' }
  }
  const ctx = await gatherContext(session, {
    permissionMode: turn.permissionMode, modelName: turn.model.name, ultra: turn.ultra && !turn.mode, mode: turn.mode,
    ...(restricted ? { restrictedRead: (path: string) => readRestrictedText(restricted!.boundary, path) } : {})
  })
  const cwd = ctx.cwd
  if (restricted && cwd !== restricted.boundary.root) throw new Error('Restricted OpenCode worktree changed before launch.')
  const execution = turn.execution
  const env: ToolEnv = { session, cwd, signal: turn.signal, proposalSignal: turn.proposalSignal, execution, runtimeId: 'opencode-acp',
    permissionMode: turn.permissionMode, skills: ctx.skills, noteRuntimeExit: turn.noteRuntimeExit }
  const connection = await connect(account, session, env, turn.permissionMode, restricted)
  if (connection.idleTimer) clearTimeout(connection.idleTimer)
  const { rpc } = connection
  const abortSetup = () => { if (restricted) rpc.kill() }
  if (restricted) turn.signal.addEventListener('abort', abortSetup, { once: true })
  if (restricted?.permission) turn.proposalSignal?.addEventListener('abort', abortSetup, { once: true })
  try {
    if (turn.signal.aborted && restricted) throw new Error('Restricted OpenCode was stopped during setup.')
    await promptAcpTurn(account, session, turn, ctx, connection, abortSetup)
  } finally {
    turn.signal.removeEventListener('abort', abortSetup)
    turn.proposalSignal?.removeEventListener('abort', abortSetup)
    if (restricted) {
      restricted.active = false
      if (connections.get(session.id) === connection) disposeAcp(session.id)
      rpc.kill()
      if (execution) {
        const closed = await rpc.waitForClose(3000)
        turn.noteRuntimeExit?.(closed)
        await execution.record(hostExecutionEvent('acp.process', closed ? 'closed' : 'unknown', { directChild: true }), true)
      }
    }
  }
}

async function promptAcpTurn(account: AccountId, session: Session, turn: Turn, ctx: Awaited<ReturnType<typeof gatherContext>>, connection: Connection, abortSetup: () => void): Promise<void> {
  const label = ACCOUNT_LABELS[account]
  const { rpc, restricted, cwd } = connection
  const execution = turn.execution
  const assertActive = async (params: Json): Promise<void> => {
    if (restricted && (!restricted.active || turn.signal.aborted || turn.proposalSignal?.aborted || session.removed ||
        connections.get(session.id) !== connection || !connection.sessionId || params.sessionId !== connection.sessionId ||
        session.chat.worktree?.restricted?.workspaceId !== restricted.workspaceId ||
        session.chat.worktree.restricted.taskId !== session.id ||
        session.chat.worktree.restricted.projectId !== session.chat.projectId ||
        session.chat.worktree.path !== restricted.boundary.root)) {
      throw new RpcError('Restricted ACP request has no active matching session.', -32603)
    }
    if (turn.execution) {
      await turn.execution.validate(session, cwd, 'opencode-acp')
      turn.execution.assertActive()
    }
  }
  const observeCapabilities = () => {
    if (account !== 'opencode' || !connection.sessionId) return
    return runtimeCapabilityRegistry.observe('opencode-acp', {
      session, turn, cwd, tools: connection.handle.toolCatalog,
      externalMcpCount: connection.externalMcpCount, externalMcpFingerprint: connection.externalMcpFingerprint,
      protocolCapabilities: connection.capabilities, reportedAgentVersion: connection.reportedAgentVersion,
      reportedOptionsFingerprint: opaqueFingerprint(connection.options.map((option) => [option.id, option.currentValue])
        .sort(([a], [b]) => a.localeCompare(b))),
      acp: {
        connected: rpc.alive && connections.get(session.id) === connection, sessionEstablished: !!connection.sessionId, launchPermissionMode: connection.mode,
        launchPermissions: connection.launchPermissions,
        ...connection.clientCapabilities.fs, terminal: connection.clientCapabilities.terminal,
        bridgeTransport: connection.bridgeTransport, connectionId: connection.capabilityConnectionId,
        ...(restricted ? { restrictedPolicy: {
          readHandlerEnabled: restrictedReadSupported, writeHandlerEnabled: false,
          bridgeAllowlist: connection.handle.toolCatalog.map((tool) => tool.name),
          ...(restricted.permission ? { taskPermission: restricted.permission, hostEditOnly: true } : {}),
          workspaceId: restricted.workspaceId, worktreeVerified: restricted.verified, active: restricted.active
        } } : {})
      }
    })
  }

  const writer = new TurnWriter(session)
  const items = new Map<string, string>()
  const skipped = new Set<string>()
  const bridgeToolNames = new Set(connection.handle.toolCatalog.map((tool) => tool.name))
  const bridgeCallIds = new Set<string>()
  const inFlightPermissions = createInFlightPermissionTracker()

  // Agents also report their calls to Galaxy Code's bridge tools, often titled only by the tool name. The bridge draws
  // its own item, so the agent's item with the same input is dropped, whichever of the two arrives first.
  const bridgeInputs = new Map<string, number>()
  const dropAgentItem = (callId: string): void => {
    const itemId = items.get(callId)
    items.delete(callId)
    skipped.add(callId)
    if (itemId) session.replaceItems(session.doc.items.filter((item) => item.id !== itemId))
  }
  const fromBridge = (input: unknown): boolean => {
    const key = inputKey(input)
    const at = key ? bridgeInputs.get(key) : undefined
    return at !== undefined && Date.now() - at < 120000
  }
  connection.handle.onCall((_name, input) => {
    const key = inputKey(input)
    if (!key) return
    bridgeInputs.set(key, Date.now())
    for (const [callId, itemId] of items) {
      const item = session.item<ToolItem>(itemId)
      if (item && item.status !== 'done' && item.status !== 'error' && inputKey(item.input) === key) {
        dropAgentItem(callId)
        break
      }
    }
  })

  const applyToolCall = (update: Json, allowTitleDedupe = true): void => {
    const callId = String(update.toolCallId ?? '')
    if (!callId || skipped.has(callId)) return
    const existing = items.get(callId)
    const structuredBridge =
      isBridgeCall(update, bridgeToolNames, { allowTitleFallback: false }) ||
      (update.rawInput !== undefined && fromBridge(update.rawInput))
    if (structuredBridge || (allowTitleDedupe && isBridgeCall(update, bridgeToolNames, { allowTitleFallback: true }))) {
      if (structuredBridge) bridgeCallIds.add(callId)
      if (existing) dropAgentItem(callId)
      else skipped.add(callId)
      return
    }
    const status = String(update.status ?? '')
    const { output, diffs } = contentOf(update, cwd)
    const locations = Array.isArray(update.locations) ? (update.locations as Json[]) : []
    const path = locations[0]?.path ? String(locations[0].path) : ''
    const rawInput = (update.rawInput ?? {}) as Json
    const command = typeof rawInput.command === 'string' ? rawInput.command : Array.isArray(rawInput.command) ? rawInput.command.join(' ') : ''

    if (existing) {
      const current = session.item<ToolItem>(existing)
      const meta: ToolMeta = { ...(current?.meta ?? {}), ...(diffs ? { diffs } : {}), ...(command ? { command } : {}) }
      const finished = status === 'completed' || status === 'failed'
      session.update<ToolItem>(existing, {
        ...(update.title ? { title: oneLine(titleFor(String(update.kind ?? current?.name ?? 'other'), String(update.title), path), 90) } : {}),
        ...(update.kind ? { tool: diffs?.every((d) => d.created) ? 'create' : (KIND_MAP[String(update.kind)] ?? 'other') } : {}),
        ...(output !== undefined ? { output } : {}),
        meta,
        ...(finished
          ? {
              status: current?.status === 'denied' ? 'denied' : status === 'failed' ? 'error' : 'done',
              error: status === 'failed' && current?.status !== 'denied' ? oneLine(output ?? 'Failed', 200) : current?.error,
              endedAt: Date.now()
            }
          : {})
      })
      return
    }

    const kindName = String(update.kind ?? 'other')
    if (kindName === 'think') {
      skipped.add(callId)
      return
    }
    let kind = KIND_MAP[kindName] ?? 'other'
    if (kind === 'edit' && diffs?.length && diffs.every((d) => d.created)) kind = 'create'
    const meta: ToolMeta = { ...(diffs ? { diffs } : {}), ...(command ? { command, cwd } : {}) }
    writer.end()
    const item = session.add<ToolItem>({
      kind: 'tool',
      tool: kind,
      name: kindName,
      title: oneLine(titleFor(kindName, String(update.title ?? ''), path), 90),
      detail: command || (path ? displayPath(cwd, path) : undefined),
      input: rawInput,
      status: status === 'completed' ? 'done' : status === 'failed' ? 'error' : 'running',
      output,
      meta,
      ...(status === 'completed' || status === 'failed' ? { endedAt: Date.now() } : {})
    })
    items.set(callId, item.id)
  }

  rpc.onNotification = (method, rawParams) => {
    if (method !== 'session/update' || connection.replaying) return
    const update = ((rawParams as Json | undefined)?.update ?? {}) as Json
    const content = update.content as Json | undefined
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        if (content?.type === 'text') writer.text(String(content.text ?? ''))
        break
      case 'agent_thought_chunk':
        if (content?.type === 'text') writer.reasoning(String(content.text ?? ''))
        break
      case 'tool_call':
      case 'tool_call_update':
        if (execution && restricted?.active && (rawParams as Json).sessionId === connection.sessionId &&
            connections.get(session.id) === connection) {
          const kind = typeof update.kind === 'string' && Object.hasOwn(KIND_MAP, update.kind) ? update.kind : 'other'
          const status = typeof update.status === 'string' && ['pending', 'in_progress', 'completed', 'failed'].includes(update.status) ? update.status : 'reported'
          execution.report({ eventType: 'AgentActivity', source: 'acp-runtime', evidence: 'reported',
            operation: `acp.tool.${kind}`, status, result: null, filePath: null, metadata: {} })
        }
        applyToolCall(update)
        break
      case 'plan': {
        const entries = Array.isArray(update.entries) ? (update.entries as Json[]) : []
        const tasks: TaskEntry[] = entries.map((e) => ({
          content: String(e.content ?? ''),
          status: e.status === 'completed' ? 'completed' : e.status === 'in_progress' ? 'in_progress' : 'pending'
        }))
        const done = tasks.filter((t) => t.status === 'completed').length
        writer.end()
        session.add<ToolItem>({
          kind: 'tool',
          tool: 'task',
          name: 'plan',
          title: done === 0 ? `Planned ${tasks.length} tasks` : `Updated tasks (${done}/${tasks.length} done)`,
          input: {},
          status: 'done',
          meta: { tasks },
          endedAt: Date.now()
        })
        break
      }
      case 'config_option_update': {
        const next = optionsOf(update)
        connection.options = next.options
        connection.legacy = next.legacy
        session.patchChat({ acpOptions: connection.options })
        observeCapabilities()
        break
      }
      case 'current_mode_update': {
        const option = connection.options.find((o) => o.id === LEGACY_MODE && connection.legacy.has(o.id))
        if (option) {
          option.currentValue = String(update.currentModeId ?? option.currentValue)
          session.patchChat({ acpOptions: connection.options })
          observeCapabilities()
        }
        break
      }
      case 'usage_update': {
        const { used, size } = parseAcpUsageUpdate(update)
        if (used !== undefined || size !== undefined) session.addUsage(0, 0, 0, used, true, size)
        break
      }
      default:
        break
    }
  }

  rpc.onRequest = async (method, rawParams) => {
    const params = (rawParams ?? {}) as Json
    switch (method) {
      case 'session/request_permission': {
        const call = (params.toolCall ?? {}) as Json
        const options = Array.isArray(params.options) ? (params.options as Json[]) : []
        const pick = (...kinds: string[]): Json | undefined => kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean)
        const allow = pick('allow_once', 'allow_always') ?? options[0]
        const reject = pick('reject_once', 'reject_always')
        const select = (option: Json | undefined): Json =>
          option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : { outcome: { outcome: 'cancelled' } }

        if (restricted) {
          await assertActive(params)
          const once = options.find((option) => option?.kind === 'allow_once' && typeof option.optionId === 'string')
          const denied = options.find((option) => (option?.kind === 'reject_once' || option?.kind === 'reject_always') && typeof option.optionId === 'string')
          if (restricted.permission || isRestrictedExternalPermission(call, restricted.boundary.root)) {
            await execution?.record(hostExecutionEvent('acp.permission', 'denied', {
              taskId: execution.taskId, runtimeId: 'opencode-acp', generation: execution.generation,
              permissionScope: restricted.permission ?? 'legacy', reason: 'native-operation-denied', authority: 'host'
            }), true)
            return select(denied)
          }
          if (!once) {
            await execution?.record(hostExecutionEvent('acp.permission', 'denied'), true)
            return select(denied)
          }
          // External reports cannot grant host authorization or suppress a user decision.
          applyToolCall({ ...call, status: 'pending' })
          const itemId = items.get(String(call.toolCallId ?? '')) ?? session.add<ToolItem>({
            kind: 'tool', tool: 'other', name: 'acp-permission',
            title: oneLine(String(call.title ?? 'OpenCode permission request'), 90),
            input: call.rawInput ?? {}, status: 'pending'
          }).id
          const decision = await session.requestApproval(itemId, {
            source: 'ask', reason: 'OpenCode requests permission for its own operation. The external runtime controls enforcement.'
          })
          await assertActive(params)
          await execution?.record(hostExecutionEvent('acp.permission', decision.allowed ? 'allowed' : 'denied', { itemId }))
          await assertActive(params)
          execution?.assertActive()
          return select(decision.allowed ? once : denied)
        }

        const callId = String(call.toolCallId ?? '')
        // Bridge tools are approved inside Galaxy Code when they run.
        if (isBridgePermissionCall(call, bridgeToolNames, bridgeCallIds)) return select(allow)

        const locations = Array.isArray(call.locations) ? (call.locations as Json[]) : undefined
        const fingerprint = acpPermissionFingerprint(call, turn.permissionMode, cwd)
        const dedupeKey = callId ? `${callId}\0${fingerprint}` : ''
        const allowed = await inFlightPermissions.run(dedupeKey, async () => {
          if (callId) skipped.delete(callId)
          applyToolCall({ ...call, status: 'pending' }, false)
          const itemId = items.get(callId)
          if (!itemId) return turn.permissionMode === 'full'
          const item = session.item<ToolItem>(itemId)
          const command = item?.meta?.command ?? ''
          const kind = item?.tool ?? 'other'
          const prefix = kind === 'bash' ? commandPrefix(command) : ''
          const verdict = await gate(session, turn.permissionMode, {
            itemId,
            kind,
            action: {
              tool: String(call.kind ?? 'other'),
              title: String(call.title ?? item?.title ?? ''),
              working_directory: cwd,
              ...(locations ? { locations } : {}),
              ...(command ? { command } : {}),
              ...(item?.meta?.diffs ? { files: item.meta.diffs.map((d) => ({ path: d.path, patch: d.patch.slice(0, 1500) })) } : {}),
              input: call.rawInput ?? null,
              ...(call.args !== undefined ? { args: call.args } : {})
            },
            sessionKey: kind === 'bash' ? (prefix ? `bash:${prefix}` : undefined) : kind === 'edit' || kind === 'create' ? 'edit' : `tool:${kind}`,
            sessionLabel:
              kind === 'bash'
                ? prefix
                  ? `Always allow \`${prefix}\` in this chat`
                  : undefined
                : kind === 'edit' || kind === 'create'
                  ? 'Allow all edits in this chat'
                  : 'Always allow this kind of action in this chat'
          })
          if (verdict.allowed) session.update<ToolItem>(itemId, { status: 'running' })
          return verdict.allowed
        })
        return select(allowed ? allow : reject)
      }
      case 'fs/read_text_file': {
        let text: string
        if (restricted) {
          await assertActive(params)
          if ((params.line !== undefined && (!Number.isSafeInteger(params.line) || Number(params.line) < 1)) ||
              (params.limit !== undefined && (!Number.isSafeInteger(params.limit) || Number(params.limit) < 0))) {
            throw new RpcError('Invalid file read range.', -32602)
          }
          try {
            text = await readRestrictedText(restricted.boundary, params.path)
          } catch {
            await execution?.record(hostExecutionEvent('acp.fs.read_text_file', 'denied'), true)
            throw new RpcError('Restricted ACP file read denied.', -32603)
          }
          await assertActive(params)
          await execution?.record(hostExecutionEvent('acp.fs.read_text_file', 'completed', {}, relative(cwd, resolve(cwd, String(params.path)))))
          await assertActive(params)
          execution?.assertActive()
        } else {
          const path = resolvePath(cwd, String(params.path ?? ''))
          text = await readFile(path, 'utf8')
        }
        const line = typeof params.line === 'number' ? Math.max(1, params.line) : 1
        const limit = typeof params.limit === 'number' ? params.limit : undefined
        if (line === 1 && limit === undefined) return { content: text }
        const lines = text.split('\n')
        return { content: lines.slice(line - 1, limit !== undefined ? line - 1 + limit : undefined).join('\n') }
      }
      case 'fs/write_text_file': {
        if (restricted) {
          if (execution) {
            try {
              await assertActive(params)
              await execution.record(hostExecutionEvent('acp.fs.write_text_file', 'denied', {
                taskId: execution.taskId, runtimeId: 'opencode-acp', generation: execution.generation,
                permissionScope: restricted.permission ?? 'legacy', reason: 'native-write-disabled', authority: 'host'
              }), true)
            }
            catch { /* The hard denial also applies to stale or unauditable requests. */ }
          }
          throw new RpcError(`Method not supported: ${method}`, -32601)
        }
        const path = resolvePath(cwd, String(params.path ?? ''))
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, String(params.content ?? ''), 'utf8')
        return {}
      }
      default:
        throw new RpcError(`Method not supported: ${method}`, -32601)
    }
  }

  // Session setup

  if (!connection.sessionId) {
    if (restricted?.permission && !(connection.capabilities.mcpCapabilities as Json | undefined)?.http) {
      throw new Error('Governed OpenCode requires HTTP MCP support to avoid spawning a subprocess.')
    }
    const servers = mcpServerList(connection.handle.url, connection.capabilities, !!restricted)
    connection.externalMcpCount = servers.length - 1
    connection.externalMcpFingerprint = opaqueFingerprint(servers.slice(1).map((server) => [server.name, server.type ?? 'stdio']))
    connection.bridgeTransport = servers[0].type === 'http' ? 'http' : 'stdio'
    const saved = !turn.execution && session.doc.engine.acpAccount === account &&
      (!restricted || session.doc.engine.restrictedAcpBindingId === restricted.workspaceId) ? session.doc.engine.acpSessionId : undefined
    const open = async (): Promise<Json & { sessionId?: string }> => {
      if (saved && connection.capabilities.loadSession) {
        connection.replaying = true
        try {
          const loaded = await rpc.request<Json>('session/load', { sessionId: saved, cwd, mcpServers: servers }, 60000)
          return { ...loaded, sessionId: saved }
        } catch {
          // fall through to a new session
        } finally {
          connection.replaying = false
        }
      }
      return rpc.request<Json & { sessionId: string }>('session/new', { cwd, mcpServers: servers }, 60000)
    }
    let opened: Json & { sessionId?: string }
    try {
      opened = await open()
      acpSignedIn.set(account, true)
    } catch (err) {
      throw signInError(account, err)
    }
    if (!opened.sessionId) throw new Error(`${label} did not return a session`)
    connection.sessionId = opened.sessionId
    const reported = optionsOf(opened)
    connection.options = reported.options
    connection.legacy = reported.legacy
    session.doc.engine.acpSessionId = opened.sessionId
    session.doc.engine.acpAccount = account
    if (restricted) session.doc.engine.restrictedAcpBindingId = restricted.workspaceId
  }
  const sessionId = connection.sessionId
  try {
    await applyConfig(connection, sessionId, session.chat.acpConfig ?? {})
  } catch (err) {
    disposeAcp(session.id)
    throw new Error(`Could not apply the ${label} session options: ${errorMessage(err)}`)
  }
  // Ask and Plan switch the agent to its own matching mode for this turn, or, when it has none, go along as instructions.
  const modeSwitch = turn.mode === 'ask' || turn.mode === 'plan' ? agentModeFor(connection.options, turn.mode) : null
  if (modeSwitch) {
    try {
      await applyConfig(connection, sessionId, { [modeSwitch.option]: modeSwitch.value })
    } catch (err) {
      throw new Error(`Could not switch ${label} to ${turn.mode === 'ask' ? 'Ask' : 'Plan'} mode: ${errorMessage(err)}`)
    }
  }
  const modeNote = turn.mode && !modeSwitch ? MODE_NOTES[turn.mode] : ''
  session.patchChat({ acpOptions: connection.options })
  store.touchDoc(session.id)
  observeCapabilities()

  const prompt: Json[] = []
  const others: string[] = []
  const acceptsImages = ((connection.capabilities.promptCapabilities ?? {}) as Json).image === true
  for (const attachment of turn.attachments) {
    if (acceptsImages && isImagePath(attachment.path)) {
      const data = await readFile(attachment.path).catch(() => null)
      if (data) {
        prompt.push({ type: 'image', mimeType: attachment.mime, data: data.toString('base64') })
        continue
      }
    }
    others.push(attachment.path)
  }
  const note = others.length ? `\n\nAttached files:\n${others.map((p) => `- ${p}`).join('\n')}` : ''
  const systemPrompt = restricted ? restrictedAcpSystemPrompt(ctx, connection.handle.toolCatalog.map((tool) => tool.name), restricted.permission) :
    acpSystemPrompt(ctx, ACP_TOOLS.map((t) => t.name))
  prompt.unshift({ type: 'text', text: [systemPrompt, inlineMentionsBlock(turn.mentions), modeNote, (turn.text || 'See the attached files.') + note].filter(Boolean).join('\n\n') })

  let cancelDeadline: ReturnType<typeof setTimeout> | undefined
  let expire!: () => void
  const cancelled = new Promise<null>((resolve) => { expire = () => resolve(null) })
  const onAbort = (): void => {
    if (cancelDeadline) return
    rpc.notify('session/cancel', { sessionId })
    cancelDeadline = setTimeout(expire, 5000)
  }
  let failure: string | null = null
  try {
    if (restricted) {
      await verifyReadBoundary(restricted.boundary)
      if (turn.signal.aborted || turn.proposalSignal?.aborted || session.removed) throw new Error('Restricted OpenCode was stopped before prompting.')
      restricted.active = true
      const snapshot = observeCapabilities()
      if (execution) {
        if (!snapshot) throw new Error('Missing active ACP capability snapshot.')
        await execution.start(snapshot, opaqueFingerprint([connection.capabilityConnectionId, sessionId]), cwd)
        execution.assertActive()
      }
    }
    if (turn.signal.aborted) throw new Error('ACP prompt cancelled before launch.')
    turn.signal.removeEventListener('abort', abortSetup)
    turn.proposalSignal?.removeEventListener('abort', abortSetup)
    turn.signal.addEventListener('abort', onAbort, { once: true })
    turn.proposalSignal?.addEventListener('abort', onAbort, { once: true })
    const send = (memory: string) => rpc.request<{ stopReason?: string }>('session/prompt', {
      sessionId, prompt: memory ? [{ type: 'text', text: 'Authorized project memory for this turn:\n' + memory }, ...prompt] : prompt
    })
    const result = await Promise.race([turn.dispatchMemory ? turn.dispatchMemory(send) : send(''), cancelled])
    if (turn.signal.aborted && execution) await execution.record(hostExecutionEvent('acp.cancel',
      result ? 'responded' : 'timeout'), true)
    if (!result) return
    if (result.stopReason === 'refusal') failure = `${label} declined to continue.`
    else if (execution && result.stopReason !== 'end_turn' && !turn.signal.aborted) failure = `${label} did not complete the execution turn.`
    else if (result.stopReason === 'max_tokens') session.notice('error', 'The response hit the model output limit and was cut off.')
    else if (result.stopReason === 'max_turn_requests') session.notice('error', `${label} reached its step limit. Send a message to continue.`)
  } catch (err) {
    if (!turn.signal.aborted) {
      failure = errorMessage(signInError(account, err))
    }
  } finally {
    turn.signal.removeEventListener('abort', onAbort)
    turn.proposalSignal?.removeEventListener('abort', onAbort)
    clearTimeout(cancelDeadline)
    writer.end()
    if (restricted) {
      restricted.active = false
      disposeAcp(session.id)
      try { await verifyReadBoundary(restricted.boundary) } catch { restricted.verified = false }
    }
    observeCapabilities()
    rpc.onNotification = () => {}
    if (!restricted && connections.get(session.id) === connection) {
      connection.idleTimer = setTimeout(() => disposeAcp(session.id), IDLE_MS)
    }
  }
  if (failure && !turn.signal.aborted) throw new Error(failure)
}
