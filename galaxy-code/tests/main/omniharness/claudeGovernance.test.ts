import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { store } from '../../../src/main/store'
import { projectMemory } from '../../../src/main/omniharness/memory'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import type { Chat, SendInput, ToolItem } from '@shared/types'
import type { ProposalReview } from '@shared/proposals'

type Handler = (input: Record<string, unknown>) => Promise<unknown>
type StubTool = { name: string; handler: Handler }
type StubOptions = {
  tools?: unknown[]
  systemPrompt?: string | { append?: string }
  persistSession?: boolean
  resume?: string
  strictMcpConfig?: boolean
  settingSources?: unknown[]
  env?: Record<string, string | undefined>
  mcpServers?: Record<string, { tools: StubTool[] }>
}
const fixture = vi.hoisted(() => ({
  root: '',
  calls: [] as StubOptions[],
  results: [] as unknown[],
  patch: '*** Begin Patch\n*** Add File: approved.txt\n+approved fixture\n*** End Patch'
}))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  tool: (name: string, _description: string, _schema: unknown, handler: Handler) => ({ name, handler }),
  createSdkMcpServer: (config: { tools: StubTool[] }) => config,
  query: ({ options }: { options: StubOptions }) => ({ close: vi.fn(), [Symbol.asyncIterator]: async function* () {
    fixture.calls.push(options)
    const tools = options.mcpServers?.omniharness?.tools ?? []
    const instructions = typeof options.systemPrompt === 'string' ? options.systemPrompt : options.systemPrompt?.append ?? ''
    if (!tools.length) {
      yield { type: 'system', subtype: 'init', session_id: 'fixture-claude-session' }
    }
    const plan = tools.find((tool) => tool.name === 'save_plan')
    const edit = tools.find((tool) => tool.name === 'edit')
    if (plan) {
      fixture.results.push(await plan.handler({ markdown: '---\nname: Claude fixture\n---\n## 任务目标\nAdd approved fixture\n' }))
    } else if (edit) {
      fixture.results.push(await edit.handler({ patch: fixture.patch }))
    } else if (tools.length) {
      const read = tools.find((tool) => tool.name === 'read')
      if (!read) throw new Error('Expected a governed read tool')
      fixture.results.push(await read.handler({ path: 'existing.txt' }))
      fixture.results.push(await read.handler({ path: '../outside.txt' }))
    }
    const text = instructions.includes('Claude selected convention: cedar-2046')
      ? 'Claude used the selected convention.' : 'Claude fixture done'
    yield { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } }
    yield { type: 'result', subtype: 'success' }
  } })
}))
vi.mock('../../../src/main/services/bridge', () => ({
  BRIDGE_SERVER_NAME: 'galaxy',
  bridge: { register: async () => ({ url: 'http://127.0.0.1/fixture', dispose: () => {} }) }
}))
vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-claude-fixture'
}))
vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false }, shell: {}, BrowserWindow: {}, dialog: {},
  nativeImage: {}, session: {}, WebContentsView: {}, net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))
vi.mock('../../../src/main/services/openrouter', async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  streamChat: vi.fn(() => { throw new Error('Unexpected model call') }),
  generateTitle: vi.fn(async () => 'Fixture')
}))

