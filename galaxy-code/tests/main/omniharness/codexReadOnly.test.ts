import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { disposeAllCodex } from '../../../src/main/engines/codex'
import { store } from '../../../src/main/store'
import { projectMemory } from '../../../src/main/omniharness/memory'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import type { ProposalReview } from '@shared/proposals'
import type { Chat, SendInput, ToolItem } from '@shared/types'

const fixture = vi.hoisted(() => ({ root: '', streamChat: vi.fn(), generateTitle: vi.fn() }))
// Protocol fixture only. The native macOS sandbox is exercised separately.
vi.mock('../../../src/main/omniharness/runtime/codexSandbox', () => ({
  prepareCodexSandbox: async (binary: string, _cwd: string, args: string[]) => ({
    command: binary, args, env: process.env, cleanup: async () => {}
  })
}))
vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-codex-build'
}))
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
  await mkdir(join(fixture.root, 'home'))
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
let tool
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
      const mode = join(process.cwd(), 'fixture-mcp-override')
      if (existsSync(mode)) {
        const disabled = process.argv.includes('mcp_servers.test-server.enabled=false') && readFileSync(mode, 'utf8') === 'honor'
        return reply(request, { config: { mcp_servers: { 'test-server': { command: 'fixture', enabled: !disabled } } } })
      }
      return reply(request, { config: { mcp_servers: mcpServers } })
    }
    case 'thread/start':
    case 'thread/resume':
      tool = (params.dynamicTools?.find(item => item.name === 'omniharness_edit') ?? params.dynamicTools?.[0])?.name
      return reply(request, { thread: { id: threadId }, approvalPolicy: 'never', sandbox: { type: 'readOnly' }, modelProvider: 'openai' })
    case 'turn/start': {
      turnId = 'turn-' + ++turn
      active = { id: turnId, status: 'inProgress' }
      const input = params.input.map(item => item.text ?? '').join(' ')
      notify('turn/started', { threadId, turn: active })
      if (input.includes('Wait before replying')) {
        setTimeout(() => reply(request, { turn: active }), 150)
        return
      }
      reply(request, { turn: active })
      print({ method: 'item/fileChange/requestApproval', id: 900, params: { threadId, itemId: 'write-denied' } })
      if (tool) {
        const markdown = '---\\nname: Codex fixture\\n---\\n## 任务目标\\n' + (input.includes('纠错类别') ? 'Corrected fixture goal' : input.includes('Check outside scope') ? 'Check outside scope' : 'Add fixture output') + '\\n## 预计文件或模块\\n- codex-output.txt'
        const path = input.includes('Check outside scope') ? 'redirect/outside-edit.txt' : 'codex-output.txt'
        const patch = '*** Begin Patch\\n*** Add File: ' + path + '\\n+approved fixture\\n+\\n*** End Patch'
        const args = tool === 'omniharness_save_plan' ? { markdown: input.includes('Prose only case') ? 'Only change greeting.txt' : markdown } : { patch }
        print({ id: 901, method: 'item/tool/call', params: { threadId, turnId: 'stale-turn', callId: 'stale', tool, arguments: args } })
        print({ id: 902, method: 'item/tool/call', params: { threadId, turnId, callId: 'active', tool, arguments: args } })
        return
      }
      const delta = input.includes('Codex selected convention: fern-4821')
        ? 'Codex used the selected convention.'
        : readFileSync(join(process.cwd(), 'greeting.txt'), 'utf8').trim()
      notify('item/agentMessage/delta', { threadId, turnId, itemId: 'item-' + turn, delta })
      notify('turn/completed', { threadId, turn: { id: turnId, status: 'completed' } })
      return
    }
    case undefined:
      if (request.id === 902 && active.status === 'inProgress') {
        active.status = 'completed'
        notify('turn/completed', { threadId, turn: active })
      }
      return
    case 'turn/interrupt':
      active.status = 'interrupted'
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

