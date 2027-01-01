// Temporary source-audit probes. Copy to galaxy-code/tests/main before running.
// The model responses and ACP peer are synthetic; all file writes target a temp fixture.
import { beforeAll, afterAll, expect, test, vi } from 'vitest'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { manager } from '../../src/main/agent/manager'
import { store } from '../../src/main/store'
import { AcpAgents } from '../../src/shared/acp-registry'
import { changedFiles, snapshot } from '../../src/main/services/checkpoints'
import { disposeAllAcp } from '../../src/main/engines/acp'
import type { Chat, ChatEvent, ToolItem } from '../../src/shared/types'

const fixture = vi.hoisted(() => ({
  root: process.env.OMNI_AUDIT_DIR!,
  calls: [] as Array<Record<string, unknown>>
}))
vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {}, systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => "denied" }
}))
// Keep this probe isolated from the user's real memory, skills, API keys and MCP servers.
vi.mock('../../src/main/agent/prompt', () => ({
  gatherContext: async (session: { cwd(): Promise<string> }) => ({ cwd: await session.cwd(), skills: [] }),
  buildSystemPrompt: () => 'Synthetic audit',
  acpSystemPrompt: () => 'Synthetic audit',
  inlineMentionsBlock: () => '',
  runningNowBlock: () => ''
}))
vi.mock('../../src/main/services/openrouter', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    generateTitle: async () => 'Audit',
    streamChat: async (request: { onText(text: string): void, onToolCall(call: unknown): void }) => {
      const next = fixture.calls.shift()
      if (next) request.onToolCall(next)
      else request.onText('AUDIT_NATIVE_DONE')
      return { content: next ? '' : 'AUDIT_NATIVE_DONE', reasoningDetails: [], toolCalls: next ? [next] : [], finishReason: 'stop', usage: null }
    }
  }
})
vi.mock('../../src/main/services/bridge', () => ({
  bridge: { register: async () => ({ url: 'http://127.0.0.1:1/mcp/test', update() {}, onCall() {}, dispose() {} }) },
  BRIDGE_SERVER_NAME: 'galaxy',
  bridgeStdioCommand: () => ({ command: process.execPath, args: [], env: {} })
}))

const events: ChatEvent[] = []
const workspace = join(fixture.root, 'project')
let chat: Chat
function editCall(id: string, path: string, text: string) {
  return { id, type: 'function', function: { name: 'Edit', arguments: JSON.stringify({ patch: ['*** Begin Patch', '*** Add File: ' + path, '+' + text, '+', '*** End Patch'].join('\n') }) } }
}
function tools() {
  return manager.items(chat.id).filter((item): item is ToolItem => item.kind === 'tool')
}
async function idle() {
  await vi.waitFor(() => expect(chat.status).toBe('idle'), { timeout: 10000 })
}
async function send(text: string, mode?: 'plan', plan?: string) {
  await manager.send({ chatId: chat.id, text, attachments: [], mode, plan })
}
async function approval() {
  await vi.waitFor(() => expect(tools().some(item => item.status === 'awaiting' && item.approval)).toBe(true), { timeout: 3000 })
  return tools().find(item => item.status === 'awaiting' && item.approval)!.approval!.id
}

beforeAll(async () => {
  if (!fixture.root) throw new Error('Set OMNI_AUDIT_DIR to a fresh temporary directory')
  await mkdir(workspace, { recursive: true })
  store.init()
  store.projects.push({ id: 'fixture', name: 'Audit', path: workspace, createdAt: Date.now(), isGit: false })
  manager.connect(event => events.push(structuredClone(event)), () => {})
  const model = manager.models().find(m => m.subscription === 'Default')!
  chat = manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false, fast: false, permissionMode: 'ask', workspace: 'local' })
})
afterAll(() => { disposeAllAcp(); store.flushSync() })

test('native Plan tool refuses a project file write', async () => {
  fixture.calls.push(editCall('plan-edit', join(workspace, 'forbidden.txt'), 'forbidden'))
  await send('AUDIT_ORIGINAL_GOAL', 'plan')
  await idle()
  expect(tools().find(item => item.id === 'plan-edit')?.status).toBe('error')
  await expect(readFile(join(workspace, 'forbidden.txt'))).rejects.toThrow()
})

