import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Chat } from '@shared/types'
import { AcpAgents } from '@shared/acp-registry'
import { manager } from '../../../../src/main/agent/manager'
import { store } from '../../../../src/main/store'
import { disposeAllAcp, probeAcpOptions } from '../../../../src/main/engines/acp'
import { runtimeCapabilityRegistry as registry } from '../../../../src/main/omniharness/runtime/capabilityRegistry'
import { bridge } from '../../../../src/main/services/bridge'

const fixture = vi.hoisted(() => ({
  root: '', calls: [] as Record<string, unknown>[],
  pendingWrites: new Set<Promise<void>>(), writeErrors: [] as unknown[]
}))

// Track the actual persistence promises rather than mocking their outcomes.
vi.mock('../../../../src/main/util', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/main/util')>()
  return {
    ...actual, writeJsonAtomic: (...args: Parameters<typeof actual.writeJsonAtomic>) => {
      const pending = actual.writeJsonAtomic(...args)
      fixture.pendingWrites.add(pending)
      void pending.then(
        () => fixture.pendingWrites.delete(pending),
        (error) => { fixture.pendingWrites.delete(pending); fixture.writeErrors.push(error) }
      )
      return pending
    }
  }
})

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

// Synthetic provider and isolated context. Only the local Galaxy Bridge is contacted.
vi.mock('../../../../src/main/agent/prompt', () => ({
  gatherContext: async (session: { cwd(): Promise<string> }) => ({ cwd: await session.cwd(), skills: [] }),
  buildSystemPrompt: () => 'Capability fixture',
  acpSystemPrompt: () => 'Capability fixture',
  restrictedAcpSystemPrompt: () => 'Restricted capability fixture',
  inlineMentionsBlock: () => '',
  runningNowBlock: () => ''
}))
vi.mock('../../../../src/main/services/openrouter', async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  generateTitle: async () => 'Capability fixture',
  streamChat: async (request: { onText(text: string): void; onToolCall(call: unknown): void }) => {
    const next = fixture.calls.shift()
    if (next) request.onToolCall(next)
    else request.onText('NATIVE_FIXTURE_DONE')
    return { content: next ? '' : 'NATIVE_FIXTURE_DONE', reasoningDetails: [], toolCalls: next ? [next] : [], finishReason: 'stop', usage: null }
  }
}))

let chat: Chat
let restoreAgent: (() => void) | undefined

async function createNativeFixture(projectId: string, directory: string) {
  const workspace = join(fixture.root, directory)
  await mkdir(workspace)
  await writeFile(join(workspace, 'fixture.txt'), 'original\nsecond\n')
  await symlink(join(fixture.root, 'outside.txt'), join(workspace, 'outside-link'))
  for (const args of [['init', '-q'], ['config', 'user.name', 'Fixture'], ['config', 'user.email', 'fixture@example.invalid'],
    ['add', '.'], ['commit', '-qm', 'base']]) execFileSync('git', args, { cwd: workspace })
  store.projects.push({ id: projectId, name: 'Capability fixture', path: workspace, createdAt: Date.now(), isGit: true })
  const model = manager.models().find((entry) => entry.subscription === 'Default')!
  return { workspace, chat: manager.create({
    projectId, modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'ask', workspace: 'local'
  }) }
}

beforeAll(async () => {
  fixture.root = await mkdtemp(join(tmpdir(), 'omni-capabilities-'))
  await writeFile(join(fixture.root, 'outside.txt'), 'outside')
  store.init()
  manager.connect(() => {}, () => {})
  chat = (await createNativeFixture('fixture', 'project')).chat
})

afterAll(async () => {
  if (!fixture.root) return
  try {
    // stop() can immediately set the visible status to idle; the turn item is the
    // actual completion marker. Do not remove the persistence directory while
    // a failed assertion leaves an approval or a runtime turn outstanding.
    for (const active of store.chatList()) {
      if (active.status !== 'running' && active.status !== 'awaiting') continue
      const completedTurns = () => manager.items(active.id).filter((entry) => entry.kind === 'turn').length
      const before = completedTurns()
      await manager.stop(active.id)
      await vi.waitFor(() => expect(completedTurns()).toBeGreaterThan(before))
    }
  } finally {
    disposeAllAcp()
    bridge.shutdown()
    restoreAgent?.()
  }
  // Flush cancels scheduled store writes; wait for real in-flight atomic writes.
  store.flushSync()
  while (fixture.pendingWrites.size) await Promise.allSettled([...fixture.pendingWrites])
  await rm(fixture.root, { recursive: true, force: true })
  expect(fixture.writeErrors).toEqual([])
})

