import { describe, expect, it } from 'vitest'
import type { RuntimeObservation } from '../../../../src/main/omniharness/runtime/runtimeAdapter'
import { NativeRuntimeAdapter, OpenCodeAcpAdapter } from '../../../../src/main/omniharness/runtime/runtimeAdapter'

function observation(): RuntimeObservation {
  return {
    session: {
      agentId: 'main', subagentType: 'general',
      chat: { workspace: 'local', worktree: null } as RuntimeObservation['session']['chat'],
      doc: { items: [], engine: {} }
    },
    turn: { permissionMode: 'ask' },
    cwd: '/test/workspace',
    tools: [{ name: 'Edit', kind: 'edit' }, { name: 'Read', kind: 'read' }, { name: 'Bash', kind: 'bash' }]
  }
}

const native = new NativeRuntimeAdapter()
const acp = new OpenCodeAcpAdapter()

describe('runtime adapters', () => {
  it('describes native project edits, subprocess effects and workspace boundaries separately', () => {
    const routes = native.routes(native.configuration(observation()))
    expect(routes.find((r) => r.route === 'native.tool.edit')).toMatchObject({
      classification: 'host-controlled', enforcement: 'pre-operation', availability: 'enabled'
    })
    expect(routes.find((r) => r.route === 'native.tool.bash')).toMatchObject({
      classification: 'runtime-controlled', enforcement: 'none'
    })
    expect(routes.find((r) => r.route === 'workspace.os-sandbox')).toMatchObject({ classification: 'unsupported' })
  })

  it('describes Native Plan project edits as disabled and artifacts separately', () => {
    const routes = native.routes(native.configuration({ ...observation(), turn: { mode: 'plan', permissionMode: 'ask' } }))
    expect(routes.find((r) => r.route === 'native.tool.edit')).toMatchObject({ availability: 'disabled' })
    expect(routes.find((r) => r.route === 'native.tool.delete')).toMatchObject({
      classification: 'unsupported', availability: 'disabled', enforcement: 'none'
    })
    expect(routes.find((r) => r.route === 'native.tool.artifact-edit')).toMatchObject({
      classification: 'restricted', availability: 'enabled'
    })
  })

  it('keeps ACP host filesystem service, Bridge and external tools distinct', () => {
    const config = acp.configuration({
      ...observation(), turn: { mode: 'plan', permissionMode: 'ask' },
      acp: {
        connected: true, sessionEstablished: true, launchPermissionMode: 'ask',
        launchPermissions: { edit: 'ask', bash: 'ask', webfetch: 'allow' },
        readTextFile: true, writeTextFile: true, terminal: false, bridgeTransport: 'http', connectionId: 'fixture'
      }
    })
    const routes = acp.routes(config)
    expect(routes.find((r) => r.route === 'acp.fs.write_text_file')).toMatchObject({
      classification: 'host-controlled', controller: 'host', executor: 'host',
      operationOrigin: 'external-runtime', executionOwner: 'host', enforcementAuthority: 'none',
      enforcement: 'none', availability: 'enabled'
    })
    expect(routes.find((r) => r.route === 'acp.bridge.edit')).toMatchObject({
      classification: 'host-controlled', availability: 'enabled'
    })
    expect(routes.find((r) => r.route === 'acp.external.write')).toMatchObject({
      classification: 'runtime-controlled', availability: 'unknown', source: null
    })
    expect(routes.find((r) => r.route === 'acp.terminal')).toMatchObject({
      classification: 'unsupported', availability: 'disabled'
    })
  })

  it('leaves unobserved availability unknown and does not promote ACP claims', () => {
    expect(native.routes(native.configuration()).find((r) => r.route === 'native.tool.edit')?.availability).toBe('unknown')
    const report = acp.protocolReport({ ...observation(), protocolCapabilities: { loadSession: true } })
    expect(report?.loadSession).toBe(true)
    expect(acp.routes(acp.configuration()).find((r) => r.route === 'acp.session.load')).toMatchObject({
      availability: 'unknown', source: null
    })
  })

  it('allowlists host data and keeps arbitrary MCP names and workspace paths out of snapshots', () => {
    const input = observation()
    const config = native.configuration({
      ...input, tools: [...input.tools, { name: 'fake-secret', kind: 'mcp' }, { name: 'EditNotebook', kind: 'mcp' }]
    })
    expect(config.tools).toEqual(['Bash', 'Edit', 'Read'])
    expect(config.externalMcpCount).toBe(2)
    expect(JSON.stringify(config)).not.toContain('fake-secret')
    expect(JSON.stringify(config)).not.toContain(input.cwd)
  })
})