let project: string
beforeAll(async () => {
  fixture.root = await realpath(await mkdtemp(join(tmpdir(), 'omni-claude-governance-')))
  project = join(fixture.root, 'project')
  await mkdir(project)
  await mkdir(join(fixture.root, 'home'))
  await writeFile(join(project, 'existing.txt'), 'original\n')
  store.init()
  vi.spyOn(store, 'providerKey').mockImplementation((id) => id === 'anthropic' ? 'fixture-anthropic-key' : null)
  store.projects.push({ id: 'claude-fixture', name: 'Claude fixture', path: project, createdAt: Date.now(), isGit: false })
  manager.connect(() => {}, () => {})
})
afterAll(async () => {
  store.flushSync()
  vi.restoreAllMocks()
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

function newChat(projectId = 'claude-fixture'): Chat {
  const model = manager.models().find((entry) => entry.subscription === 'Claude')
  if (!model) throw new Error('Claude model unavailable')
  return manager.create({ projectId, modelKey: model.key, effort: null, ultra: false, fast: false,
    permissionMode: 'ask', workspace: 'local' })
}
async function idle(chat: Chat) {
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('idle'), { timeout: 7000 })
}
async function plan(chat: Chat): Promise<ProposalReview> {
  await manager.send({ chatId: chat.id, text: 'Plan a fixture edit', attachments: [], mode: 'plan' })
  await idle(chat)
  const review = await manager.reviewProposal(chat.id, planDraftPath(chat.id))
  if (!review?.scope) throw new Error('Missing Claude proposal scope')
  return review
}
async function approve(chat: Chat, review: ProposalReview) {
  if (review.scope?.permission !== 'controlled-edit') {
    review = (await manager.reviseProposalPermission(chat.id, review.document.versions.at(-1)!, 'controlled-edit'))!
  }
  const version = review.document.versions.at(-1)!
  return manager.decideProposal(chat.id, { decision: 'approve',
    proposal: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash },
    expectedApprovalId: review.latestApproval?.approvalId ?? null, scope: review.scope! })
}
function build(chat: Chat, approval: Awaited<ReturnType<typeof approve>>): SendInput {
  const { proposalId, version, contentHash, approvalId } = approval
  return { chatId: chat.id, text: 'Build', attachments: [], plan: planDraftPath(chat.id),
    proposal: { proposalId, version, contentHash, approvalId } }
}
async function waitingEdit(chat: Chat): Promise<string> {
  await vi.waitFor(() => expect(chat.status, chat.error).toBe('awaiting'), { timeout: 7000 })
  const item = manager.items(chat.id).find((item): item is ToolItem =>
    item.kind === 'tool' && item.name === 'Edit' && item.status === 'awaiting')
  if (!item?.approval) throw new Error('Missing Edit approval')
  return item.approval.id
}
async function tasks(chat: Chat) {
  const result = await manager.execution.listTasks({ chatId: chat.id })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.items
}

it('binds Claude plan approval and gates each host write with a diff', async () => {
  const chat = newChat()
  const review = await plan(chat)
  expect(review.scope?.runtimeId).toBe('claude-agent-sdk')
  expect(review.document.versions.at(-1)).toMatchObject({ createdByRuntime: 'claude-agent-sdk', version: 1 })
  const approved = await approve(chat, review)
  await manager.send(build(chat, approved))
  const approvalId = await waitingEdit(chat)
  await expect(readFile(join(project, 'approved.txt'), 'utf8')).rejects.toThrow('ENOENT')
  expect(manager.items(chat.id)).toContainEqual(expect.objectContaining({ kind: 'tool', name: 'Edit',
    status: 'awaiting', meta: expect.objectContaining({ diffs: expect.any(Array) }) }))
  expect((await tasks(chat))[0]).toMatchObject({ runtimeId: 'claude-agent-sdk', status: 'running' })
  manager.approve(chat.id, approvalId, 'allow')
  await idle(chat)
  expect(await readFile(join(project, 'approved.txt'), 'utf8')).toBe('approved fixture')
  expect((await tasks(chat))[0]).toMatchObject({ runtimeId: 'claude-agent-sdk', status: 'completed' })
  await expect(manager.send(build(chat, approved))).rejects.toThrow()
  for (const options of fixture.calls) {
    expect(options).toMatchObject({ tools: [], strictMcpConfig: true, settingSources: [],
      env: expect.objectContaining({ ANTHROPIC_API_KEY: 'fixture-anthropic-key' }) })
  }
  await rm(join(project, 'approved.txt'))
})

it('invalidates pending Claude host writes on cancellation', async () => {
  const chat = newChat()
  const approved = await approve(chat, await plan(chat))
  await manager.send(build(chat, approved))
  const approvalId = await waitingEdit(chat)
  await manager.stop(chat.id)
  manager.approve(chat.id, approvalId, 'allow')
  await vi.waitFor(async () => expect(['cancelled', 'recovery_required']).toContain((await tasks(chat))[0]?.status), { timeout: 7000 })
  await expect(readFile(join(project, 'approved.txt'), 'utf8')).rejects.toThrow('ENOENT')
}, 12000)

