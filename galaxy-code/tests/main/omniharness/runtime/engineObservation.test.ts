import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Chat } from '@shared/types'
import { AcpAgents } from '@shared/acp-registry'
import { manager } from '../../../../src/main/agent/manager'
import { store } from '../../../../src/main/store'
import { disposeAllAcp } from '../../../../src/main/engines/acp'
import { runtimeCapabilityRegistry as registry } from '../../../../src/main/omniharness/runtime/capabilityRegistry'
import type { ToolDef } from '../../../../src/main/tools/types'

const fixture = vi.hoisted(() => ({ root: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

// Synthetic provider and isolated context. No account credentials, MCP services or network are used.
vi.mock('../../../../src/main/agent/prompt', () => ({
  gatherContext: async (session: { cwd(): Promise<string> }) => ({ cwd: await session.cwd(), skills: [] }),
  buildSystemPrompt: () => 'Capability fixture',
  acpSystemPrompt: () => 'Capability fixture',
  inlineMentionsBlock: () => '',
  runningNowBlock: () => ''
}))
vi.mock('../../../../src/main/services/openrouter', async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  generateTitle: async () => 'Capability fixture',
  streamChat: async (request: { onText(text: string): void }) => {
    request.onText('NATIVE_FIXTURE_DONE')
    return { content: 'NATIVE_FIXTURE_DONE', reasoningDetails: [], toolCalls: [], finishReason: 'stop', usage: null }
  }
}))
vi.mock('../../../../src/main/services/bridge', () => ({
  bridge: { register: async (tools: ToolDef[]) => ({
    url: 'http://127.0.0.1:1/mcp/fake-bridge-token',
    toolCatalog: tools.map(({ name, kind }) => ({ name, kind })),
    update() {}, onCall() {}, dispose() {}
  }) },
  BRIDGE_SERVER_NAME: 'galaxy',
  bridgeStdioCommand: () => ({ command: process.execPath, args: [], env: {} })
}))

let chat: Chat
let restoreAgent: (() => void) | undefined

beforeAll(async () => {
  fixture.root = await mkdtemp(join(tmpdir(), 'omni-capabilities-'))
  const workspace = join(fixture.root, 'project')
  await mkdir(workspace)
  store.init()
  store.projects.push({ id: 'fixture', name: 'Capability fixture', path: workspace, createdAt: Date.now(), isGit: false })
  manager.connect(() => {}, () => {})
  const model = manager.models().find((entry) => entry.subscription === 'Default')!
  chat = manager.create({
    projectId: 'fixture', modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'ask', workspace: 'local'
  })
})

afterAll(async () => {
  disposeAllAcp()
  restoreAgent?.()
  store.flushSync()
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

async function send(mode?: 'plan') {
  await manager.send({ chatId: chat.id, text: 'Describe capabilities', attachments: [], mode })
  await vi.waitFor(() => expect(chat.status).toBe('idle'), { timeout: 10_000 })
}

describe('existing engine observation entry points', () => {
  it('captures the real Native tool selection through ChatManager', async () => {
    await send('plan')
    const plan = registry.latest('galaxy-native')!
    expect(plan.hostConfiguration.agentMode).toBe('plan')
    expect(plan.hostConfiguration.tools).toContain('Edit')
    expect(plan.hostConfiguration.tools).not.toContain('Bash')
    expect(registry.findRoute(plan.capabilitySnapshotId, 'native.tool.edit')?.availability).toBe('disabled')
    await send()
    const build = registry.latest('galaxy-native')!
    expect(build.capabilitySnapshotId).not.toBe(plan.capabilitySnapshotId)
    expect(build.hostConfiguration.agentMode).toBe('build')
    expect(build.hostConfiguration.tools).toContain('Bash')
    expect(manager.items(chat.id).some((item) => item.kind === 'assistant' && item.text.includes('NATIVE_FIXTURE_DONE'))).toBe(true)
  })

  it('captures the ACP handshake and actual host setup through a synthetic JSON-RPC peer', async () => {
    const native = registry.latest('galaxy-native')
    const agent = AcpAgents.find((entry) => entry.ID === 'opencode')!
    const args = agent.Args
    const binary = store.settings.accounts.opencode.binaryPath
    restoreAgent = () => {
      agent.Args = args
      store.settings.accounts.opencode.binaryPath = binary
    }
    agent.Args = ['-e', `
      const rl = require('node:readline').createInterface({ input: process.stdin })
      const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\\n')
      rl.on('line', line => {
        const request = JSON.parse(line)
        if (request.method === 'initialize') send({ id: request.id, result: {
          protocolVersion: 1, agentInfo: { version: '1.2.3' },
          agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, token: 'fake-peer-token' }
        } })
        if (request.method === 'session/new') send({ id: request.id, result: { sessionId: 'fake-session-token' } })
        if (request.method === 'session/prompt') {
          send({ method: 'session/update', params: {
            sessionId: 'fake-session-token', update: { sessionUpdate: 'agent_message_chunk',
              content: { type: 'text', text: 'ACP_FIXTURE_DONE' } }
          } })
          send({ id: request.id, result: { stopReason: 'end_turn' } })
        }
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
    manager.update(chat.id, { modelKey: model.key })
    await send('plan')
    const acp = registry.latest('opencode-acp')!
    expect(acp.policyStatus).toBe('baseline')
    expect(acp.hostConfiguration.acp).toMatchObject({
      connected: true, sessionEstablished: true, readTextFile: true, writeTextFile: true, terminal: false,
      launchPermissions: { edit: 'ask', bash: 'ask', webfetch: 'allow' }, bridgeTransport: 'http'
    })
    expect(acp.hostConfiguration.tools).toContain('Bash')
    expect(acp.protocolReport).toMatchObject({ loadSession: true, reportedAgentVersion: '1.2.3' })
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.session.load')?.verification).toBe('unverified')
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.fs.write_text_file')).toMatchObject({
      classification: 'runtime-controlled', enforcement: 'none', availability: 'enabled'
    })
    expect(JSON.stringify(acp)).not.toMatch(/fake-(session|bridge|peer)-token/)
    expect(registry.latest('galaxy-native')).toBe(native)
    expect(manager.items(chat.id).some((item) => item.kind === 'assistant' && item.text.includes('ACP_FIXTURE_DONE'))).toBe(true)
  }, 15_000)
})