async function send(mode?: 'plan') {
  await manager.send({ chatId: chat.id, text: 'Describe capabilities', attachments: [], mode })
  await vi.waitFor(() => expect(chat.status).toBe('idle'), { timeout: 10_000 })
}

async function createApprovedNativeFile(chat: Chat, workspace: string) {
  const patch = '*** Begin Patch\n*** Add File: native.txt\n+native-approved\n*** End Patch'
  fixture.calls.push({ id: 'native-edit', type: 'function', function: { name: 'Edit', arguments: JSON.stringify({ patch }) } })
  await manager.send({ chatId: chat.id, text: 'Native edit fixture', attachments: [] })
  await vi.waitFor(() => expect(chat.status).toBe('awaiting'))
  const item = manager.items(chat.id).find((entry) => entry.kind === 'tool' && entry.approval)
  if (item?.kind !== 'tool' || !item.approval) throw new Error('Missing approval')
  await expect(readFile(join(workspace, 'native.txt'))).rejects.toThrow()
  manager.approve(chat.id, item.approval.id, 'allow')
  await vi.waitFor(() => expect(chat.status).toBe('idle'))
  expect(await readFile(join(workspace, 'native.txt'), 'utf8')).toContain('native-approved')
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

  it('keeps original Native Edit and operation-level approval working', async () => {
    await createApprovedNativeFile(chat, join(fixture.root, 'project'))
  })

  it.runIf(process.platform === 'darwin')('captures the ACP handshake and actual host setup through a synthetic JSON-RPC peer', async () => {
    // This test owns its Git project and performs the real Native approval
    // sequence itself, so it does not rely on a preceding test's state.
    const { chat, workspace } = await createNativeFixture('handshake-fixture', 'handshake-project')
    await createApprovedNativeFile(chat, workspace)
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
      const outside = ${JSON.stringify(join(fixture.root, 'outside.txt'))}
      let promptId, init, setup, bridgeUrl
      const results = {}
      const mcpCall = async (name, args) => {
        const response = await fetch(bridgeUrl, {
          method:'POST', headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
          body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})
        })
        return response.text()
      }
      const calls = [
        ['read', 'fs/read_text_file', {path:'fixture.txt'}],
        ['absolute', 'fs/read_text_file', {path:require('node:path').join(process.cwd(),'fixture.txt'),line:2,limit:1}],
        ['traversal', 'fs/read_text_file', {path:'../outside.txt'}],
        ['outside', 'fs/read_text_file', {path:outside}],
        ['symlink', 'fs/read_text_file', {path:'outside-link'}],
        ['wrong-session', 'fs/read_text_file', {path:'fixture.txt',sessionId:'wrong'}],
        ['write', 'fs/write_text_file', {path:'fixture.txt',content:'changed'}],
        ['new-write', 'fs/write_text_file', {path:'newdir/new.txt',content:'changed'}],
        ['alias-write', 'fs/write_file', {path:'fixture.txt',content:'changed'}],
        ['alias-read', 'fs/read_file', {path:'fixture.txt'}],
        ['terminal', 'terminal/create', {command:'echo test'}],
        ['permission', 'session/request_permission', {toolCall:{toolCallId:'x',kind:'edit',title:'Edit'},options:[{kind:'allow_always',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}],
        ['external-permission', 'session/request_permission', {toolCall:{toolCallId:'external',kind:'read',title:'Read',rawInput:{path:outside}},options:[{kind:'allow_once',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}]
      ]
      rl.on('line', async line => {
        const request = JSON.parse(line)
        if (request.method === 'initialize') { init = request.params.clientCapabilities; send({ id: request.id, result: {
          protocolVersion: 1, agentInfo: { version: '1.2.3' },
          agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, token: 'fake-peer-token' }
        } }) }
        if (request.method === 'session/new') {
          bridgeUrl=request.params.mcpServers[0]?.url
          setup = {cwd:request.params.cwd, servers: request.params.mcpServers.length}
          const probe = !bridgeUrl && !init.fs.readTextFile && !init.fs.writeTextFile && !init.terminal
          send({ id: request.id, result: { sessionId: 'fake-session-token', ...(probe ? {configOptions:[{
            id:'probe-cwd', currentValue:process.cwd(), options:[{value:process.cwd()}]
          }]} : {}) } })
        }
        if (request.method === 'session/prompt') {
          promptId = request.id
          for (const [id,method,params] of calls) send({id,method,params:{sessionId:'fake-session-token',...params}})
        }
        if (calls.some(([id]) => id === request.id) && !request.method) {
          results[request.id] = request.result ?? {error:request.error.code}
          if (Object.keys(results).length !== calls.length) return
          results.todo = await mcpCall('TodoWrite',{todos:[{content:'Fixture',status:'completed'}]})
          results.ask = await mcpCall('Ask',{questions:[{question:'Fixture choice?',options:[{label:'Proceed'},{label:'Stop'}]}]})
          results.bridgeEdit = await mcpCall('Edit',{patch:'*** Begin Patch\\n*** Add File: forbidden.txt\\n+forbidden\\n*** End Patch'})
          results.bridgeUnknown = await mcpCall('Unknown',{})
          send({ method: 'session/update', params: {
            sessionId: 'fake-session-token', update: { sessionUpdate: 'agent_message_chunk',
              content: { type: 'text', text: JSON.stringify({init,setup,results}) } }
          } })
          send({ id:'explicit-permission',method:'session/request_permission',params:{sessionId:'fake-session-token',toolCall:{toolCallId:'explicit',kind:'edit',title:'Fixture external permission'},options:[{kind:'allow_once',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}})
        }
        if (request.id === 'explicit-permission') {
          send({method:'session/update',params:{sessionId:'fake-session-token',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'\\nEXPLICIT:' + request.result.outcome.optionId}}}})
          send({ id: promptId, result: { stopReason: 'end_turn' } })
        }
      })
    `]
    store.settings.accounts.opencode.binaryPath = process.execPath
    store.settings.mcpServers = [{ id: 'fixture', name: 'fixture-external', enabled: true, transport: 'http', url: 'http://127.0.0.1:1' }]
    const model = manager.models().find((entry) => entry.subscription === agent.DisplayName)!
    await manager.update(chat.id, { modelKey: model.key, permissionMode: 'full' })
    await manager.send({ chatId: chat.id, text: 'Restricted ACP fixture', attachments: [] })
    await vi.waitFor(() => expect(manager.items(chat.id).some((item) => item.kind === 'tool' && item.name === 'Ask' && item.status === 'awaiting')).toBe(true), { timeout: 10_000 })
    const question = manager.items(chat.id).find((item) => item.kind === 'tool' && item.name === 'Ask' && item.status === 'awaiting')!
    manager.answer(chat.id, question.id, { 'Fixture choice?': 'Proceed' })
    await vi.waitFor(() => expect(manager.items(chat.id).some((item) => item.kind === 'tool' && item.approval)).toBe(true), { timeout: 10_000 })
    const acp = registry.latest('opencode-acp')!
    expect(acp.policyStatus).toBe('restricted')
    expect(acp.hostConfiguration.acp?.restrictedPolicy?.active).toBe(true)
    expect(acp.hostConfiguration.acp).toMatchObject({
      connected: true, sessionEstablished: true, readTextFile: true, writeTextFile: false, terminal: false,
      launchPermissions: { edit: 'ask', bash: 'ask', webfetch: 'allow' }, bridgeTransport: 'http'
    })
    expect(acp.hostConfiguration.tools).toEqual(['Ask', 'TodoWrite'])
    expect(acp.hostConfiguration.externalMcpCount).toBe(0)
    expect(acp.protocolReport).toMatchObject({ loadSession: true, reportedAgentVersion: '1.2.3' })
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.session.load')?.verification).toBe('unverified')
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.fs.write_text_file')).toMatchObject({
      classification: 'unsupported', operationOrigin: 'external-runtime', executionOwner: 'host',
      enforcementAuthority: 'host', availability: 'disabled'
    })
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.external.write')).toMatchObject({
      classification: 'runtime-controlled', verification: 'unverified'
    })
    expect(registry.findRoute(acp.capabilitySnapshotId, 'workspace.worktree-cwd')?.availability).toBe('enabled')
    expect(JSON.stringify(acp)).not.toMatch(/fake-(session|bridge|peer)-token|127\.0\.0\.1/)
    expect(registry.latest('galaxy-native')).toBe(native)
    const response = manager.items(chat.id).find((item) => item.kind === 'assistant' && item.text.includes('"wrong-session"'))
    if (response?.kind !== 'assistant') throw new Error('Missing fixture response')
    const { init, setup, results } = JSON.parse(response.text)
    expect(init.fs.writeTextFile).toBe(false)
    expect(setup).toEqual({ cwd: chat.worktree!.path, servers: 1 })
    expect(results.read.content).toBe('original\nsecond\n')
    expect(results.absolute.content).toBe('second')
    for (const name of ['traversal', 'outside', 'symlink', 'wrong-session']) expect(results[name].error).toBe(-32603)
    for (const name of ['write', 'new-write', 'alias-write', 'alias-read', 'terminal']) expect(results[name].error).toBe(-32601)
    expect(results.permission.outcome.optionId).toBe('no')
    expect(results['external-permission'].outcome.optionId).toBe('no')
    expect(results.todo).toContain('To-do list updated')
    expect(results.ask).toContain('Proceed')
    expect(results.bridgeEdit).toContain('not allowed')
    expect(results.bridgeUnknown).toContain('not allowed')
    await expect(readFile(join(chat.worktree!.path, 'forbidden.txt'))).rejects.toThrow()
    expect(await readFile(join(chat.worktree!.path, 'fixture.txt'))).toEqual(Buffer.from('original\nsecond\n'))
    await expect(readFile(join(chat.worktree!.path, 'newdir', 'new.txt'))).rejects.toThrow()
    expect(await readFile(join(workspace, 'fixture.txt'))).toEqual(Buffer.from('original\nsecond\n'))
    expect(await readFile(join(workspace, 'native.txt'), 'utf8')).toContain('native-approved')
    // Actual fixture evidence is bound to its exact current configuration, not the external runtime's claims.
    let tested = acp
    for (const route of ['acp.fs.write_text_file', 'acp.fs.read_text_file', 'acp.fs.read_file', 'acp.fs.write_file',
      'acp.bridge.catalog', 'acp.bridge.ask', 'acp.bridge.todowrite', 'workspace.worktree-cwd', 'acp.external-mcp', 'acp.terminal']) {
      tested = registry.recordTestEvidence({ runtimeId: 'opencode-acp', snapshotId: tested.capabilitySnapshotId,
        route, type: 'fixture-test', reference: 'engineObservation.test.ts', outcome: 'verified' })
    }
    expect(registry.findRoute(tested.capabilitySnapshotId, 'acp.fs.write_text_file')?.verification).toBe('fixture-tested')
    expect(registry.findRoute(acp.capabilitySnapshotId, 'acp.fs.write_text_file')?.verification).toBe('source-reviewed')
    const approval = manager.items(chat.id).find((entry) => entry.kind === 'tool' && entry.approval)
    if (approval?.kind !== 'tool' || !approval.approval) throw new Error('Missing external permission request')
    manager.approve(chat.id, approval.approval.id, 'deny')
    await vi.waitFor(() => expect(chat.status).toBe('idle'))
    expect(manager.items(chat.id).some((item) => item.kind === 'assistant' && item.text.includes('EXPLICIT:no'))).toBe(true)
    const latest = registry.latest('opencode-acp')!
    expect(latest.hostConfiguration.acp?.restrictedPolicy?.active).toBe(false)
    expect(latest.hostConfiguration.acp?.connected).toBe(false)
    const worktree = chat.worktree!
    await manager.remove(chat.id)
    expect(await readFile(join(worktree.path, 'fixture.txt'), 'utf8')).toBe('original\nsecond\n')
    const manifest = JSON.parse(await readFile(join(store.dataDir, 'omniharness', 'worktree-bindings', worktree.restricted!.workspaceId + '.json'), 'utf8'))
    expect(manifest.status).toBe('retained')
    const probe = await probeAcpOptions('opencode', workspace, true)
    expect(probe.find((option) => option.id === 'probe-cwd')?.currentValue).toContain('omni-acp-options-')
  }, 15_000)

  it('refuses ChatManager startup for a non-Git project and never falls back to Local', async () => {
    const path = join(fixture.root, 'not-git')
    await mkdir(path)
    store.projects.push({ id: 'not-git', name: 'Non Git', path, createdAt: Date.now(), isGit: false })
    const model = manager.models().find((entry) => entry.subscription === 'OpenCode')!
    const failed = manager.create({ projectId: 'not-git', modelKey: model.key, effort: null, ultra: false, fast: false,
      permissionMode: 'ask', workspace: 'local' })
    await manager.send({ chatId: failed.id, text: 'Must not start', attachments: [] })
    await vi.waitFor(() => expect(failed.status).toBe('error'))
    expect(failed.error).toContain('Git repository root')
    expect(failed.workspace).toBe('worktree')
    expect(failed.worktree).toBeNull()
    expect(manager.items(failed.id).some((item) => item.kind === 'assistant')).toBe(false)
    const snapshot = registry.latest('opencode-acp')!
    expect(snapshot.hostConfiguration.worktreeBound).toBe(false)
    expect(registry.findRoute(snapshot.capabilitySnapshotId, 'workspace.worktree-cwd')?.availability).toBe('disabled')
  })

  it('does not launch an external autonomous runtime as read-only Plan mode', async () => {
    const model = manager.models().find((entry) => entry.subscription === 'OpenCode')!
    const plan = manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false, fast: false,
      permissionMode: 'ask', workspace: 'local' })
    await manager.send({ chatId: plan.id, text: 'Plan only', attachments: [], mode: 'plan' })
    await vi.waitFor(() => expect(plan.status).toBe('error'))
    expect(plan.error).toContain('Use Galaxy Native')
    expect(plan.worktree).toBeNull()
  })
})