function newChat(workspace: Chat['workspace'] = 'worktree', projectId = 'fixture'): Chat {
  const model = manager.models().find((item) => item.subscription === 'Codex')!
  return manager.create({ projectId, modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'full', workspace })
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

it('rejects Multitask and an unbound Build before contacting Codex', async () => {
  const chat = newChat()
  const before = await requests()
  await expect(manager.send({ chatId: chat.id, text: 'Multitask', attachments: [], mode: 'multitask' })).rejects.toThrow('Multitask')
  await expect(manager.send({ chatId: chat.id, text: 'Build an edit', attachments: [], plan: 'plan.md' })).rejects.toThrow('exact approved')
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


async function idle(chat: Chat): Promise<void> {
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('idle'), { timeout: 5000 })
}

async function plan(chat: Chat, text = 'Plan a fixture edit'): Promise<ProposalReview> {
  await manager.send({ chatId: chat.id, text, attachments: [], mode: 'plan' })
  await idle(chat)
  const review = await manager.reviewProposal(chat.id, planDraftPath(chat.id))
  if (!review?.scope) throw new Error('Plan has no Codex approval scope')
  return review
}

async function approve(chat: Chat, review: ProposalReview) {
  if (review.scope?.permission !== 'controlled-edit') {
    review = (await manager.reviseProposalPermission(chat.id, review.document.versions.at(-1)!, 'controlled-edit'))!
  }
  const ref = review.document.versions.at(-1)!
  return manager.decideProposal(chat.id, { decision: 'approve',
    proposal: { proposalId: ref.proposalId, version: ref.version, contentHash: ref.contentHash },
    expectedApprovalId: review.latestApproval?.approvalId ?? null, scope: review.scope! })
}

function build(chat: Chat, approval: Awaited<ReturnType<typeof approve>>): SendInput {
  const { proposalId, version, contentHash, approvalId } = approval
  return { chatId: chat.id, text: 'Build', attachments: [], plan: planDraftPath(chat.id),
    proposal: { proposalId, version, contentHash, approvalId } }
}

async function tasks(chat: Chat) {
  const result = await manager.execution.listTasks({ chatId: chat.id })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.items
}

async function waitingEdit(chat: Chat): Promise<string> {
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('awaiting'), { timeout: 5000 })
  const item = manager.items(chat.id).find((item): item is ToolItem => item.kind === 'tool' && item.name === 'Edit' && item.status === 'awaiting')
  if (!item?.approval) throw new Error('No active Edit approval')
  return item.approval.id
}

it('freezes a Codex proposal, supersedes approval on revision, and applies only a confirmed bound Edit', async () => {
  const chat = newChat('local')
  const first = await plan(chat)
  expect(first.document.versions.at(-1)).toMatchObject({ createdByRuntime: 'codex-app-server', version: 1 })
  expect(first.scope?.runtimeId).toBe('codex-app-server')
  expect((await manager.getProposalReviewState(chat.id)).correctionMode).toBe('codex-plan')
  const old = await approve(chat, first)
  await manager.reviseProposal({ chatId: chat.id, expected: old, category: 'missing-requirement', text: 'Add a constraint.' })
  await idle(chat)
  const revised = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
  expect(revised.document.versions.at(-1)).toMatchObject({ version: 3, content: expect.stringContaining('Corrected fixture goal') })
  await expect(manager.send(build(chat, old))).rejects.toThrow('stale')
  expect(await tasks(chat)).toEqual([])
  const approved = await approve(chat, revised)
  await manager.send(build(chat, approved))
  const requesting = await waitingEdit(chat)
  await expect(readFile(join(project, 'codex-output.txt'), 'utf8')).rejects.toThrow('ENOENT')
  expect((await tasks(chat))[0]).toMatchObject({ runtimeId: 'codex-app-server', proposalVersion: 4, status: 'running' })
  manager.approve(chat.id, requesting, 'allow')
  await idle(chat)
  expect(await readFile(join(project, 'codex-output.txt'), 'utf8')).toBe('approved fixture\n')
  const [task] = await tasks(chat)
  expect(task).toMatchObject({ status: 'completed', runtimeId: 'codex-app-server' })
  const events = await manager.execution.listEvents(task.taskId)
  expect(events).toMatchObject({ ok: true, data: { items: expect.arrayContaining([
    expect.objectContaining({ eventType: 'AgentActivity', source: 'codex-runtime', operation: 'tool.Edit' }),
    expect.objectContaining({ eventType: 'HostExecutionEvent', operation: 'tool.Edit', status: 'completed' })
  ]) } })
  await expect(manager.send(build(chat, approved))).rejects.toThrow()
  expect((await requests()).some((record) => record.id === 901 && record.result?.success === false)).toBe(true)
  await rm(join(project, 'codex-output.txt'))
})

it('invalidates Codex edit authority on cancel and records the terminated task', async () => {
  const chat = newChat('local')
  const approved = await approve(chat, await plan(chat))
  await manager.send(build(chat, approved))
  const requesting = await waitingEdit(chat)
  await manager.stop(chat.id)
  manager.approve(chat.id, requesting, 'allow')
  await vi.waitFor(async () => expect((await tasks(chat))[0]?.status).toBe('cancelled'), { timeout: 7000 })
  await expect(readFile(join(project, 'codex-output.txt'), 'utf8')).rejects.toThrow('ENOENT')
  expect((await requests()).some((request) => request.method === 'turn/interrupt')).toBe(true)
})

it('rejects a symlinked edit outside the approved workspace without requesting a write approval', async () => {
  const redirect = join(project, 'redirect')
  await symlink(fixture.root, redirect)
  try {
    const chat = newChat('local')
    const approved = await approve(chat, await plan(chat, 'Check outside scope'))
    await manager.send(build(chat, approved))
    await vi.waitFor(() => expect(chat.status).toBe('error'), { timeout: 5000 })
    expect(manager.items(chat.id)).toContainEqual(expect.objectContaining({ kind: 'tool', name: 'Edit', status: 'error', error: expect.stringContaining('outside the approved') }))
    expect((await tasks(chat))[0]?.status).toBe('failed')
    await expect(readFile(join(fixture.root, 'outside-edit.txt'), 'utf8')).rejects.toThrow('ENOENT')
  } finally { await rm(redirect) }
})

it('rejects a Build after the approved workspace is replaced', async () => {
  const chat = newChat('local')
  const approved = await approve(chat, await plan(chat))
  const prior = project + '-prior'
  await rename(project, prior)
  await mkdir(project)
  try {
    await expect(manager.send(build(chat, approved))).rejects.toThrow('approval')
    expect(await tasks(chat)).toEqual([])
  } finally {
    await rm(project, { recursive: true })
    await rename(prior, project)
  }
})


it('binds an approved Codex Build to the selected Git worktree', async () => {
  const repo = join(fixture.root, 'git-project')
  await mkdir(repo)
  await writeFile(join(repo, 'greeting.txt'), 'Worktree fixture')
  for (const args of [['init', '-q'], ['add', 'greeting.txt'],
    ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'base']]) {
    execFileSync('git', args, { cwd: repo })
  }
  store.projects.push({ id: 'git-fixture', name: 'Git fixture', path: repo, createdAt: Date.now(), isGit: true })
  const chat = newChat('worktree', 'git-fixture')
  const review = await plan(chat)
  expect(review.scope).toMatchObject({ runtimeId: 'codex-app-server', workspace: 'worktree', worktreeId: chat.worktree?.branch })
  expect(chat.worktree?.path).toBeTruthy()
  await manager.send(build(chat, await approve(chat, review)))
  manager.approve(chat.id, await waitingEdit(chat), 'allow')
  await idle(chat)
  expect(await readFile(join(chat.worktree!.path, 'codex-output.txt'), 'utf8')).toBe('approved fixture\n')
  await expect(readFile(join(repo, 'codex-output.txt'), 'utf8')).rejects.toThrow('ENOENT')
})

