import type {
  CapabilityRoute, CapabilityRoutes, HostConfiguration, ProtocolReport, RuntimeId, RuntimeType
} from '@shared/omniharness'
import type { Session, Turn } from '../../agent/session'
import type { ToolDef } from '../../tools/types'
import { opaqueFingerprint, sanitizeProtocolReport } from './capabilityModel'

export interface RuntimeObservation {
  readonly session: Pick<Session, 'chat' | 'agentId' | 'subagentType' | 'doc'>
  readonly turn: Pick<Turn, 'mode' | 'permissionMode'>
  readonly cwd: string
  readonly tools: readonly Pick<ToolDef, 'name' | 'kind'>[]
  readonly codex?: NonNullable<HostConfiguration['codex']>
  readonly claude?: NonNullable<HostConfiguration['claude']>
  readonly acp?: NonNullable<HostConfiguration['acp']>
  readonly externalMcpCount?: number
  readonly externalMcpFingerprint?: string
  readonly protocolCapabilities?: unknown
  readonly reportedAgentVersion?: unknown
  readonly reportedOptionsFingerprint?: string
}

export interface RuntimeAdapter {
  readonly runtimeId: RuntimeId
  readonly runtimeType: RuntimeType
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
    workspaceBindingId: cwd ? opaqueFingerprint(cwd) : null,
    sessionBindingId: opaqueFingerprint([session.chat.id, session.agentId]),
    worktreeBound: !!cwd && session.chat.worktree !== null && session.chat.worktree.path === cwd,
    sessionAllowCount: sessionAllow.length,
    sessionAllowFingerprint: opaqueFingerprint(sessionAllow),
    tools: BUILT_INS.filter((name) => tools.some((tool) => tool.kind !== 'mcp' && tool.name === name)).sort(),
    externalMcpCount: observation.externalMcpCount ?? externalMcp.length,
    externalMcpFingerprint: observation.externalMcpFingerprint ?? opaqueFingerprint(externalMcp),
    acp: null
  }
}

function toolAvailability(config: HostConfiguration, tool: string): CapabilityRoute['availability'] {
  const policy = config.acp?.restrictedPolicy
  if (policy) return policy.active && policy.bridgeAllowlist.includes(tool) ? 'enabled' : 'disabled'
  return config.tools === null ? 'unknown' : config.tools.includes(tool) ? 'enabled' : 'disabled'
}

