import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { MEMORY_RUNTIME_IDS, type MemoryRuntimeId } from '@shared/projectMemory'
import type { MemoryAudit, MemoryEdit, MemoryRecipient, MemoryRef, MemorySource, MemorySuggestion, MemoryView, ProjectMemoryEntry } from '@shared/projectMemory'
import { writeJsonAtomic } from '../../util'

const runtime = z.enum(MEMORY_RUNTIME_IDS)
const source = z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('user') }), z.strictObject({ kind: z.literal('chat'), chatId: z.string().min(1) }), z.strictObject({ kind: z.literal('task'), taskId: z.uuid() })])
const content = z.string().trim().min(1).max(4000)
const ref = z.strictObject({ id: z.uuid(), revision: z.number().int().positive() })
const edit = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('add'), content, suggestionId: z.uuid().optional() }),
  z.strictObject({ action: z.literal('update'), id: z.uuid(), expectedRevision: z.number().int().positive(), content, status: z.enum(['current', 'stale']) }),
  z.strictObject({ action: z.literal('delete'), id: z.uuid(), expectedRevision: z.number().int().positive() })
])
const recipient = z.strictObject({ projectId: z.string().min(1), chatId: z.string().min(1), runtimeId: runtime, workspaceKey: z.string().min(1) })
const entry = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), content: z.string().max(4000), source,
  confidence: z.literal('user-confirmed'), status: z.enum(['current', 'stale', 'deleted']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() })
const audit = z.strictObject({ id: z.uuid(), recipient, turnId: z.string().min(1), taskId: z.uuid().nullable(), generation: z.number().int().positive().nullable(),
  grantId: z.uuid(), entries: z.array(ref.extend({ digest: z.string().regex(/^[a-f0-9]{64}$/) })), state: z.enum(['prepared', 'attached', 'failed']), at: z.iso.datetime() })
const document = z.strictObject({ version: z.literal(1), projectId: z.string().min(1), entries: z.array(entry), sharing: z.array(runtime), audits: z.array(audit) })
type Document = z.infer<typeof document>
type Grant = { id: string; recipient: MemoryRecipient; refs: MemoryRef[]; turnId?: string }
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const sensitive = (text: string) => /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bsk-[A-Za-z0-9_-]{20,}|\bBearer\s+[A-Za-z0-9._-]{16,}|\b(?:password|api[_-]?key|access[_-]?token|secret)\s*[:=]\s*\S{6,}/i.test(text)
const sameRecipient = (a: MemoryRecipient, b: MemoryRecipient) =>
  a.projectId === b.projectId && a.chatId === b.chatId && a.runtimeId === b.runtimeId && a.workspaceKey === b.workspaceKey

