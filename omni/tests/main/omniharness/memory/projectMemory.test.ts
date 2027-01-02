import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { ProjectMemoryService } from '../../../../src/main/omniharness/memory/projectMemoryService'
import type { MemoryRecipient } from '@shared/projectMemory'

let root: string
let service: ProjectMemoryService
const taskId = randomUUID()
const target: MemoryRecipient = { projectId: 'a', chatId: 'chat-a', runtimeId: 'galaxy-native', workspaceKey: 'workspace-a' }
const create = () => new ProjectMemoryService(() => root, (id) => ['a', 'b'].includes(id), async (id) => id === taskId ? 'a' : null)
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'omni-memory-')); service = create() })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
async function add(text = 'Use the shared formatter') {
  const p = await service.prepare('a', target.chatId, { action: 'add', content: text })
  await service.confirm('a', target.chatId, p.token)
  return (await service.view('a')).entries.at(-1)!
}
describe('Project memory', () => {
  it('requires the exact current handoff grant and rejects revoked or changed memory', async () => {
    const item = await add()
    const refs = [{ id: item.id, revision: item.revision, digest: createHash('sha256').update(item.content).digest('hex') }]
    await service.sharing('a', target.runtimeId, true)
    await service.grant(target, refs.map(({ id, revision }) => ({ id, revision })))
    await expect(service.assertHandoffGrant(target, refs)).resolves.toBeUndefined()
    await expect(service.assertHandoffGrant({ ...target, projectId: 'b' }, refs)).rejects.toThrow()
    await service.revoke('a', target.chatId, target.runtimeId)
    await expect(service.assertHandoffGrant(target, refs)).rejects.toThrow()
    await service.grant(target, refs.map(({ id, revision }) => ({ id, revision })))
    const edit = await service.prepare('a', target.chatId, { action: 'update', id: item.id, expectedRevision: 1, content: 'changed', status: 'current' })
    await service.confirm('a', target.chatId, edit.token)
    await expect(service.assertHandoffGrant(target, refs)).rejects.toThrow()
  })

  it('isolates projects and persists confirmed revisions across restart without touching legacy files', async () => {
    const legacy = join(root, 'MEMORY.md')
    await writeFile(legacy, 'legacy')
    expect((await service.view('a')).entries).toEqual([])
    const prepared = await service.prepare('a', target.chatId, { action: 'add', content: 'A fact' })
    expect((await service.view('a')).entries).toEqual([])
    await expect(service.confirm('b', target.chatId, prepared.token)).rejects.toThrow()
    await expect(service.confirm('a', 'other-chat', prepared.token)).rejects.toThrow()
    await service.confirm('a', target.chatId, prepared.token)
    await expect(service.confirm('a', target.chatId, prepared.token)).rejects.toThrow()
    const reopened = create()
    expect((await reopened.view('a')).entries[0]).toMatchObject({ content: 'A fact', revision: 1, confidence: 'user-confirmed' })
    expect((await reopened.view('b')).entries).toEqual([])
    expect(await readFile(legacy, 'utf8')).toBe('legacy')
  })
  it('rejects competing revisions, preserves creation time, marks stale and deletes content', async () => {
    const item = await add()
    const change = { action: 'update' as const, id: item.id, expectedRevision: 1, content: 'Updated', status: 'stale' as const }
    const a = await service.prepare('a', target.chatId, change)
    const b = await service.prepare('a', target.chatId, change)
    await service.confirm('a', target.chatId, a.token)
    await expect(service.confirm('a', target.chatId, b.token)).rejects.toThrow('conflict')
    const updated = (await service.view('a')).entries[0]
    expect(updated).toMatchObject({ revision: 2, status: 'stale', createdAt: item.createdAt })
    const del = await service.prepare('a', target.chatId, { action: 'delete', id: item.id, expectedRevision: 2 })
    await service.confirm('a', target.chatId, del.token)
    expect((await service.view('a')).entries[0]).toMatchObject({ revision: 3, status: 'deleted', content: '' })
  })
  it('validates task provenance and keeps suggestions ephemeral until confirmed', async () => {
    await expect(service.suggest('b', 'claim', taskId)).rejects.toThrow('another project')
    const suggestion = await service.suggest('a', 'Task finding', taskId)
    expect((await service.view('a')).entries).toEqual([])
    await expect(service.prepare('b', target.chatId, { action: 'add', content: suggestion.content, suggestionId: suggestion.id })).rejects.toThrow()
    const p = await service.prepare('a', target.chatId, { action: 'add', content: suggestion.content, suggestionId: suggestion.id })
    await service.confirm('a', target.chatId, p.token)
    expect((await service.view('a')).entries[0].source).toEqual({ kind: 'task', taskId })
    expect((await create().view('a')).suggestions).toEqual([])
  })
  it('fails closed on corrupt data and unknown projects', async () => {
    await add()
    const file = (await readdir(root)).find((f) => f.endsWith('.json'))!
    await writeFile(join(root, file), '{invalid')
    await expect(service.view('a')).rejects.toThrow()
    await expect(service.prepare('a', target.chatId, { action: 'add', content: 'overwrite' })).rejects.toThrow()
    await expect(service.view('unknown')).rejects.toThrow('unavailable')
  })
  it('requires allowlist and exact recipient, revision, and a single turn for all supported runtimes', async () => {
    const item = await add()
    const refs = [{ id: item.id, revision: item.revision }]
    const send = vi.fn(async (text: string) => text)
    expect(await service.dispatch(target, 'turn-1', null, null, send)).toBe('')
    await expect(service.grant(target, refs)).rejects.toThrow('not allowed')
    for (const runtimeId of ['galaxy-native', 'opencode-acp', 'codex-app-server', 'claude-agent-sdk'] as const) {
      const recipient = { ...target, runtimeId }
      await service.sharing('a', runtimeId, true)
      await service.grant(recipient, refs)
      expect(await service.dispatch(recipient, 'turn-2', taskId, 1, send)).toContain(item.content)
      expect(service.hasGrant(recipient.chatId, 'turn-2')).toBe(true)
      expect(service.hasGrant(recipient.chatId, 'turn-3')).toBe(false)
      expect(await service.dispatch(recipient, 'turn-3', taskId, 1, send)).toBe('')
    }
    const audits = (await service.view('a')).audits
    expect(audits).toHaveLength(4)
    expect(audits[0]).toMatchObject({ taskId, generation: 1, state: 'attached', entries: [{ id: item.id, revision: 1, digest: expect.any(String) }] })
    expect(JSON.stringify(audits)).not.toContain(item.content)
    expect((await create().view('a')).audits).toHaveLength(4)
  })
  it('invalidates on revocation, changed workspace, stale revision or changed authority', async () => {
    const item = await add()
    const refs = [{ id: item.id, revision: 1 }]
    await service.sharing('a', target.runtimeId, true)
    await service.grant(target, refs)
    await service.revoke('a', target.chatId, target.runtimeId)
    const send = vi.fn(async (text: string) => text)
    expect(await service.dispatch(target, 't', null, null, send)).toBe('')
    await service.grant(target, refs)
    expect(await service.dispatch({ ...target, workspaceKey: 'other' }, 't', null, null, send)).toBe('')
    expect(await service.dispatch(target, 't', null, null, send)).toBe('')
    await service.grant(target, refs)
    expect(await service.dispatch(target, 't', null, null, send, async () => false)).toBe('')
    expect((await service.view('a')).audits.at(-1)?.state).toBe('failed')
    await service.grant(target, refs)
    const edit = await service.prepare('a', target.chatId, { action: 'update', id: item.id, expectedRevision: 1, content: 'Old', status: 'stale' })
    await service.confirm('a', target.chatId, edit.token)
    expect(await service.dispatch(target, 't', null, null, send)).toBe('')
    await expect(service.grant(target, refs)).rejects.toThrow('stale')
  })
  it('blocks likely credentials and records transport failure without claiming model use', async () => {
    const secret = await add('api_key=abcdefghijklmnop')
    await service.sharing('a', target.runtimeId, true)
    await expect(service.grant(target, [{ id: secret.id, revision: 1 }])).rejects.toThrow('credentials')
    const item = await add()
    await service.grant(target, [{ id: item.id, revision: 1 }])
    await expect(service.dispatch(target, 'turn', null, null, async () => { throw new Error('transport') })).rejects.toThrow('transport')
    expect((await service.view('a')).audits.at(-1)?.state).toBe('failed')
  })
})