function route(
  group: keyof CapabilityRoutes, id: string, classification: CapabilityRoute['classification'],
  controller: CapabilityRoute['controller'], availability: CapabilityRoute['availability'],
  enforcement: CapabilityRoute['enforcement'], source: string | null, limitations: string[],
  executor = controller, phase: CapabilityRoute['phase'] = 'both',
  dimensions: Partial<Pick<CapabilityRoute, 'operationOrigin' | 'executionOwner' | 'enforcementAuthority'>> = {}
): RouteDefinition {
  const operationOrigin = dimensions.operationOrigin ?? (id.startsWith('acp.') ? 'external-runtime' : 'native-agent')
  const executionOwner = dimensions.executionOwner ?? (executor === 'runtime' ? 'runtime' : 'host')
  const enforcementAuthority = dimensions.enforcementAuthority ?? (enforcement === 'pre-operation' ? 'host' : enforcement === 'runtime-policy' ? 'runtime' : 'none')
  if (availability === 'disabled') {
    const authority = id.startsWith('acp.bridge.') ? 'host' : enforcementAuthority
    return {
      group, route: id, classification: 'unsupported', controller: 'none', executor: 'none',
      availability, phase, enforcement: id.startsWith('acp.') && authority === 'host' ? 'pre-operation' : 'none',
      source, limitations, operationOrigin, executionOwner, enforcementAuthority: authority
    }
  }
  return { group, route: id, classification, controller, executor, availability, phase, enforcement, source, limitations,
    operationOrigin, executionOwner, enforcementAuthority }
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
      'none', source, limits, 'runtime', 'both', { executionOwner: 'external-process' })
  return [
    ...['Read', 'Grep', 'Glob', 'List'].map((tool) =>
      gated('fileReadCapability', tool, tool.toLowerCase(), `main/tools/fs.ts#${tool.toLowerCase()}Tool.approval`,
        ['Approval is conditional on the resolved path.'])),
    route('fileWriteCapability', `${prefix}.edit`, plan ? 'unsupported' : 'host-controlled', plan ? 'none' : 'host',
      plan ? 'disabled' : toolAvailability(config, 'Edit'), plan ? 'none' : 'pre-operation',
      'main/tools/fs.ts#prepareEdit; main/tools/index.ts#runTool',
      [...gateLimits, 'Ordinary project patch only; artifact edits have separate rules.'],
      plan ? 'none' : 'host', bridge ? 'both' : 'execution'),
    route('fileWriteCapability', `${prefix}.artifact-edit`, 'restricted', 'host', toolAvailability(config, 'Edit'),
      'pre-operation', 'main/tools/fs.ts#prepareEdit; main/tools/editPaths.ts#commitEditChanges',
      ['The approval exemption covers verified current-chat artifact additions and updates. Mixed patches use the ordinary gate. Physical path rechecks cannot make multi-file changes atomic.']),
    gated('fileWriteCapability', 'Delete', 'delete', 'main/tools/fs.ts#deleteTool.approval'),
    route('fileWriteCapability', `${prefix}.notebook-in-workspace`, 'host-controlled', 'host', toolAvailability(config, 'EditNotebook'),
      'none', 'main/tools/fs.ts#notebookTool.approval', ['In-workspace edits skip the approval gate.']),
    gated('fileWriteCapability', 'EditNotebook', 'notebook-outside-workspace', 'main/tools/fs.ts#notebookTool.approval'),
    route('fileWriteCapability', `${prefix}.memory`, 'unsupported', 'none', 'disabled',
      'none', 'main/tools/galaxy.ts#memoryTool.execute', ['Memory tool only suggests notes. Saving requires separate Main confirmation.']),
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
    route('hostApprovalCapability', `${prefix}.gate`, 'host-controlled', 'host',
      config.acp?.restrictedPolicy ? (config.acp.restrictedPolicy.active &&
        config.acp.restrictedPolicy.taskPermission === 'controlled-edit' && config.acp.restrictedPolicy.hostEditOnly &&
        config.acp.restrictedPolicy.bridgeAllowlist.includes('Edit') ? 'enabled' : 'disabled') : 'enabled', 'pre-operation',
      'main/tools/index.ts#runTool; main/agent/approval.ts#gate',
      config.acp?.restrictedPolicy?.taskPermission === 'controlled-edit' && config.acp.restrictedPolicy.hostEditOnly
        ? ['Controlled Edit requires a fresh host approval for each operation.'] : gateLimits),
    route('externalToolControl', `${prefix}.catalog`, 'restricted', 'host', config.tools === null ? 'unknown' : 'enabled',
      'pre-operation', bridge ? 'main/services/bridge.ts#register' : 'main/tools/index.ts#toolsForMode',
      [config.acp?.restrictedPolicy ? 'Restricted Bridge validates the active connection, task, worktree and tool name before runTool.' :
        'Catalog controls offered tools only; delegated effects are outside this boundary.']),
    ...['Ask', 'TodoWrite'].map((tool) => route('externalToolControl', `${prefix}.${tool.toLowerCase()}`,
      'host-controlled', 'host', toolAvailability(config, tool), config.acp?.restrictedPolicy ? 'pre-operation' : 'none',
      config.acp?.restrictedPolicy ? 'main/services/bridge.ts#buildServer; main/tools/galaxy.ts' : 'main/tools/galaxy.ts',
      ['Chat interaction or task list only; Restricted Bridge checks admission without a separate operation approval.'])),
    route('eventReportingCapability', `${prefix}.timeline`, 'host-controlled', 'host', 'enabled', 'post-observation',
      'main/tools/index.ts#runTool; main/agent/session.ts#add', ['Galaxy tool timeline; no complete workspace change log.']),
    route('workspaceIsolationCapability', 'workspace.worktree-cwd', 'restricted', 'host',
      bridge ? config.acp?.restrictedPolicy ? config.acp.restrictedPolicy.worktreeVerified ? 'enabled' : 'disabled' :
        config.worktreeBound === false ? 'disabled' : 'unknown' :
        config.worktreeBound === null ? 'unknown' : config.worktreeBound ? 'enabled' : 'disabled',
      bridge ? 'pre-operation' : 'none', bridge ? 'main/services/git.ts#verifyRestrictedWorktree' : 'main/agent/session.ts#cwd',
      ['A separate working directory; no OS isolation.'], 'host', 'both',
      { operationOrigin: 'system', enforcementAuthority: bridge ? 'host' : 'none' }),
    route('workspaceIsolationCapability', 'workspace.os-sandbox', 'unsupported', 'none', 'disabled', 'none',
      bridge ? 'main/engines/acp.ts#connect; main/engines/jsonrpc.ts#RpcProcess' : 'main/tools/shell.ts#startShell',
      ['The existing subprocess launch provides no OS sandbox.'], 'none', 'both',
      { operationOrigin: 'system', executionOwner: 'operating-system', enforcementAuthority: 'none' })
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
        ['Host can gate the request, with a readOnly exception; server effects are delegated.'], 'runtime', 'both',
        { executionOwner: 'external-process' }),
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
    const binding = observation?.session.chat.worktree?.restricted
    const verified = !!acp?.restrictedPolicy && acp.restrictedPolicy.worktreeVerified && base.worktreeBound === true &&
      binding?.runtimeId === 'opencode-acp' && binding.workspaceId === acp.restrictedPolicy.workspaceId &&
      binding.taskId === observation?.session.chat.id
    return {
      ...base,
      worktreeBound: acp?.restrictedPolicy ? verified : base.worktreeBound,
      acp: acp ? {
        connected: acp.connected, sessionEstablished: acp.sessionEstablished, launchPermissionMode: acp.launchPermissionMode,
        launchPermissions: {
          edit: acp.launchPermissions.edit, bash: acp.launchPermissions.bash, webfetch: acp.launchPermissions.webfetch
        },
        readTextFile: acp.readTextFile, writeTextFile: acp.writeTextFile, terminal: acp.terminal,
        bridgeTransport: acp.bridgeTransport, connectionId: acp.connectionId,
        ...(acp.restrictedPolicy ? { restrictedPolicy: {
          readHandlerEnabled: acp.restrictedPolicy.readHandlerEnabled,
          writeHandlerEnabled: acp.restrictedPolicy.writeHandlerEnabled,
          bridgeAllowlist: [...new Set(acp.restrictedPolicy.bridgeAllowlist.filter((name) => BUILT_INS.includes(name)))].sort(),
          workspaceId: acp.restrictedPolicy.workspaceId,
          worktreeVerified: verified,
          active: acp.restrictedPolicy.active && acp.connected && verified,
          ...(acp.restrictedPolicy.taskPermission ? {
            taskPermission: acp.restrictedPolicy.taskPermission, hostEditOnly: acp.restrictedPolicy.hostEditOnly === true
          } : {})
        } } : {})
      } : null
    }
  }

  protocolReport(observation?: RuntimeObservation): ProtocolReport | null {
    return observation?.protocolCapabilities === undefined ? null : sanitizeProtocolReport(
      observation.protocolCapabilities, observation.reportedAgentVersion, observation.reportedOptionsFingerprint
    )
  }

  routes(config: HostConfiguration): readonly RouteDefinition[] {
    const policy = config.acp?.restrictedPolicy
    const governed = !!policy?.taskPermission && policy.hostEditOnly === true
    // The host policy and actual handler availability are independent of the initialize advertisement.
    const fileServiceAvailability: CapabilityRoute['availability'] = config.acp === null
      ? 'unknown' : config.acp.connected ? 'enabled' : 'disabled'
    const own = (group: keyof CapabilityRoutes, name: string) =>
      route(group, `acp.external.${name}`, governed && (name === 'write' || name === 'shell') ? 'unsupported' : 'runtime-controlled',
        governed && (name === 'write' || name === 'shell') ? 'none' : 'runtime',
        governed && (name === 'write' || name === 'shell') ? 'disabled' : 'unknown',
        governed && (name === 'write' || name === 'shell') ? 'pre-operation' : 'runtime-policy', null,
        governed && (name === 'write' || name === 'shell')
          ? ['Governed native writes and subprocesses are denied by the process sandbox. Controlled edits use the host Bridge.']
          : ['OpenCode manages this behavior; actual enforcement by the external process is unverified.'], 'runtime', 'both',
        { executionOwner: name === 'shell' ? 'external-process' : 'runtime',
          enforcementAuthority: governed && (name === 'write' || name === 'shell') ? 'operating-system' : 'runtime' })
    return [
      ...galaxyRoutes(config, true),
      route('fileReadCapability', 'acp.fs.read_text_file', policy ? 'restricted' : 'host-controlled', 'host',
        policy ? policy.readHandlerEnabled && policy.worktreeVerified && policy.active ? 'enabled' : 'disabled' : fileServiceAvailability,
        policy ? 'pre-operation' : 'none', 'main/engines/acp.ts#runAcp/fs/read_text_file',
        policy ? ['Regular files in the verified worktree only; concurrent filesystem namespace changes are not fully isolated.'] :
          ['Host executes the requested read without evidence of a worktree boundary.'], 'host', 'both',
        { enforcementAuthority: policy ? 'host' : 'none' }),
      route('fileWriteCapability', 'acp.fs.write_text_file', 'host-controlled', 'host',
        policy && !policy.writeHandlerEnabled ? 'disabled' : fileServiceAvailability,
        policy && !policy.writeHandlerEnabled ? 'pre-operation' : 'none', 'main/engines/acp.ts#runAcp/fs/write_text_file',
        policy && !policy.writeHandlerEnabled ? ['Restricted handler rejects before any file write. External tools remain separate.'] :
          ['No effective host authorization demonstrated.'], 'host', 'both',
        { enforcementAuthority: policy && !policy.writeHandlerEnabled ? 'host' : 'none' }),
      route('fileReadCapability', 'acp.fs.read_file', 'unsupported', 'none', 'disabled', 'none',
        'main/engines/acp.ts#runAcp/onRequest', ['No such request handler.'], 'host', 'both', { enforcementAuthority: 'host' }),
      route('fileWriteCapability', 'acp.fs.write_file', 'unsupported', 'none', 'disabled', 'none',
        'main/engines/acp.ts#runAcp/onRequest', ['No such request handler.'], 'host', 'both', { enforcementAuthority: 'host' }),
      own('fileReadCapability', 'read'),
      own('fileWriteCapability', 'write'),
      own('externalToolControl', 'shell'),
      own('externalToolControl', 'tools'),
      route('externalToolControl', 'acp.external-mcp', 'runtime-controlled', 'runtime', policy ? 'disabled' : mcpAvailability(config), 'none',
        'main/engines/acp.ts#mcpServerList', [policy ? 'Restricted host does not forward user-configured MCP servers. Runtime-owned MCP remains unverified.' :
          'External MCP servers are supplied directly to the agent.'], 'runtime', 'both',
        { enforcementAuthority: policy ? 'host' : 'none' }),
      route('hostApprovalCapability', 'acp.session.request_permission', 'host-controlled', 'host', policy && !policy.active ? 'disabled' : 'enabled', 'pre-operation',
        'main/engines/acp.ts#runAcp/session/request_permission; shared/acp-registry.ts#AcpLibrary',
        ['Host controls its protocol response only; external Runtime controls compliance.']),
      route('externalToolControl', 'acp.terminal', 'unsupported', 'none', 'disabled', 'none',
        'main/engines/acp.ts#connect', ['Host terminal API is not provided; OpenCode may have its own shell.'], 'host', 'both',
        { enforcementAuthority: 'host' }),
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

export class CodexRuntimeAdapter implements RuntimeAdapter {
  readonly runtimeId = 'codex-app-server'
  readonly runtimeType = 'app-server'
  readonly profile = 'managed'

  configuration(observation?: RuntimeObservation): HostConfiguration {
    return { ...configuration(observation), ...(observation?.codex ? { codex: observation.codex } : {}) }
  }

  protocolReport(): null { return null }

  routes(config: HostConfiguration): readonly RouteDefinition[] {
    const external = { operationOrigin: 'external-runtime' } as const
    return [
      route('fileReadCapability', 'codex.sandbox.read', 'runtime-controlled', 'runtime',
        config.codex?.threadReadOnly ? 'enabled' : 'unknown', 'runtime-policy', 'main/engines/codex.ts', [], 'runtime', 'both', external),
      route('fileWriteCapability', 'codex.host.Edit', 'host-controlled', 'host',
        toolAvailability(config, 'Edit'), 'pre-operation', 'main/tools/fs.ts', ['Workspace only. Each edit requires confirmation.'], 'host', 'execution', external),
      route('hostApprovalCapability', 'codex.host.approval', 'host-controlled', 'host',
        toolAvailability(config, 'Edit'), 'pre-operation', 'main/omniharness/governance/executionGovernance.ts', [], 'host', 'execution', external),
      route('eventReportingCapability', 'codex.turn.events', 'runtime-controlled', 'runtime',
        config.codex?.threadReadOnly ? 'enabled' : 'unknown', 'post-observation', 'main/engines/codex.ts', [], 'runtime', 'both', external)
    ]
  }
}

export class ClaudeRuntimeAdapter implements RuntimeAdapter {
  readonly runtimeId = 'claude-agent-sdk'
  readonly runtimeType = 'agent-sdk'
  readonly profile = 'managed'

  configuration(observation?: RuntimeObservation): HostConfiguration {
    return { ...configuration(observation), ...(observation?.claude ? { claude: observation.claude } : {}) }
  }

  protocolReport(): null { return null }

  routes(config: HostConfiguration): readonly RouteDefinition[] {
    const external = { operationOrigin: 'external-runtime' } as const
    return [
      route('fileReadCapability', 'claude.host.read', 'host-controlled', 'host',
        config.claude?.hostToolsOnly ? 'enabled' : 'unknown', 'pre-operation', 'main/engines/claudeGoverned.ts',
        ['Host reads during governed turns.'], 'host', 'both', external),
      route('fileWriteCapability', 'claude.host.Edit', 'host-controlled', 'host',
        toolAvailability(config, 'Edit'), 'pre-operation', 'main/tools/fs.ts',
        ['Workspace only. Each edit requires confirmation.'], 'host', 'execution', external),
      route('hostApprovalCapability', 'claude.host.approval', 'host-controlled', 'host',
        toolAvailability(config, 'Edit'), 'pre-operation', 'main/omniharness/governance/executionGovernance.ts', [], 'host', 'execution', external)
    ]
  }
}
