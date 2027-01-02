import type { AgentMode, PermissionMode, WorkspaceMode } from './types'

export const RUNTIME_TYPES = {
  'galaxy-native': 'native',
  'opencode-acp': 'acp',
  'codex-app-server': 'app-server',
  'claude-agent-sdk': 'agent-sdk'
} as const
export type RuntimeId = keyof typeof RUNTIME_TYPES
export type RuntimeType = typeof RUNTIME_TYPES[RuntimeId]
export const RUNTIME_IDS = Object.keys(RUNTIME_TYPES) as RuntimeId[]

export function isHostEditRuntime(id: RuntimeId | null | undefined): id is 'codex-app-server' | 'claude-agent-sdk' {
  return id === 'codex-app-server' || id === 'claude-agent-sdk'
}

export type RuntimeValidationState = 'verified' | 'partially-verified' | 'unverified'

export interface RuntimeUiMeta {
  readonly runtimeId: RuntimeId
  readonly displayName: string
  readonly validationState: RuntimeValidationState
  readonly experimental: boolean
  readonly requiresRiskConfirmation: boolean
}

export const RUNTIME_UI_META: Record<RuntimeId, RuntimeUiMeta> = {
  'galaxy-native': {
    runtimeId: 'galaxy-native',
    displayName: 'Galaxy Native',
    validationState: 'partially-verified',
    experimental: false,
    requiresRiskConfirmation: false
  },
  'opencode-acp': {
    runtimeId: 'opencode-acp',
    displayName: 'OpenCode Restricted ACP',
    validationState: 'partially-verified',
    experimental: false,
    requiresRiskConfirmation: false
  },
  'codex-app-server': {
    runtimeId: 'codex-app-server',
    displayName: 'Codex App Server',
    validationState: 'partially-verified',
    experimental: false,
    requiresRiskConfirmation: false
  },
  'claude-agent-sdk': {
    runtimeId: 'claude-agent-sdk',
    displayName: 'Claude Agent SDK',
    validationState: 'unverified',
    experimental: true,
    requiresRiskConfirmation: true
  }
}

export function isUnverifiedExperimentalRuntime(id: RuntimeId | null | undefined): id is 'claude-agent-sdk' {
  return !!id && RUNTIME_UI_META[id]?.requiresRiskConfirmation === true
}
export type CapabilityClass = 'host-controlled' | 'runtime-controlled' | 'restricted' | 'unsupported'
export type Verification = 'source-reviewed' | 'fixture-tested' | 'live-tested' | 'unverified'
export type OperationOrigin = 'user' | 'native-agent' | 'external-runtime' | 'system'
export type ExecutionOwner = 'host' | 'runtime' | 'external-process' | 'operating-system'
export type EnforcementAuthority = 'host' | 'runtime' | 'operating-system' | 'none'

export interface CapabilityEvidence {
  readonly id: string
  readonly runtimeId: RuntimeId
  readonly type: 'source' | 'host-config' | 'protocol-report' | 'fixture-test' | 'live-test'
  readonly reference: string
  readonly observedAt: string
  readonly scope: string
  readonly outcome: 'verified' | 'failed' | 'unverified'
  readonly configurationFingerprint?: string
}

export interface CapabilityRoute {
  readonly route: string
  readonly classification: CapabilityClass
  readonly operationOrigin: OperationOrigin
  readonly executionOwner: ExecutionOwner
  readonly enforcementAuthority: EnforcementAuthority
  /** Legacy B1 fields. Use the independent dimensions for new consumers. */
  readonly controller: 'host' | 'runtime' | 'none'
  readonly executor: 'host' | 'runtime' | 'none'
  readonly availability: 'enabled' | 'disabled' | 'unknown'
  readonly phase: 'analysis' | 'execution' | 'both'
  readonly enforcement: 'pre-operation' | 'runtime-policy' | 'post-observation' | 'none'
  readonly verification: Verification
  readonly evidenceIds: readonly string[]
  readonly limitations: readonly string[]
}

export interface CapabilityRoutes {
  readonly fileReadCapability: readonly CapabilityRoute[]
  readonly fileWriteCapability: readonly CapabilityRoute[]
  readonly hostApprovalCapability: readonly CapabilityRoute[]
  readonly externalToolControl: readonly CapabilityRoute[]
  readonly eventReportingCapability: readonly CapabilityRoute[]
  readonly sessionResumeCapability: readonly CapabilityRoute[]
  readonly workspaceIsolationCapability: readonly CapabilityRoute[]
}

/** Allowlisted host observations. No environment, MCP parameters or session tokens. */
export interface HostConfiguration {
  readonly permissionMode: PermissionMode | null
  readonly agentMode: AgentMode | 'build' | null
  readonly agentRole: 'main' | 'explore' | 'general' | null
  readonly workspaceMode: WorkspaceMode | null
  readonly workspaceBindingId: string | null
  readonly sessionBindingId: string | null
  readonly worktreeBound: boolean | null
  readonly sessionAllowCount: number | null
  readonly sessionAllowFingerprint: string | null
  readonly tools: readonly string[] | null
  readonly externalMcpCount: number | null
  readonly externalMcpFingerprint: string | null
  readonly codex?: { readonly threadReadOnly: boolean }
  readonly claude?: { readonly hostToolsOnly: boolean }
  readonly acp: {
    readonly connected: boolean
    readonly sessionEstablished: boolean
    readonly launchPermissionMode: PermissionMode
    readonly launchPermissions: AcpLaunchPermissions
    /** Host declarations sent in initialize; these do not disable an existing request handler. */
    readonly readTextFile: boolean
    readonly writeTextFile: boolean
    readonly terminal: boolean
    readonly bridgeTransport: 'http' | 'stdio' | null
    readonly connectionId: string
    readonly restrictedPolicy?: RestrictedPolicyObservation
  } | null
}

export interface RestrictedPolicyObservation {
  readonly readHandlerEnabled: boolean
  readonly writeHandlerEnabled: boolean
  readonly bridgeAllowlist: readonly string[]
  readonly workspaceId: string
  readonly worktreeVerified: boolean
  readonly active: boolean
  readonly taskPermission?: 'read-only' | 'controlled-edit'
  readonly hostEditOnly?: boolean
}

export interface AcpLaunchPermissions {
  readonly edit: 'ask' | 'allow' | 'deny' | null
  readonly bash: 'ask' | 'allow' | 'deny' | null
  readonly webfetch: 'ask' | 'allow' | 'deny' | null
}

/** Claims reported in initialize, with unknown represented by null. */
export interface ProtocolReport {
  readonly loadSession: boolean | null
  readonly mcpHttp: boolean | null
  readonly mcpSse: boolean | null
  readonly promptImage: boolean | null
  readonly promptEmbeddedContext: boolean | null
  readonly reportedAgentVersion: string | null
  readonly sessionOptionsFingerprint: string | null
}

export interface RuntimeCapability extends CapabilityRoutes {
  readonly runtimeId: RuntimeId
  readonly runtimeType: RuntimeType
  readonly profile: 'managed' | 'restricted'
  readonly policyStatus: 'baseline' | 'restricted'
  readonly capabilitySnapshotId: string
  readonly policyVersion: string
  readonly implementationVersion: string
  readonly configurationFingerprint: string
  readonly observedAt: string
  readonly evidence: readonly CapabilityEvidence[]
}

export interface CapabilitySnapshot extends RuntimeCapability {
  readonly hostConfiguration: HostConfiguration
  readonly protocolReport: ProtocolReport | null
}
