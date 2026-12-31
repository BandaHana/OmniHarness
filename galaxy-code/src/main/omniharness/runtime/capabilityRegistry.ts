import { join } from 'node:path'
import { store } from '../../store'
import { CapabilityRepository } from './capabilityRepository'
import { randomUUID } from 'node:crypto'
import type {
  CapabilityEvidence, CapabilityRoute, CapabilityRoutes, CapabilitySnapshot, HostConfiguration,
  ProtocolReport, RuntimeId
} from '@shared/omniharness'
import { fingerprint, freezeSnapshot, verificationFor } from './capabilityModel'
import { ClaudeRuntimeAdapter, CodexRuntimeAdapter, NativeRuntimeAdapter, OpenCodeAcpAdapter, type RuntimeAdapter, type RuntimeObservation } from './runtimeAdapter'

const IMPLEMENTATION_VERSION = 'galaxy-code@47344ad9096980f50543dabc753f827c2ba9a0d3+omniharness-b4'
const BASELINE_POLICY = 'galaxy-upstream-baseline-v1'
const ROUTE_GROUPS: readonly (keyof CapabilityRoutes)[] = [
  'fileReadCapability', 'fileWriteCapability', 'hostApprovalCapability', 'externalToolControl',
  'eventReportingCapability', 'sessionResumeCapability', 'workspaceIsolationCapability'
]

interface TestEvidenceInput {
  readonly runtimeId: RuntimeId
  readonly snapshotId: string
  readonly route: string
  readonly type: 'fixture-test' | 'live-test'
  /** Trusted test identifier or repository reference, never a log or request payload. */
  readonly reference: string
  readonly outcome: 'verified' | 'failed' | 'unverified'
}

interface SnapshotConfiguration {
  readonly policyVersion: string
  readonly hostConfiguration: HostConfiguration
  readonly protocolReport: ProtocolReport | null
}

/** Process-local, append-only history. Each snapshot describes the observed configuration at its creation. */
export class CapabilityRegistry {
  private readonly adapters: ReadonlyMap<RuntimeId, RuntimeAdapter> = new Map<RuntimeId, RuntimeAdapter>([
    ['galaxy-native', new NativeRuntimeAdapter()],
    ['opencode-acp', new OpenCodeAcpAdapter()],
    ['codex-app-server', new CodexRuntimeAdapter()],
    ['claude-agent-sdk', new ClaudeRuntimeAdapter()]
  ])
  private readonly snapshots = new Map<string, CapabilitySnapshot>()
  private readonly current = new Map<RuntimeId, CapabilitySnapshot>()
  private readonly tests = new Map<string, CapabilityEvidence[]>()
  private readonly signatures = new Map<RuntimeId, string>()

  constructor(private readonly archive?: CapabilityRepository) {}

  async persist(snapshot: CapabilitySnapshot): Promise<void> {
    if (!this.archive) throw new Error('Capability archive unavailable.')
    await this.archive.save(snapshot)
  }

  async historical(id: string): Promise<CapabilitySnapshot> {
    if (!this.archive) throw new Error('Capability archive unavailable.')
    return this.archive.get(id)
  }

  observe(runtimeId: RuntimeId, observation?: RuntimeObservation, policyVersion = observation?.acp?.restrictedPolicy ? 'restricted-acp-v1' : BASELINE_POLICY): CapabilitySnapshot {
    const adapter = this.adapter(runtimeId)
    return this.create(adapter, {
      policyVersion,
      hostConfiguration: adapter.configuration(observation),
      protocolReport: adapter.protocolReport(observation)
    })
  }

  latest(runtimeId: RuntimeId): CapabilitySnapshot | undefined {
    return this.current.get(runtimeId)
  }

  getSnapshot(snapshotId: string): CapabilitySnapshot | undefined {
    return this.snapshots.get(snapshotId)
  }

  history(runtimeId: RuntimeId): readonly CapabilitySnapshot[] {
    return Object.freeze([...this.snapshots.values()].filter((snapshot) => snapshot.runtimeId === runtimeId))
  }

  /** Unknown routes return undefined; callers cannot infer permission from an unlisted route. */
  findRoute(snapshotId: string, route: string): CapabilityRoute | undefined {
    const snapshot = this.getSnapshot(snapshotId)
    if (!snapshot) return undefined
    return ROUTE_GROUPS.flatMap((group) => snapshot[group]).find((entry) => entry.route === route)
  }

