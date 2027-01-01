import { describe, expect, it } from 'vitest'
import { CapabilityRegistry } from '../../../../src/main/omniharness/runtime/capabilityRegistry'
import type { RuntimeObservation } from '../../../../src/main/omniharness/runtime/runtimeAdapter'

function observation(): RuntimeObservation {
  return {
    session: {
      agentId: 'main', subagentType: 'general',
      chat: { workspace: 'local', worktree: null } as RuntimeObservation['session']['chat'],
      doc: { items: [], engine: {} }
    },
    turn: { permissionMode: 'ask' },
    cwd: '/test/workspace',
    tools: [{ name: 'Edit', kind: 'edit' }]
  }
}

describe('CapabilityRegistry', () => {
  it('registers independent baseline runtimes and preserves unknown routes', () => {
    const registry = new CapabilityRegistry()
    const native = registry.observe('galaxy-native')
    const acp = registry.observe('opencode-acp')
    expect(native).toMatchObject({ runtimeType: 'native', profile: 'managed', policyStatus: 'baseline' })
    expect(acp).toMatchObject({ runtimeType: 'acp', profile: 'restricted', policyStatus: 'baseline' })
    expect(native.configurationFingerprint).not.toBe(acp.configurationFingerprint)
    expect(registry.findRoute(native.capabilitySnapshotId, 'acp.fs.write_text_file')).toBeUndefined()
    expect(registry.findRoute(acp.capabilitySnapshotId, 'unlisted')).toBeUndefined()
    expect(registry.latest('galaxy-native')).toBe(native)
    expect(registry.history('opencode-acp')).toEqual([acp])
    expect(() => registry.observe('unknown' as 'galaxy-native')).toThrow('Unknown')
  })

  it('creates new snapshots for configuration, workspace binding and policy changes without time-only churn', () => {
    const registry = new CapabilityRegistry()
    const input = observation()
    const first = registry.observe('galaxy-native', input)
    expect(registry.observe('galaxy-native', observation())).toBe(first)
    const second = registry.observe('galaxy-native', { ...input, turn: { permissionMode: 'full' } })
    const third = registry.observe('galaxy-native', { ...input, cwd: '/test/other' })
    const fourth = registry.observe('galaxy-native', input, 'future-policy-v2')
    const fifth = registry.observe('galaxy-native', input)
    expect(new Set([first, second, third, fourth, fifth].map((s) => s.capabilitySnapshotId)).size).toBe(5)
    expect(first.configurationFingerprint).toBe(fifth.configurationFingerprint)
    expect(registry.history('galaxy-native')).toHaveLength(5)
  })

  it('keeps prior snapshots and evidence immutable after configuration changes', () => {
    const registry = new CapabilityRegistry()
    const input = observation()
    const first = registry.observe('galaxy-native', input)
    const saved = JSON.stringify(first)
    input.session.doc.engine.sessionAllow = ['edit']
    const second = registry.observe('galaxy-native', input)
    expect(second.hostConfiguration.sessionAllowCount).toBe(1)
    expect(JSON.stringify(registry.getSnapshot(first.capabilitySnapshotId))).toBe(saved)
    expect(Object.isFrozen(first.hostConfiguration.tools)).toBe(true)
    expect(Object.isFrozen(first.fileWriteCapability[0].limitations)).toBe(true)
    expect(Object.isFrozen(first.evidence[0])).toBe(true)
    expect(Object.isFrozen(registry.history('galaxy-native'))).toBe(true)
    input.session.doc.engine.sessionAllow = ['edit-outside']
    const third = registry.observe('galaxy-native', input)
    expect(third.hostConfiguration.sessionAllowCount).toBe(second.hostConfiguration.sessionAllowCount)
    expect(third.configurationFingerprint).not.toBe(second.configurationFingerprint)
  })

  it('does not promote initialize reports or host configurations to verified behavior', () => {
    const registry = new CapabilityRegistry()
    const acp = registry.observe('opencode-acp', { ...observation(), protocolCapabilities: {
      loadSession: true, mcpCapabilities: { http: true }, apiKey: 'fake-protocol-secret'
    } })
    expect(acp.protocolReport?.loadSession).toBe(true)
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.session.load')?.verification).toBe('unverified')
    expect(acp.evidence.some((entry) => entry.type === 'protocol-report')).toBe(true)
    expect(JSON.stringify(acp)).not.toContain('fake-protocol-secret')
    expect(acp.policyStatus).toBe('baseline')
  })

  it('versions ACP configuration and reports without treating a client declaration as handler enforcement', () => {
    const registry = new CapabilityRegistry()
    const input: RuntimeObservation = {
      ...observation(), protocolCapabilities: { loadSession: true },
      acp: {
        connected: true, sessionEstablished: true, launchPermissionMode: 'ask',
        launchPermissions: { edit: 'ask', bash: 'ask', webfetch: 'allow' },
        readTextFile: true, writeTextFile: true, terminal: false, bridgeTransport: 'http', connectionId: 'fixture'
      }
    }
    const first = registry.observe('opencode-acp', input)
    const changed = registry.observe('opencode-acp', {
      ...input, acp: { ...input.acp!, writeTextFile: false }
    })
    const reportChanged = registry.observe('opencode-acp', { ...input, protocolCapabilities: { loadSession: false } })
    expect(changed.capabilitySnapshotId).not.toBe(first.capabilitySnapshotId)
    expect(reportChanged.capabilitySnapshotId).not.toBe(first.capabilitySnapshotId)
    expect(registry.findRoute(changed.capabilitySnapshotId, 'acp.fs.write_text_file')).toMatchObject({
      availability: 'enabled', enforcement: 'none'
    })
    expect(registry.findRoute(reportChanged.capabilitySnapshotId, 'acp.session.load')?.verification).toBe('unverified')
    expect(first.hostConfiguration.acp?.writeTextFile).toBe(true)
  })

  it('binds tests to one runtime, route and configuration and preserves previous evidence', () => {
    const registry = new CapabilityRegistry()
    const input = observation()
    const first = registry.observe('opencode-acp', input)
    const native = registry.observe('galaxy-native', input)
    const evidence = {
      runtimeId: 'opencode-acp' as const, snapshotId: first.capabilitySnapshotId, route: 'acp.session.load',
      type: 'fixture-test' as const, outcome: 'verified' as const, reference: 'fixture/session-load'
    }
    expect(() => registry.recordTestEvidence({ ...evidence, runtimeId: 'galaxy-native' })).toThrow()
    expect(() => registry.recordTestEvidence({ ...evidence, route: 'unknown' })).toThrow()
    const tested = registry.recordTestEvidence(evidence)
    expect(tested.capabilitySnapshotId).not.toBe(first.capabilitySnapshotId)
    expect(registry.findRoute(tested.capabilitySnapshotId, evidence.route)?.verification).toBe('fixture-tested')
    expect(registry.findRoute(first.capabilitySnapshotId, evidence.route)?.verification).toBe('unverified')
    expect(registry.latest('galaxy-native')).toBe(native)
    const changed = registry.observe('opencode-acp', { ...input, turn: { permissionMode: 'full' } })
    expect(registry.findRoute(changed.capabilitySnapshotId, evidence.route)?.verification).toBe('unverified')
    expect(() => registry.recordTestEvidence(evidence)).toThrow()
  })

  it('versions actual restricted handler, catalog and worktree binding independently of claims', () => {
    const registry = new CapabilityRegistry()
    const baseline = registry.observe('opencode-acp')
    const input = observation()
    const initial: RuntimeObservation = {
      ...input,
      session: { ...input.session, chat: { ...input.session.chat, id: 'task', workspace: 'worktree',
        worktree: { path: input.cwd, branch: 'fixture', baseBranch: 'main', restricted: {
          workspaceId: 'binding', taskId: 'task', projectId: 'project', runtimeId: 'opencode-acp',
          repoRoot: '/test/source', baseCommit: 'fixture', createdAt: 'fixture', rootDevice: '1', rootInode: '1'
        } } } },
      tools: [{ name: 'Ask', kind: 'ask' }, { name: 'TodoWrite', kind: 'task' }],
      acp: {
        connected: true, sessionEstablished: true, launchPermissionMode: 'ask',
        launchPermissions: { edit: 'ask', bash: 'ask', webfetch: 'allow' },
        readTextFile: true, writeTextFile: false, terminal: false, bridgeTransport: 'http', connectionId: 'fixture',
        restrictedPolicy: { readHandlerEnabled: true, writeHandlerEnabled: false,
          bridgeAllowlist: ['Ask', 'TodoWrite'], workspaceId: 'binding', worktreeVerified: true, active: true }
      }
    }
    const active = registry.observe('opencode-acp', initial)
    expect(active.policyStatus).toBe('restricted')
    expect(registry.findRoute(active.capabilitySnapshotId, 'workspace.worktree-cwd')?.availability).toBe('enabled')
    expect(registry.findRoute(active.capabilitySnapshotId, 'acp.fs.write_text_file')).toMatchObject({
      classification: 'unsupported', enforcementAuthority: 'host', executionOwner: 'host', availability: 'disabled'
    })
    expect(registry.findRoute(active.capabilitySnapshotId, 'acp.bridge.ask')).toMatchObject({
      availability: 'enabled', enforcementAuthority: 'host', enforcement: 'pre-operation'
    })
    const policy = initial.acp!.restrictedPolicy!
    const changed = registry.observe('opencode-acp', { ...initial, acp: { ...initial.acp!, restrictedPolicy: {
      ...policy, bridgeAllowlist: ['Ask'], readHandlerEnabled: false
    } } })
    expect(changed.capabilitySnapshotId).not.toBe(active.capabilitySnapshotId)
    expect(registry.findRoute(changed.capabilitySnapshotId, 'acp.bridge.todowrite')?.availability).toBe('disabled')
    expect(registry.findRoute(changed.capabilitySnapshotId, 'acp.fs.read_text_file')?.availability).toBe('disabled')
    const invalid = registry.observe('opencode-acp', { ...initial, acp: { ...initial.acp!, restrictedPolicy: {
      ...policy, workspaceId: 'other'
    } } })
    expect(invalid.hostConfiguration.worktreeBound).toBe(false)
    expect(registry.findRoute(invalid.capabilitySnapshotId, 'workspace.worktree-cwd')?.availability).toBe('disabled')
    expect(baseline.policyStatus).toBe('baseline')
    expect(active.hostConfiguration.acp?.restrictedPolicy?.bridgeAllowlist).toEqual(['Ask', 'TodoWrite'])
    const external = registry.recordTestEvidence({ runtimeId: 'opencode-acp', snapshotId: invalid.capabilitySnapshotId,
      route: 'acp.external.write', type: 'fixture-test', reference: 'synthetic-peer', outcome: 'verified' })
    expect(registry.findRoute(external.capabilitySnapshotId, 'acp.external.write')).toMatchObject({
      classification: 'runtime-controlled', verification: 'unverified'
    })
  })

  it('records failed evidence without silently keeping a verified label', () => {
    const registry = new CapabilityRegistry()
    const snapshot = registry.observe('galaxy-native', observation())
    const evidence = {
      runtimeId: 'galaxy-native' as const, snapshotId: snapshot.capabilitySnapshotId, route: 'native.tool.edit',
      type: 'fixture-test' as const, reference: 'fixture/edit'
    }
    const passed = registry.recordTestEvidence({ ...evidence, outcome: 'verified' })
    const failed = registry.recordTestEvidence({ ...evidence, snapshotId: passed.capabilitySnapshotId, outcome: 'failed' })
    expect(registry.findRoute(passed.capabilitySnapshotId, evidence.route)?.verification).toBe('fixture-tested')
    expect(registry.findRoute(failed.capabilitySnapshotId, evidence.route)?.verification).toBe('unverified')
  })
})
