import type {
  CapabilityRoute, CapabilityRoutes, HostConfiguration, ProtocolReport, RuntimeId
} from '@shared/omniharness'
import type { Session, Turn } from '../../agent/session'
import type { ToolDef } from '../../tools/types'
import { opaqueFingerprint, sanitizeProtocolReport } from './capabilityModel'

export interface RuntimeObservation {
  readonly session: Pick<Session, 'chat' | 'agentId' | 'subagentType' | 'doc'>
  readonly turn: Pick<Turn, 'mode' | 'permissionMode'>
  readonly cwd: string
  readonly tools: readonly Pick<ToolDef, 'name' | 'kind'>[]
  readonly acp?: NonNullable<HostConfiguration['acp']>
  readonly externalMcpCount?: number
  readonly externalMcpFingerprint?: string
  readonly protocolCapabilities?: unknown
  readonly reportedAgentVersion?: unknown
  readonly reportedOptionsFingerprint?: string
}

export interface RuntimeAdapter {
  readonly runtimeId: RuntimeId
  readonly runtimeType: 'native' | 'acp'
  readonly profile: 'managed' | 'restricted'
  configuration(observation?: RuntimeObservation): HostConfiguration
  protocolReport(observation?: RuntimeObservation): ProtocolReport | null
  routes(config: HostConfiguration): readonly RouteDefinition[]
}

export interface RouteDefinition extends Omit<CapabilityRoute, 'verification' | 'evidenceIds'> {
  readonly group: keyof CapabilityRoutes
  /** A source reference verifies the named route only, within its stated limitations. */
  readonly source: string | null
}

const BUILT_INS = [
  'Read', 'Grep', 'Glob', 'List', 'Lint', 'Wait', 'WebSearch', 'WebFetch', 'Bash', 'Event', 'Edit',
  'Browser', 'Computer', 'Agent', 'ListTabs', 'RequestUserControl', 'Message', 'Ask', 'Present',
  'Open', 'Memory', 'ImageGeneration', 'TodoWrite', 'Delete', 'EditNotebook', 'AwaitShell',
  'SearchConversations', 'RenameChat', 'CreateRepo'
]

function configuration(observation?: RuntimeObservation): HostConfiguration {
  if (!observation) {
    return {
      permissionMode: null, agentMode: null, agentRole: null, workspaceMode: null,
      workspaceBindingId: null, sessionBindingId: null, worktreeBound: null,
      sessionAllowCount: null, sessionAllowFingerprint: null, tools: null,
      externalMcpCount: null, externalMcpFingerprint: null, acp: null
    }
  }
  const { session, turn, cwd, tools } = observation
  const sessionAllow = [...new Set(session.doc.engine.sessionAllow ?? [])].sort()
  const externalMcp = tools.filter((tool) => tool.kind === 'mcp').map((tool) => tool.name).sort()
  return {
    permissionMode: turn.permissionMode,
    agentMode: turn.mode ?? 'build',
    agentRole: session.agentId === 'main' ? 'main' : session.subagentType === 'explore' ? 'explore' : 'general',
    workspaceMode: session.chat.workspace,
    workspaceBindingId: opaqueFingerprint(cwd),
    sessionBindingId: opaqueFingerprint([session.chat.id, session.agentId]),
    worktreeBound: session.chat.worktree !== null && session.chat.worktree.path === cwd,
    sessionAllowCount: sessionAllow.length,
    sessionAllowFingerprint: opaqueFingerprint(sessionAllow),
    tools: BUILT_INS.filter((name) => tools.some((tool) => tool.kind !== 'mcp' && tool.name === name)).sort(),
    externalMcpCount: observation.externalMcpCount ?? externalMcp.length,
    externalMcpFingerprint: observation.externalMcpFingerprint ?? opaqueFingerprint(externalMcp),
    acp: null
  }
}

function toolAvailability(config: HostConfiguration, tool: string): CapabilityRoute['availability'] {
  return config.tools === null ? 'unknown' : config.tools.includes(tool) ? 'enabled' : 'disabled'
}