it('rejects an approval after switching from Codex to Galaxy Native', async () => {
  const chat = newChat('local')
  const approved = await approve(chat, await plan(chat))
  const native = manager.models().find((item) => item.subscription === 'Default')!
  await manager.update(chat.id, { modelKey: native.key })
  await expect(manager.send(build(chat, approved))).rejects.toThrow('approval')
  expect(await tasks(chat)).toEqual([])
})


it('uses an explicitly selected project memory revision in another Codex chat for one turn', async () => {
  const source = newChat('local')
  const target = newChat('local')
  const otherPath = join(fixture.root, 'other-project')
  await mkdir(otherPath)
  await writeFile(join(otherPath, 'greeting.txt'), 'Another project')
  store.projects.push({ id: 'codex-memory-other', name: 'Other project', path: otherPath, createdAt: Date.now(), isGit: false })
  const other = newChat('local', 'codex-memory-other')
  const selected = 'Codex selected convention: fern-4821'
  const unselected = 'Codex unselected convention: maple-1783'
  for (const content of [selected, unselected]) {
    const prepared = await projectMemory.prepare(manager.memoryProject(source.id), source.id, { action: 'add', content })
    await projectMemory.confirm(source.projectId!, source.id, prepared.token)
  }
  const entry = (await projectMemory.view(target.projectId!)).entries.find((item) => item.content === selected)!
  const send = async (chat: Chat, text: string) => {
    await manager.send({ chatId: chat.id, text, attachments: [] })
    await idle(chat)
  }
  await send(target, 'Warm the existing Codex thread')
  expect(store.doc(target.id).engine.codexThreadId).toBeTruthy()
  await projectMemory.sharing(target.projectId!, 'codex-app-server', true)
  const recipient = await manager.memoryGrantRecipient(target.id)
  const refs = [{ id: entry.id, revision: entry.revision }]
  await projectMemory.grant(recipient, refs)
  await projectMemory.sharing(other.projectId!, 'codex-app-server', true)
  await expect(projectMemory.grant(await manager.memoryGrantRecipient(other.id), refs)).rejects.toThrow('stale')

  const before = (await requests()).length
  await send(source, 'Ask from another chat before the target responds')
  await send(target, 'Apply the project convention if shared')
  expect(store.doc(target.id).engine.codexThreadId).toBeUndefined()
  expect(manager.items(target.id)).toContainEqual(expect.objectContaining({ kind: 'assistant', text: 'Codex used the selected convention.' }))
  expect(JSON.stringify(manager.items(target.id))).not.toContain(selected)
  await send(target, 'Check the following turn')
  await send(other, 'Check a different project')

  const traffic = (await requests()).slice(before)
  expect(traffic.filter(record => record.method === 'turn/start').map(record => JSON.stringify(record.params.input).includes(selected)))
    .toEqual([false, true, false, false])
  expect(JSON.stringify(traffic)).not.toContain(unselected)
  expect(traffic.filter(record => record.method === 'thread/start' && record.params.ephemeral)).toHaveLength(1)
  expect((await projectMemory.view(target.projectId!)).audits).toEqual([expect.objectContaining({
    recipient, state: 'attached', entries: [expect.objectContaining({ id: entry.id, revision: entry.revision })]
  })])
})