/** Single Main writer. All reads, confirmations, policy changes and dispatch checks share one queue. */
export class ProjectMemoryService {
  private tail: Promise<unknown> = Promise.resolve()
  private readonly confirmations = new Map<string, { projectId: string; chatId: string; edit: MemoryEdit; expires: number }>()
  private readonly suggestions = new Map<string, MemorySuggestion & { projectId: string }>()
  private readonly grants = new Map<string, Grant>()
  hasGrant(chatId: string, turnId: string): boolean {
    const grant = this.grants.get(chatId)
    return !!grant && (!grant.turnId || grant.turnId === turnId)
  }
  constructor(private readonly root: () => string, private readonly projectExists: (id: string) => boolean,
    private readonly taskProject: (id: string) => Promise<string | null>) {}

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn)
    this.tail = result.catch(() => {})
    return result
  }
  private async read(projectId: string): Promise<Document> {
    if (!this.projectExists(projectId)) throw new Error('Project is unavailable.')
    const path = join(this.root(), digest(projectId) + '.json')
    let raw: string
    try { raw = await readFile(path, 'utf8') }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, projectId, entries: [], sharing: [], audits: [] }
      throw err
    }
    const data = document.parse(JSON.parse(raw))
    if (data.projectId !== projectId || data.entries.some((e) => e.status !== 'deleted' && !e.content.trim()) ||
        new Set(data.entries.map((e) => e.id)).size !== data.entries.length) throw new Error('Memory integrity check failed.')
    return data
  }
  private save(data: Document) { return writeJsonAtomic(join(this.root(), digest(data.projectId) + '.json'), document.parse(data)) }

  view(projectId: string): Promise<MemoryView> {
    return this.serial(async () => {
      const data = await this.read(projectId)
      return { entries: data.entries, sharing: data.sharing, audits: data.audits,
        suggestions: [...this.suggestions.values()].filter((s) => s.projectId === projectId).map(({ id, content, source, createdAt }) => ({ id, content, source, createdAt })) }
    })
  }
  /** A suggestion is ephemeral and cannot write a memory record. */
  suggest(projectId: string, text: string, taskId?: string, chatId?: string): Promise<MemorySuggestion> {
    return this.serial(async () => {
      await this.read(projectId)
      if (taskId && await this.taskProject(z.uuid().parse(taskId)) !== projectId) throw new Error('Task belongs to another project.')
      if (!taskId && !chatId) throw new Error('A source chat or task is required.')
      const result = { id: randomUUID(), content: content.parse(text), source: (taskId ? { kind: 'task', taskId } : { kind: 'chat', chatId: chatId! }) as MemorySource, createdAt: new Date().toISOString() }
      this.suggestions.set(result.id, { ...result, projectId })
      return result
    })
  }
  prepare(projectId: string, chatId: string, input: MemoryEdit): Promise<{ token: string; edit: MemoryEdit }> {
    return this.serial(async () => {
      const change = edit.parse(input)
      const data = await this.read(projectId)
      this.checkEdit(data, change)
      const token = randomUUID()
      this.confirmations.set(token, { projectId, chatId, edit: change, expires: Date.now() + 300000 })
      return { token, edit: change }
    })
  }
  private checkEdit(data: Document, change: MemoryEdit) {
    if (change.action === 'add') {
      if (change.suggestionId) {
        const suggestion = this.suggestions.get(change.suggestionId)
        if (!suggestion || suggestion.projectId !== data.projectId || suggestion.content !== change.content) throw new Error('Suggestion is unavailable or changed.')
      }
    } else {
      const current = data.entries.find((e) => e.id === change.id)
      if (!current || current.status === 'deleted' || current.revision !== change.expectedRevision) throw new Error('Memory revision conflict.')
    }
  }
  confirm(projectId: string, chatId: string, token: string): Promise<void> {
    return this.serial(async () => {
      const pending = this.confirmations.get(token)
      if (!pending || pending.projectId !== projectId || pending.chatId !== chatId || pending.expires < Date.now()) throw new Error('Memory confirmation is unavailable.')
      this.confirmations.delete(token)
      const data = await this.read(projectId)
      const change = pending.edit
      this.checkEdit(data, change)
      const now = new Date().toISOString()
      if (change.action === 'add') {
        const suggestion = change.suggestionId ? this.suggestions.get(change.suggestionId) : undefined
        if (suggestion?.source.kind === 'task' && await this.taskProject(suggestion.source.taskId) !== projectId) throw new Error('Source task is unavailable.')
        data.entries.push({ id: randomUUID(), revision: 1, content: change.content, source: suggestion?.source ?? { kind: 'user' },
          confidence: 'user-confirmed', status: 'current', createdAt: now, updatedAt: now })
      } else {
        const current = data.entries.find((e) => e.id === change.id)!
        current.revision++
        current.updatedAt = now
        if (change.action === 'delete') { current.status = 'deleted'; current.content = '' }
        else { current.content = change.content; current.status = change.status }
      }
      await this.save(data)
      if (change.action === 'add' && change.suggestionId) this.suggestions.delete(change.suggestionId)
    })
  }
  confirmation(projectId: string, chatId: string, token: string): Promise<MemoryEdit> {
    return this.serial(async () => {
      const pending = this.confirmations.get(token)
      if (!pending || pending.projectId !== projectId || pending.chatId !== chatId || pending.expires < Date.now()) throw new Error('Memory confirmation is unavailable.')
      this.checkEdit(await this.read(projectId), pending.edit)
      return pending.edit
    })
  }
  sharing(projectId: string, id: MemoryRuntimeId, allowed: boolean): Promise<void> {
    return this.serial(async () => {
      runtime.parse(id)
      if (typeof allowed !== 'boolean') throw new Error('Invalid sharing decision.')
      const data = await this.read(projectId)
      data.sharing = data.sharing.filter((r) => r !== id)
      if (allowed) data.sharing.push(id)
      await this.save(data)
      if (!allowed) for (const [key, grant] of this.grants) if (grant.recipient.projectId === projectId && grant.recipient.runtimeId === id) this.grants.delete(key)
    })
  }
  grant(target: MemoryRecipient, refs: MemoryRef[]): Promise<void> {
    return this.serial(async () => {
      recipient.parse(target)
      const selected = z.array(ref).min(1).max(20).parse(refs)
      if (new Set(selected.map((r) => r.id)).size !== selected.length) throw new Error('Duplicate memory reference.')
      const data = await this.read(target.projectId)
      if (!data.sharing.includes(target.runtimeId)) throw new Error('Runtime sharing is not allowed.')
      this.resolve(data, selected)
      this.grants.set(target.chatId, { id: randomUUID(), recipient: { ...target }, refs: selected })
    })
  }
  /** Recheck a handoff's exact selected grant before admitting its approved build. */
  assertHandoffGrant(target: MemoryRecipient, refs: { id: string; revision: number; digest: string }[]): Promise<void> {
    return this.serial(async () => {
      const grant = this.grants.get(target.chatId)
      const data = await this.read(target.projectId)
      if (!grant || !sameRecipient(grant.recipient, target) || !data.sharing.includes(target.runtimeId) ||
          grant.refs.length !== refs.length || refs.some((r, i) => grant.refs[i]?.id !== r.id || grant.refs[i]?.revision !== r.revision)) {
        throw new Error('交接记忆分享已撤回，请重新授权或修订方案。')
      }
      const entries = this.resolve(data, refs)
      if (entries.some((entry, i) => digest(entry.content) !== refs[i].digest)) throw new Error('交接记忆已变化，请重新审阅。')
    })
  }

  previewGrant(target: MemoryRecipient, refs: MemoryRef[]): Promise<ProjectMemoryEntry[]> {
    recipient.parse(target)
    return this.validateSelection(target.projectId, target.runtimeId, refs)
  }
  /** Validate a selection before a workspace exists, without granting access. */
  validateSelection(projectId: string, runtimeId: MemoryRuntimeId, refs: MemoryRef[]): Promise<ProjectMemoryEntry[]> {
    return this.serial(async () => {
      runtime.parse(runtimeId)
      const selected = z.array(ref).min(1).max(20).parse(refs)
      if (new Set(selected.map((r) => r.id)).size !== selected.length) throw new Error('Duplicate memory reference.')
      const data = await this.read(projectId)
      if (!data.sharing.includes(runtimeId)) throw new Error('Runtime sharing is not allowed.')
      return this.resolve(data, selected)
    })
  }
  revoke(projectId: string, chatId: string, id: MemoryRuntimeId): Promise<void> {
    return this.serial(async () => {
      await this.read(projectId)
      const grant = this.grants.get(chatId)
      if (grant?.recipient.projectId === projectId && grant.recipient.runtimeId === runtime.parse(id)) this.grants.delete(chatId)
    })
  }
  private resolve(data: Document, refs: MemoryRef[]): ProjectMemoryEntry[] {
    return refs.map((r) => {
      const item = data.entries.find((e) => e.id === r.id)
      if (!item || item.revision !== r.revision || item.status !== 'current') throw new Error('Memory changed or is stale.')
      if (sensitive(item.content)) throw new Error('Memory may contain credentials and cannot be shared.')
      return item
    })
  }
  /** Invoke the transport while holding the authorization queue. No grant means no projection.
   * Attached means included in the request handed to the transport, never model consumption. */
  async dispatch<T>(target: MemoryRecipient, turnId: string, taskId: string | null, generation: number | null,
    send: (text: string) => Promise<T>, validate: () => Promise<boolean> = async () => true,
    required?: { id: string; revision: number; digest: string }[]): Promise<T> {
    const started = await this.serial(async () => {
      const grant = this.grants.get(target.chatId)
      const denied = (): never => { throw new Error('交接记忆分享或目标工作区已变化，请重新交接。') }
      if (required && (!grant || grant.refs.length !== required.length || required.some((r, i) =>
        grant.refs[i]?.id !== r.id || grant.refs[i]?.revision !== r.revision))) denied()
      if (!grant) return { response: send('') }
      if (!sameRecipient(grant.recipient, target) || grant.turnId && grant.turnId !== turnId) {
        this.grants.delete(target.chatId)
        if (required) denied()
        return { response: send('') }
      }
      const data = await this.read(target.projectId)
      if (!data.sharing.includes(target.runtimeId)) { this.grants.delete(target.chatId); if (required) denied(); return { response: send('') } }
      let items: ProjectMemoryEntry[]
      try { items = this.resolve(data, grant.refs) }
      catch { this.grants.delete(target.chatId); if (required) denied(); return { response: send('') } }
      if (required && items.some((item, i) => digest(item.content) !== required[i].digest)) denied()
      grant.turnId = turnId
      const record: MemoryAudit = { id: randomUUID(), recipient: { ...target }, turnId, taskId, generation, grantId: grant.id,
        entries: items.map((e) => ({ id: e.id, revision: e.revision, digest: digest(e.content) })), state: 'prepared', at: new Date().toISOString() }
      data.audits.push(record)
      await this.save(data)
      if (!await validate()) {
        this.grants.delete(target.chatId)
        record.state = 'failed'
        await this.save(data)
        if (required) denied()
        return { response: send('') }
      }
      const text = items.map((e) => '- [' + e.id + ' r' + e.revision + '] ' + e.content).join('\n')
      try {
        // The prepared record must be durable before the transport receives any content.
        const response = send(text)
        void response.catch(() => {})
        record.state = 'attached'
        await this.save(data)
        return { response: response.catch(async (error: unknown) => {
          await this.serial(async () => {
            const latest = await this.read(target.projectId)
            const found = latest.audits.find((a) => a.id === record.id)
            if (found) { found.state = 'failed'; await this.save(latest) }
          })
          throw error
        }) }
      }
      catch (err) { record.state = 'failed'; await this.save(data); throw err }
    })
    return started.response
  }
}