function route(
  group: keyof CapabilityRoutes, id: string, classification: CapabilityRoute['classification'],
  controller: CapabilityRoute['controller'], availability: CapabilityRoute['availability'],
  enforcement: CapabilityRoute['enforcement'], source: string | null, limitations: string[],
  executor = controller, phase: CapabilityRoute['phase'] = 'both'
): RouteDefinition {
  if (availability === 'disabled') {
    return {
      group, route: id, classification: 'unsupported', controller: 'none', executor: 'none',
      availability, phase, enforcement: 'none', source, limitations
    }
  }
  return { group, route: id, classification, controller, executor, availability, phase, enforcement, source, limitations }
}

function galaxyRoutes(config: HostConfiguration, bridge: boolean): RouteDefinition[] {
  const prefix = bridge ? 'acp.bridge' : 'native.tool'
  const plan = !bridge && (config.agentMode === 'ask' || config.agentMode === 'plan')
  const gateLimits = [
    'Existing gate may auto-allow under permission mode or remembered session approvals.',
    'No proposal-version authorization or physical filesystem boundary is established.'
  ]
  const gated = (group: keyof CapabilityRoutes, tool: string, suffix: string, source: string, limits: string[] = []) =>
    route(group, `${prefix}.${suffix}`, 'host-controlled', 'host', toolAvailability(config, tool),
      'pre-operation', source, [...gateLimits, ...limits])
  const delegated = (group: keyof CapabilityRoutes, tool: string, source: string, limits: string[]) =>
    route(group, `${prefix}.${tool.toLowerCase()}`, 'runtime-controlled', 'runtime', toolAvailability(config, tool),
      'none', source, limits)
  return [
    ...['Read', 'Grep', 'Glob', 'List'].map((tool) =>
      gated('fileReadCapability', tool, tool.toLowerCase(), `main/tools/fs.ts#${tool.toLowerCase()}Tool.approval`,
        ['Approval is conditional on the resolved path.'])),
    route('fileWriteCapability', `${prefix}.edit`, plan ? 'unsupported' : 'host-controlled', plan ? 'none' : 'host',
      plan ? 'disabled' : toolAvailability(config, 'Edit'), plan ? 'none' : 'pre-operation',
      'main/tools/fs.ts#editTool.approval; main/tools/index.ts#artifactOnly',
      [...gateLimits, 'Ordinary project patch only; artifact edits have separate rules.'],
      plan ? 'none' : 'host', bridge ? 'both' : 'execution'),
    route('fileWriteCapability', `${prefix}.artifact-edit`, 'restricted', 'host', toolAvailability(config, 'Edit'),
      'none', 'main/tools/fs.ts#editTool.beforeApproval; main/tools/index.ts#artifactOnly',
      ['Free Markdown artifact writes may occur before ordinary edit approval.']),
    gated('fileWriteCapability', 'Delete', 'delete', 'main/tools/fs.ts#deleteTool.approval'),
    route('fileWriteCapability', `${prefix}.notebook-in-workspace`, 'host-controlled', 'host', toolAvailability(config, 'EditNotebook'),
      'none', 'main/tools/fs.ts#notebookTool.approval', ['In-workspace edits skip the approval gate.']),
    gated('fileWriteCapability', 'EditNotebook', 'notebook-outside-workspace', 'main/tools/fs.ts#notebookTool.approval'),
    route('fileWriteCapability', `${prefix}.memory`, 'host-controlled', 'host', toolAvailability(config, 'Memory'),
      'none', 'main/tools/galaxy.ts#memoryTool.execute', ['Memory writes do not request tool approval.']),
    gated('externalToolControl', 'Bash', 'bash-launch', 'main/tools/shell.ts#bashTool.approval',
      ['Gate covers the command request; individual subprocess operations are not inspected.']),
    delegated('fileWriteCapability', 'Bash', 'main/tools/shell.ts#startShell',
      ['Subprocess file writes and Git operations have no per-file host approval or OS isolation.']),
    delegated('fileWriteCapability', 'Lint', 'main/tools/lint.ts#lintTool.execute',
      ['Project tooling runs as a subprocess; side effects are not individually governed.']),
    gated('externalToolControl', 'CreateRepo', 'create-repo', 'main/tools/shell.ts#createRepoTool.approval',
      ['Git and GitHub CLI effects are delegated.']),
    delegated('externalToolControl', 'Computer', 'main/tools/computer.ts#computerTool.execute',
      ['Desktop actions can affect files outside the workspace.']),
    delegated('externalToolControl', 'Browser', 'main/tools/galaxy.ts#browserTool.execute',
      ['Browser effects are not covered by file-level approval.']),
    route('hostApprovalCapability', `${prefix}.gate`, 'host-controlled', 'host', 'enabled', 'pre-operation',
      'main/tools/index.ts#runTool; main/agent/approval.ts#gate', gateLimits),
    route('externalToolControl', `${prefix}.catalog`, 'restricted', 'host', config.tools === null ? 'unknown' : 'enabled',
      'pre-operation', bridge ? 'main/services/bridge.ts#register' : 'main/tools/index.ts#toolsForMode',
      ['Catalog controls offered tools only; delegated effects are outside this boundary.']),
    route('eventReportingCapability', `${prefix}.timeline`, 'host-controlled', 'host', 'enabled', 'post-observation',
      'main/tools/index.ts#runTool; main/agent/session.ts#add', ['Galaxy tool timeline; no complete workspace change log.']),
    route('workspaceIsolationCapability', 'workspace.worktree-cwd', 'restricted', 'host',
      config.worktreeBound === null ? 'unknown' : config.worktreeBound ? 'enabled' : 'disabled',
      'none', 'main/agent/session.ts#cwd', ['A separate working directory; no OS isolation.']),
    route('workspaceIsolationCapability', 'workspace.os-sandbox', 'unsupported', 'none', 'disabled', 'none',
      bridge ? 'main/engines/acp.ts#connect; main/engines/jsonrpc.ts#RpcProcess' : 'main/tools/shell.ts#startShell',
      ['The existing subprocess launch provides no OS sandbox.'])
  ]
}