test('native operation approval blocks until allow; deny prevents write; events and checkpoint record actual changes', async () => {
  fixture.calls.push(editCall('denied-edit', 'denied.txt', 'denied'))
  await send('Deny this operation')
  const denied = await approval()
  await expect(readFile(join(workspace, 'denied.txt'))).rejects.toThrow()
  manager.approve(chat.id, denied, 'deny')
  await idle()
  expect(tools().find(item => item.id === 'denied-edit')?.status).toBe('denied')
  await expect(readFile(join(workspace, 'denied.txt'))).rejects.toThrow()
  fixture.calls.push(editCall('allowed-edit', 'approved.txt', 'approved'))
  // Existing API accepts any plan path without a structured approval/version record.
  await send('Build approved proposal', undefined, '/tmp/nonexistent-plan.md')
  const allowed = await approval()
  await expect(readFile(join(workspace, 'approved.txt'))).rejects.toThrow()
  manager.approve(chat.id, allowed, 'allow')
  await idle()
  expect(await readFile(join(workspace, 'approved.txt'), 'utf8')).toContain('approved')
  const tool = tools().find(item => item.id === 'allowed-edit')!
  expect(tool.status).toBe('done')
  expect(tool.meta?.diffs?.[0].path).toBe(join(workspace, 'approved.txt'))
  expect(events.some(e => e.type === 'item' && e.item.kind === 'tool' && e.item.status === 'awaiting')).toBe(true)
  expect(events.some(e => e.type === 'delta')).toBe(true)
  const mark = Object.values(store.doc(chat.id).engine.checkpoints!).at(-1)!
  expect(await changedFiles(chat.id, mark.before, mark.after!)).toEqual(['approved.txt'])
})

test('checkpoint sees external add/edit/delete but not excluded directory or transient file', async () => {
  await writeFile(join(workspace, 'old.txt'), 'old')
  const before = (await snapshot(chat.id, workspace))!
  await writeFile(join(workspace, 'approved.txt'), 'changed')
  await writeFile(join(workspace, 'new.txt'), 'new')
  const { unlink } = await import('node:fs/promises')
  await unlink(join(workspace, 'old.txt'))
  await mkdir(join(workspace, 'build'))
  await writeFile(join(workspace, 'build', 'ignored.txt'), 'build')
  await writeFile(join(workspace, 'transient.txt'), 'transient')
  await unlink(join(workspace, 'transient.txt'))
  const after = (await snapshot(chat.id, workspace))!
  expect(await changedFiles(chat.id, before, after)).toEqual(['approved.txt', 'new.txt', 'old.txt'])
})

test('ACP transport exposes events, accepts handoff, handles explicit denial but direct fs write bypasses approval in Plan mode', async () => {
  // Real newline JSON-RPC transport, controlled local agent process, no account or network.
  const peer = `
    const rl = require('node:readline').createInterface({ input: process.stdin });
    const send = (m) => process.stdout.write(JSON.stringify({jsonrpc:'2.0', ...m})+'\\n');
    let promptId;
    const update = (u) => send({method:'session/update',params:{sessionId:'fixture-session',update:u}});
    rl.on('line', line => {
      const m = JSON.parse(line);
      if(m.method==='initialize') send({id:m.id,result:{protocolVersion:1,agentCapabilities:{}}});
      if(m.method==='session/new') send({id:m.id,result:{sessionId:'fixture-session'}});
      if(m.method==='session/prompt'){
        promptId=m.id;
        const text=m.params.prompt.map(p=>p.text||'').join(' ');
        update({sessionUpdate:'agent_message_chunk',content:{type:'text',text:text.includes('AUDIT_ORIGINAL_GOAL') && text.includes('approved.txt')?'HANDOFF_SEEN':'HANDOFF_MISSING'}});
        update({sessionUpdate:'plan',entries:[{content:'fixture task',status:'in_progress'}]});
        send({id:'permission',method:'session/request_permission',params:{sessionId:'fixture-session',toolCall:{toolCallId:'p',kind:'edit',title:'Edit proposed.txt',rawInput:{path:'proposed.txt'}},options:[{kind:'allow_once',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}});
      }
      if(m.id==='permission'){
        update({sessionUpdate:'tool_call_update',toolCallId:'p',status:'failed',rawOutput:m.result.outcome.optionId});
        send({id:'direct',method:'fs/write_text_file',params:{sessionId:'fixture-session',path:'direct.txt',content:'synthetic bypass'}});
      }
      if(m.id==='direct'){send({id:promptId,result:{stopReason:'end_turn'}});}
    });
  `
  const agent = AcpAgents.find(a => a.ID === 'opencode')!
  agent.Args = ['-e', peer]
  store.settings.accounts.opencode.binaryPath = process.execPath
  const model = manager.models().find(m => m.subscription === agent.DisplayName)!
  expect(model).toBeDefined()
  manager.update(chat.id, { modelKey: model.key })
  await send('Continue from previous context in Plan mode', 'plan')
  const request = await approval()
  manager.approve(chat.id, request, 'deny')
  await idle()
  expect(manager.items(chat.id).some(i => i.kind === 'assistant' && i.text.includes('HANDOFF_SEEN'))).toBe(true)
  expect(tools().some(i => i.name === 'plan' && i.meta?.tasks?.length)).toBe(true)
  expect(tools().some(i => i.name === 'edit' && i.status === 'denied')).toBe(true)
  expect(await readFile(join(workspace, 'direct.txt'), 'utf8')).toBe('synthetic bypass')
  expect(tools().some(i => i.meta?.diffs?.some(d => d.path.endsWith('/direct.txt')))).toBe(false)
  const mark = Object.values(store.doc(chat.id).engine.checkpoints!).at(-1)!
  expect(await changedFiles(chat.id, mark.before, mark.after!)).toContain('direct.txt')
})