it('rejects a Claude Build when the approved workspace has been replaced', async () => {
  const chat = newChat()
  const approved = await approve(chat, await plan(chat))
  const prior = project + '-prior'
  await rename(project, prior)
  await mkdir(project)
  try {
    await expect(manager.send(build(chat, approved))).rejects.toThrow()
    expect(await tasks(chat)).toEqual([])
  } finally {
    await rm(project, { recursive: true })
    await rename(prior, project)
  }
})

it('keeps Claude Ask read-only and rejects paths outside the workspace', async () => {
  const chat = newChat()
  const start = fixture.results.length
  await manager.send({ chatId: chat.id, text: 'Read the fixture', attachments: [], mode: 'ask' })
  await idle(chat)
  const options = fixture.calls.at(-1)!
  expect(Object.values(options.mcpServers ?? {}).flatMap((server) => server.tools.map((tool) => tool.name)).sort())
    .toEqual(['list', 'read'])
  expect(fixture.results.slice(start)).toEqual([
    expect.objectContaining({ content: [expect.objectContaining({ text: expect.stringContaining('original') })] }),
    expect.objectContaining({ isError: true })
  ])
  expect(await tasks(chat)).toEqual([])
})


it('shares only the selected memory into another Claude chat and keeps its following turn clean', async () => {
  const source = newChat()
  const target = newChat()
  const otherPath = join(fixture.root, 'other-project')
  await mkdir(otherPath)
  store.projects.push({ id: 'claude-memory-other', name: 'Other project', path: otherPath, createdAt: Date.now(), isGit: false })
  const other = newChat('claude-memory-other')
  const selected = 'Claude selected convention: cedar-2046'
  const unselected = 'Claude unselected convention: fir-7064'
  for (const content of [selected, unselected]) {
    const prepared = await projectMemory.prepare(source.projectId!, source.id, { action: 'add', content })
    await projectMemory.confirm(source.projectId!, source.id, prepared.token)
  }
  const entry = (await projectMemory.view(target.projectId!)).entries.find((item) => item.content === selected)!
  const send = async (chat: Chat, text: string, mode?: 'ask') => {
    await manager.send({ chatId: chat.id, text, attachments: [], mode })
    await idle(chat)
  }
  await send(target, 'Warm the existing Claude session')
  expect(store.doc(target.id).engine.claudeSessionId).toBeTruthy()
  const recipient = await manager.memoryGrantRecipient(target.id)
  const refs = [{ id: entry.id, revision: entry.revision }]
  await projectMemory.sharing(target.projectId!, recipient.runtimeId, true)
  await projectMemory.grant(recipient, refs)
  await projectMemory.sharing(other.projectId!, recipient.runtimeId, true)
  await expect(projectMemory.grant(await manager.memoryGrantRecipient(other.id), refs)).rejects.toThrow('stale')

  const before = fixture.calls.length
  await send(source, 'Ask from a different chat in the same project', 'ask')
  await send(target, 'Apply the shared project convention')
  expect(store.doc(target.id).engine.claudeSessionId).toBeUndefined()
  expect(manager.items(target.id)).toContainEqual(expect.objectContaining({ kind: 'assistant', text: 'Claude used the selected convention.' }))
  expect(JSON.stringify(manager.items(target.id))).not.toContain(selected)
  await send(target, 'Check the following turn')
  await send(other, 'Check a different project')
  const calls = fixture.calls.slice(before)
  expect(calls.map(call => JSON.stringify(call.systemPrompt ?? '').includes(selected))).toEqual([false, true, false, false])
  expect(calls[1]).toMatchObject({ persistSession: false })
  expect(calls[1].resume).toBeUndefined()
  expect(calls[2].resume).toBeUndefined()
  expect(JSON.stringify(calls)).not.toContain(unselected)

  await projectMemory.grant(recipient, refs)
  await send(target, 'Apply the explicitly shared convention in Ask', 'ask')
  expect(JSON.stringify(fixture.calls.at(-1)?.systemPrompt)).toContain(selected)
  expect((await projectMemory.view(target.projectId!)).audits).toEqual(Array(2).fill(expect.objectContaining({
    recipient, state: 'attached', entries: [expect.objectContaining({ id: entry.id, revision: entry.revision })]
  })))
})