function mcpAvailability(config: HostConfiguration): CapabilityRoute['availability'] {
  return config.externalMcpCount === null ? 'unknown' : config.externalMcpCount > 0 ? 'enabled' : 'disabled'
}

export class NativeRuntimeAdapter implements RuntimeAdapter {
  readonly runtimeId = 'galaxy-native'
  readonly runtimeType = 'native'
  readonly profile = 'managed'

  configuration(observation?: RuntimeObservation): HostConfiguration {
    return configuration(observation)
  }

  protocolReport(): null { return null }

  routes(config: HostConfiguration): readonly RouteDefinition[] {
    return [
      ...galaxyRoutes(config, false),
      route('externalToolControl', 'native.mcp.invoke', 'runtime-controlled', 'runtime', mcpAvailability(config),
        'none', 'main/tools/index.ts#mcpAsTool',
        ['Host can gate the request, with a readOnly exception; server effects are delegated.']),
      route('sessionResumeCapability', 'native.history', 'host-controlled', 'host', 'enabled', 'none',
        'main/engines/native.ts#runNative; main/store.ts#EngineState',
        ['Stored model history exists; live restart and continuation have not been tested.'])
    ]
  }
}

export class OpenCodeAcpAdapter implements RuntimeAdapter {
  readonly runtimeId = 'opencode-acp'
  readonly runtimeType = 'acp'
  readonly profile = 'restricted'