  recordTestEvidence(input: TestEvidenceInput): CapabilitySnapshot {
    const current = this.latest(input.runtimeId)
    if (!current || current.capabilitySnapshotId !== input.snapshotId || !this.findRoute(input.snapshotId, input.route)) {
      throw new Error('Evidence must refer to a known route in the current snapshot of the specified runtime')
    }
    if (input.type !== 'fixture-test' && input.type !== 'live-test') throw new Error('Expected test evidence')
    if (!['verified', 'failed', 'unverified'].includes(input.outcome)) throw new Error('Unknown test outcome')
    const evidence: CapabilityEvidence = {
      id: randomUUID(), runtimeId: input.runtimeId, type: input.type, reference: input.reference,
      scope: input.route, outcome: input.outcome, observedAt: new Date().toISOString(),
      configurationFingerprint: current.configurationFingerprint
    }
    const entries = this.tests.get(current.configurationFingerprint) ?? []
    this.tests.set(current.configurationFingerprint, [...entries, freezeSnapshot(evidence)])
    return this.create(this.adapter(input.runtimeId), {
      policyVersion: current.policyVersion, hostConfiguration: current.hostConfiguration, protocolReport: current.protocolReport
    })
  }

  private adapter(runtimeId: RuntimeId): RuntimeAdapter {
    const adapter = this.adapters.get(runtimeId)
    if (!adapter) throw new Error('Unknown OmniHarness runtime')
    return adapter
  }

  private create(adapter: RuntimeAdapter, config: SnapshotConfiguration): CapabilitySnapshot {
    const { runtimeId, runtimeType, profile } = adapter
    const configurationFingerprint = fingerprint({ runtimeId, implementationVersion: IMPLEMENTATION_VERSION, ...config })
    const testEvidence = this.tests.get(configurationFingerprint) ?? []
    const signature = fingerprint({ configurationFingerprint, testEvidence })
    const prior = this.current.get(runtimeId)
    if (prior && this.signatures.get(runtimeId) === signature) return prior

    const observedAt = new Date().toISOString()
    const evidence: CapabilityEvidence[] = [...testEvidence]
    const groups: Record<keyof CapabilityRoutes, CapabilityRoute[]> = {
      fileReadCapability: [], fileWriteCapability: [], hostApprovalCapability: [], externalToolControl: [],
      eventReportingCapability: [], sessionResumeCapability: [], workspaceIsolationCapability: []
    }
    for (const definition of adapter.routes(config.hostConfiguration)) {
      const { group, source, ...route } = definition
      if (source) {
        evidence.push({
          id: randomUUID(), runtimeId, type: 'source', reference: source,
          scope: route.route, observedAt, outcome: 'verified'
        })
      }
      if (config.hostConfiguration.permissionMode !== null) {
        evidence.push({
          id: randomUUID(), runtimeId, type: 'host-config', reference: 'hostConfiguration',
          scope: route.route, observedAt, outcome: 'unverified', configurationFingerprint
        })
      }
      if (route.route === 'acp.session.load' && config.protocolReport && config.protocolReport.loadSession !== null) {
        evidence.push({
          id: randomUUID(), runtimeId, type: 'protocol-report', reference: 'initialize.agentCapabilities.loadSession',
          scope: route.route, observedAt, outcome: 'unverified', configurationFingerprint
        })
      }
      groups[group].push({
        ...route,
        verification: verificationFor(runtimeId, route.route, configurationFingerprint, evidence),
        evidenceIds: evidence.filter((entry) => entry.scope === route.route).map((entry) => entry.id)
      })
    }
    const snapshot: CapabilitySnapshot = freezeSnapshot({
      runtimeId, runtimeType, profile,
      policyStatus: config.hostConfiguration.acp?.restrictedPolicy ? 'restricted' : 'baseline',
      capabilitySnapshotId: randomUUID(),
      implementationVersion: IMPLEMENTATION_VERSION, configurationFingerprint, observedAt,
      ...config, ...groups, evidence
    })
    if (this.archive) void this.archive.save(snapshot).catch((err) => console.error('Capability archive write failed', err))
    this.snapshots.set(snapshot.capabilitySnapshotId, snapshot)
    this.current.set(runtimeId, snapshot)
    this.signatures.set(runtimeId, signature)
    return snapshot
  }
}

export const runtimeCapabilityRegistry = new CapabilityRegistry(new CapabilityRepository(() => join(store.dataDir, 'omniharness', 'capabilities')))

/** Passive observation must not interrupt the existing engine if capture fails. */
export function observeRuntimeCapabilities(runtimeId: RuntimeId, observation: RuntimeObservation): void {
  try {
    runtimeCapabilityRegistry.observe(runtimeId, observation)
  } catch {
    console.warn('Could not capture OmniHarness runtime capabilities')
  }
}