it.each(['honor', 'ignore'])('checks effective MCP settings before any thread (%s overrides)', async (mode) => {
  const file = join(project, 'fixture-mcp-override')
  await writeFile(file, mode)
  try {
    const chat = newChat()
    const before = (await requests()).length
    await manager.send({ chatId: chat.id, text: 'Read greeting.txt', attachments: [] })
    await vi.waitFor(() => expect(mode === 'honor' ? manager.items(chat.id).some(i => i.kind === 'turn') : chat.status === 'error').toBe(true))
    const traffic = (await requests()).slice(before)
    expect(traffic.filter(r => r.method === 'config/read')).toHaveLength(2)
    expect(traffic.filter(r => r.method === 'thread/start')).toHaveLength(mode === 'honor' ? 1 : 0)
    expect(traffic.filter(r => r.method === 'turn/start')).toHaveLength(mode === 'honor' ? 1 : 0)
  } finally { await rm(file) }
})

it('rejects a prose-only proposal without treating a file mention as approved scope', async () => {
  const chat = newChat('local')
  await manager.send({ chatId: chat.id, text: 'Prose only case', attachments: [], mode: 'plan' })
  await vi.waitFor(() => expect(chat.status).toBe('error'))
  expect(chat.error).toContain('without submitting a proposal')
  await expect(readFile(planDraftPath(chat.id))).rejects.toMatchObject({ code: 'ENOENT' })
})