  configuration(observation?: RuntimeObservation): HostConfiguration {
    const base = configuration(observation)
    const acp = observation?.acp
    return {
      ...base,
      acp: acp ? {
        connected: acp.connected, sessionEstablished: acp.sessionEstablished, launchPermissionMode: acp.launchPermissionMode,
        launchPermissions: {
          edit: acp.launchPermissions.edit, bash: acp.launchPermissions.bash, webfetch: acp.launchPermissions.webfetch
        },
        readTextFile: acp.readTextFile, writeTextFile: acp.writeTextFile, terminal: acp.terminal,
        bridgeTransport: acp.bridgeTransport, connectionId: acp.connectionId
      } : null
    }
  }

  protocolReport(observation?: RuntimeObservation): ProtocolReport | null {
    return observation?.protocolCapabilities === undefined ? null : sanitizeProtocolReport(
      observation.protocolCapabilities, observation.reportedAgentVersion, observation.reportedOptionsFingerprint
    )
  }

  routes(config: HostConfiguration): readonly RouteDefinition[] {
    // B1 has unconditional read/write request handlers. Client advertisement alone cannot disable them.
    const fileServiceAvailability: CapabilityRoute['availability'] = config.acp === null
      ? 'unknown' : config.acp.connected ? 'enabled' : 'disabled'
    const own = (group: keyof CapabilityRoutes, name: string) =>
      route(group, `acp.external.${name}`, 'runtime-controlled', 'runtime', 'unknown', 'runtime-policy', null,
        ['OpenCode manages this behavior; actual enforcement by the external process is unverified.'])
    return [
      ...galaxyRoutes(config, true),
      route('fileReadCapability', 'acp.fs.read_text_file', 'runtime-controlled', 'runtime', fileServiceAvailability,
        'none', 'main/engines/acp.ts#runAcp/fs/read_text_file',
        ['Host executes the requested read without gate or workspace boundary.'], 'host'),
      route('fileWriteCapability', 'acp.fs.write_text_file', 'runtime-controlled', 'runtime', fileServiceAvailability,
        'none', 'main/engines/acp.ts#runAcp/fs/write_text_file',
        ['Host executes the requested write without gate or workspace boundary. B2 will disable this endpoint.'], 'host'),
      own('fileReadCapability', 'read'),
      own('fileWriteCapability', 'write'),
      own('externalToolControl', 'shell'),
      own('externalToolControl', 'tools'),
      route('externalToolControl', 'acp.external-mcp', 'runtime-controlled', 'runtime', mcpAvailability(config), 'none',
        'main/engines/acp.ts#mcpServerList', ['External MCP servers are supplied directly to the agent.']),
      route('hostApprovalCapability', 'acp.session.request_permission', 'runtime-controlled', 'runtime', 'enabled', 'runtime-policy',
        'main/engines/acp.ts#runAcp/session/request_permission; shared/acp-registry.ts#AcpLibrary',
        ['Host decides requests it receives; external Runtime controls compliance. Bridge calls use their own gate.']),
      route('externalToolControl', 'acp.terminal', 'unsupported', 'none', 'disabled', 'none',
        'main/engines/acp.ts#connect', ['Host terminal API is not provided; OpenCode may have its own shell.']),
      route('eventReportingCapability', 'acp.session.update', 'runtime-controlled', 'runtime', 'unknown', 'post-observation', null,
        ['Agent activity is self-reported; full live event coverage is unverified.']),
      route('eventReportingCapability', 'acp.notification-mapping', 'host-controlled', 'host', 'enabled', 'post-observation',
        'main/engines/acp.ts#runAcp', ['Host maps received reports to timeline entries.']),
      route('sessionResumeCapability', 'acp.session.load', 'runtime-controlled', 'runtime', 'unknown', 'none', null,
        ['initialize.loadSession is a claim. The engine may fall back to session/new if load fails.']),
      route('sessionResumeCapability', 'acp.session.new', 'runtime-controlled', 'runtime',
        config.acp?.sessionEstablished ? 'enabled' : 'unknown', 'none',
        'main/engines/acp.ts#runAcp', ['Session setup path exists; a session ID alone does not prove model execution.'])
    ]
  }
}
