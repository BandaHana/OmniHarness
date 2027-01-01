import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { disposeAllCodex } from '../../../src/main/engines/codex'
import { store } from '../../../src/main/store'
import type { Chat } from '@shared/types'

const fixture = vi.hoisted(() => ({ root: '', streamChat: vi.fn(), generateTitle: vi.fn() }))
vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))
vi.mock('../../../src/main/services/openrouter', async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  streamChat: fixture.streamChat,
  generateTitle: fixture.generateTitle
}))

let project: string
let audit: string
beforeAll(async () => {
  fixture.root = await realpath(await mkdtemp(join(tmpdir(), 'omni-codex-readonly-')))
  project = join(fixture.root, 'project')
  audit = join(fixture.root, 'rpc.jsonl')
  await mkdir(project)
  await writeFile(join(project, 'greeting.txt'), 'Read-only fixture\n')
  const cli = join(fixture.root, 'codex-fixture')
  await writeFile(cli, `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require('node:fs')
const { createInterface } = require('node:readline')
const { join } = require('node:path')
const audit = ${JSON.stringify(audit)}
const print = value => console.log(JSON.stringify(value))
const reply = (request, result) => print({ id: request.id, result })
const notify = (method, params) => print({ method, params })
let turn = 0
let turnId
let active
const threadId = 'fixture-thread'
appendFileSync(audit, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }) + '\\n')
createInterface({ input: process.stdin }).on('line', line => {
  const request = JSON.parse(line)
  const { method, params } = request
  appendFileSync(audit, line + '\\n')
  switch (method) {
    case 'initialize': return reply(request, {})
    case 'config/read': {
      const mcpServers = existsSync(join(process.cwd(), 'fixture-mcp-config')) ? { fixture: {} } : {}
      return reply(request, { config: { mcp_servers: mcpServers } })
    }
    case 'thread/start':
    case 'thread/resume': return reply(request, { thread: { id: threadId }, approvalPolicy: 'never', sandbox: { type: 'readOnly' }, modelProvider: 'openai' })
    case 'turn/start': {
      turnId = 'turn-' + ++turn
      active = { id: turnId, status: 'inProgress' }
      const input = params.input[0].text
      notify('turn/started', { threadId, turn: active })
      if (input.includes('Wait before replying')) {
        setTimeout(() => reply(request, { turn: active }), 150)
        return
      }
      reply(request, { turn: active })
      print({ method: 'item/fileChange/requestApproval', id: 900, params: { threadId, itemId: 'write-denied' } })
      const delta = readFileSync(join(process.cwd(), 'greeting.txt'), 'utf8').trim()
      notify('item/agentMessage/delta', { threadId, turnId, itemId: 'item-' + turn, delta })
      notify('turn/completed', { threadId, turn: { id: turnId, status: 'completed' } })
      return
    }
    case 'turn/interrupt':
      reply(request, {})
      notify('item/agentMessage/delta', { threadId, turnId, itemId: 'late', delta: 'Late cancelled output' })
      notify('turn/completed', { threadId, turn: { id: turnId, status: 'interrupted' } })
  }
})
`, { mode: 0o755 })
  store.init()
  store.settings.accounts.codex = { ...store.settings.accounts.codex, enabled: true, binaryPath: cli }
  store.projects.push({ id: 'fixture', name: 'Codex fixture', path: project, createdAt: Date.now(), isGit: false })
  manager.connect(() => {}, () => {})
})

afterAll(async () => {
  disposeAllCodex()
  store.flushSync()
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

function newChat(): Chat {
  const model = manager.models().find((item) => item.subscription === 'Codex')!
  return manager.create({ projectId: 'fixture', modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'full', workspace: 'worktree' })
}

async function requests() {
  return (await readFile(audit, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
}

it('routes Codex through local stdio and denies writes even with saved Full access', async () => {
  const chat = newChat()
  await manager.send({ chatId: chat.id, text: 'Read greeting.txt', attachments: [] })
  await vi.waitFor(() => expect(manager.items(chat.id).some((item) => item.kind === 'turn')).toBe(true))
  expect(chat.status, chat.error).toBe('idle')
  expect(manager.items(chat.id)).toContainEqual(expect.objectContaining({ kind: 'assistant', text: 'Read-only fixture' }))
  await vi.waitFor(async () => expect(await requests()).toContainEqual({ id: 900, result: { decision: 'decline' } }))
  const traffic = await requests()
  expect(traffic[0]).toMatchObject({ args: expect.arrayContaining(['app-server', 'stdio://', 'mcp_servers={}']), cwd: project })
  expect(traffic).toContainEqual(expect.objectContaining({ method: 'thread/start', params: expect.objectContaining({
    cwd: project, approvalPolicy: 'never', sandbox: 'read-only', modelProvider: 'openai'
  }) }))
  expect(traffic).toContainEqual(expect.objectContaining({ method: 'turn/start', params: expect.objectContaining({
    model: chat.modelKey.slice('Codex:'.length), approvalPolicy: 'never', sandboxPolicy: { type: 'readOnly', networkAccess: false }
  }) }))
  expect(chat.worktree).toBeNull()
  expect(await readFile(join(project, 'greeting.txt'), 'utf8')).toBe('Read-only fixture\n')
  expect(fixture.streamChat).not.toHaveBeenCalled()
  expect(fixture.generateTitle).not.toHaveBeenCalled()
})

it('interrupts a turn once before its start response and accepts a follow-up', async () => {
  const chat = newChat()
  await manager.send({ chatId: chat.id, text: 'Wait before replying', attachments: [] })
  await vi.waitFor(async () => expect(await readFile(audit, 'utf8')).toContain('Wait before replying'))
  await manager.stop(chat.id)
  expect(chat.status).toBe('running')
  await manager.send({ chatId: chat.id, text: 'Read greeting.txt', attachments: [] })
  await vi.waitFor(() => expect(manager.items(chat.id)).toContainEqual(expect.objectContaining({ kind: 'turn', interrupted: true })))
  expect((await requests()).filter((message) => message.method === 'turn/interrupt')).toEqual([
    expect.objectContaining({ params: { threadId: 'fixture-thread', turnId: 'turn-1' } })
  ])
  expect(manager.items(chat.id)).not.toContainEqual(expect.objectContaining({ text: 'Late cancelled output' }))
  await vi.waitFor(() => expect(manager.items(chat.id).some((item) => item.kind === 'assistant' && item.text === 'Read-only fixture')).toBe(true))
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('idle'))
})

it('rejects Plan and Build before contacting Codex', async () => {
  const chat = newChat()
  const before = await requests()
  await expect(manager.send({ chatId: chat.id, text: 'Plan an edit', attachments: [], mode: 'plan' })).rejects.toThrow('read-only')
  await expect(manager.send({ chatId: chat.id, text: 'Build an edit', attachments: [], plan: 'plan.md' })).rejects.toThrow('read-only')
  expect(await requests()).toEqual(before)
  expect(manager.items(chat.id)).toEqual([])
})

it('stops before thread creation when Codex reports active MCP configuration', async () => {
  const configMarker = join(project, 'fixture-mcp-config')
  await writeFile(configMarker, '')
  const chat = newChat()
  const before = (await requests()).length
  try {
    await manager.send({ chatId: chat.id, text: 'Read the project', attachments: [] })
    await vi.waitFor(() => expect(chat.status).toBe('error'))
    expect(chat.error).toContain('MCP servers configured')
    const methods = (await requests()).slice(before).map((request) => request.method).filter(Boolean)
    expect(methods).toEqual(['initialize', 'initialized', 'config/read'])
  } finally {
    await rm(configMarker)
  }
})
