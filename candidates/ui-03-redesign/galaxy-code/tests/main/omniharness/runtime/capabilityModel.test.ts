import { describe, expect, it } from 'vitest'
import type { CapabilityEvidence } from '@shared/omniharness'
import { fingerprint, freezeSnapshot, readAcpLaunchPermissions, sanitizeProtocolReport, verificationFor } from '../../../../src/main/omniharness/runtime/capabilityModel'

const evidence: CapabilityEvidence = {
  id: 'test', runtimeId: 'opencode-acp', type: 'protocol-report',
  scope: 'acp.session.load', reference: 'initialize', outcome: 'verified',
  observedAt: '2026-12-22T00:00:00.000Z', configurationFingerprint: 'config'
}

const verify = (entries: CapabilityEvidence[]) =>
  verificationFor('opencode-acp', 'acp.session.load', 'config', entries)

describe('capability model', () => {
  it('canonicalizes configuration keys and preserves array order', () => {
    expect(fingerprint({ a: true, b: [1, 2] })).toBe(fingerprint({ b: [1, 2], a: true }))
    expect(fingerprint([1, 2])).not.toBe(fingerprint([2, 1]))
  })

  it('deeply freezes nested records and arrays', () => {
    const snapshot = freezeSnapshot({ routes: [{ limitations: ['scope'] }] })
    expect(Object.isFrozen(snapshot.routes[0].limitations)).toBe(true)
    expect(() => snapshot.routes[0].limitations.push('changed')).toThrow()
  })

  it('keeps only known protocol booleans, without credentials or arbitrary text', () => {
    expect(sanitizeProtocolReport({
      loadSession: true, apiKey: 'fake-key',
      mcpCapabilities: { http: 'true', sse: false, token: 'fake-token' }
    })).toEqual({
      loadSession: true, mcpHttp: null, mcpSse: false,
      promptImage: null, promptEmbeddedContext: null, reportedAgentVersion: null, sessionOptionsFingerprint: null
    })
  })

  it('extracts known launch permission values without retaining arbitrary configuration', () => {
    expect(readAcpLaunchPermissions('{"permission":{"edit":"ask","bash":"allow","webfetch":"fake-secret"},"key":"fake-secret"}'))
      .toEqual({ edit: 'ask', bash: 'allow', webfetch: null })
    expect(readAcpLaunchPermissions('invalid')).toEqual({ edit: null, bash: null, webfetch: null })
  })

  it('never verifies a capability from a protocol claim or host configuration alone', () => {
    expect(verify([evidence, { ...evidence, type: 'host-config' }])).toBe('unverified')
    expect(verify([{ ...evidence, type: 'source' }])).toBe('source-reviewed')
  })

  it('requires matching scope, runtime and configuration for test evidence', () => {
    const fixture = { ...evidence, type: 'fixture-test' as const }
    expect(verify([fixture])).toBe('fixture-tested')
    expect(verify([{ ...fixture, runtimeId: 'galaxy-native' }])).toBe('unverified')
    expect(verify([{ ...fixture, scope: 'acp.session.new' }])).toBe('unverified')
    expect(verify([{ ...fixture, configurationFingerprint: 'old' }])).toBe('unverified')
  })

  it('preserves live evidence and surfaces failed tests', () => {
    const fixture = { ...evidence, type: 'fixture-test' as const }
    const live = { ...evidence, type: 'live-test' as const }
    expect(verify([fixture, live, fixture])).toBe('live-tested')
    expect(verify([live, { ...live, outcome: 'failed' }, fixture])).toBe('unverified')
    expect(verify([live, { ...fixture, outcome: 'failed' }])).toBe('unverified')
  })
})
