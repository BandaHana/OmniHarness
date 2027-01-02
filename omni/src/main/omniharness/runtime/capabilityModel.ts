import { createHash, createHmac, randomBytes } from 'node:crypto'
import type { AcpLaunchPermissions, CapabilityEvidence, CapabilityRoute, ProtocolReport, Verification } from '@shared/omniharness'

const observationKey = randomBytes(32)

/** Snapshots contain plain, registry-owned data only. */
export function freezeSnapshot<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === 'object') freezeSnapshot(child)
  }
  return Object.freeze(value)
}

/** Canonical JSON for the allowlisted data used by the registry. */
export function fingerprint(value: unknown): string {
  const json = JSON.stringify(value, (_key, entry) => {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      return Object.fromEntries(Object.keys(entry).sort().map((key) => [key, entry[key]]))
    }
    return entry
  })
  return createHash('sha256').update(json).digest('hex')
}

/** HMAC-SHA256 equality token for canonicalized allowlisted data using the caller-provided key. */
export function keyedFingerprint(value: unknown, key: Buffer): string {
  return createHmac('sha256', key).update(fingerprint(value)).digest('hex')
}

/** Process-local equality token for workspace, session and catalog data that must not be stored verbatim. */
export function opaqueFingerprint(value: unknown): string {
  return keyedFingerprint(value, observationKey)
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function reportedBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function sanitizeProtocolReport(input: unknown, agentVersion?: unknown, optionsFingerprint?: string): ProtocolReport {
  const report = record(input)
  const mcp = record(report.mcpCapabilities)
  const prompt = record(report.promptCapabilities)
  return {
    loadSession: reportedBoolean(report.loadSession),
    mcpHttp: reportedBoolean(mcp.http),
    mcpSse: reportedBoolean(mcp.sse),
    promptImage: reportedBoolean(prompt.image),
    promptEmbeddedContext: reportedBoolean(prompt.embeddedContext),
    reportedAgentVersion: typeof agentVersion === 'string' && /^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(agentVersion) ? agentVersion : null,
    sessionOptionsFingerprint: optionsFingerprint ?? null
  }
}

/** Read only the known permission values from the actual OpenCode launch configuration. */
export function readAcpLaunchPermissions(input: string | undefined): AcpLaunchPermissions {
  let permissions: Record<string, unknown> = {}
  try {
    const config = record(JSON.parse(input ?? '{}'))
    permissions = { ...record(config.permission) }
    if (Array.isArray(config.permissions)) {
      for (const entry of config.permissions) {
        const rule = record(entry)
        if (rule.resource !== '*') continue
        if (rule.action === 'edit') permissions.edit = rule.effect
        if (rule.action === 'shell') permissions.bash = rule.effect
        if (rule.action === 'webfetch') permissions.webfetch = rule.effect
      }
    }
  } catch {
    // Missing or malformed configuration leaves each policy value unknown.
  }
  const parse = (value: unknown) => value === 'ask' || value === 'allow' || value === 'deny' ? value : null
  return { edit: parse(permissions.edit), bash: parse(permissions.bash), webfetch: parse(permissions.webfetch) }
}

/** Only test evidence for this runtime, route and configuration can establish tested behavior. */
export function verificationFor(
  runtimeId: CapabilityEvidence['runtimeId'],
  route: CapabilityRoute['route'],
  configurationFingerprint: string,
  evidence: readonly CapabilityEvidence[]
): Verification {
  const scoped = evidence.filter((entry) => entry.runtimeId === runtimeId && entry.scope === route)
  const tests = scoped.filter((entry) =>
    (entry.type === 'live-test' || entry.type === 'fixture-test') &&
    // A synthetic peer cannot establish actual behavior of OpenCode's own tools.
    (!(runtimeId === 'opencode-acp' && route.startsWith('acp.external.')) || entry.type === 'live-test') &&
    entry.configurationFingerprint === configurationFingerprint
  )
  const latest = tests.at(-1)
  if (latest && latest.outcome !== 'verified') return 'unverified'
  // A later successful fixture cannot erase a failed live test.
  const live = tests.filter((entry) => entry.type === 'live-test').at(-1)
  if (live?.outcome === 'verified') return 'live-tested'
  if (live) return 'unverified'
  if (latest) return 'fixture-tested'
  return scoped.some((entry) => entry.type === 'source' && entry.outcome === 'verified')
    ? 'source-reviewed'
    : 'unverified'
}
