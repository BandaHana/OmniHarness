import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { HandoffBrief, HandoffRequest } from '@shared/runtimeHandoff'
import { planDraftPath } from './planDraft'
import type { ProposalRef, TaskPermission } from '@shared/proposals'

const requestSchema = z.strictObject({ taskId: z.uuid(), targetChatId: z.string().min(1).max(200),
  permission: z.enum(['read-only', 'controlled-edit']), targetTask: z.string().trim().min(1).max(4000), expectedResult: z.string().trim().min(1).max(4000),
  memory: z.array(z.strictObject({ id: z.uuid(), revision: z.number().int().positive() })).max(20) })
export const parseHandoffRequest = (raw: HandoffRequest): HandoffRequest => requestSchema.parse(raw)
const digest = (brief: HandoffBrief) => createHash('sha256').update(JSON.stringify(brief)).digest('hex')

/** Main owns short-lived single-use previews. No execution or provider calls occur here. */
export class RuntimeHandoffService {
  private readonly previews = new Map<string, { chatId: string; request: HandoffRequest; hash: string; brief: HandoffBrief; expires: number }>()
  constructor(private readonly read: (chatId: string, request: HandoffRequest) => Promise<HandoffBrief>,
    private readonly deliver: (brief: HandoffBrief) => Promise<ProposalRef>) {}
  async preview(chatId: string, raw: HandoffRequest) {
    const request = parseHandoffRequest(raw)
    const brief = await this.read(chatId, request)
    const token = randomUUID()
    for (const [key, value] of this.previews) if (value.expires < Date.now()) this.previews.delete(key)
    this.previews.set(token, { chatId, request, hash: digest(brief), brief: structuredClone(brief), expires: Date.now() + 300_000 })
    return { token, brief }
  }
  cancel(chatId: string, token: string) {
    if (this.previews.get(token)?.chatId === chatId) this.previews.delete(token)
  }
  confirmation(chatId: string, token: string): HandoffBrief {
    const entry = this.previews.get(token)
    if (!entry || entry.chatId !== chatId || entry.expires < Date.now()) throw new Error('交接预览已失效。')
    return structuredClone(entry.brief)
  }
  async confirm(chatId: string, token: string) {
    this.confirmation(chatId, token)
    const entry = this.previews.get(token)!
    this.previews.delete(token)
    const brief = await this.read(chatId, entry.request)
    if (digest(brief) !== entry.hash) throw new Error('交接内容或目标已变化，请重新预览。')
    return { chatId: brief.target.chatId, proposal: await this.deliver(brief), planPath: planDraftPath(brief.target.chatId) }
  }
}

/** The appended section is part of the newly frozen proposal, never a grant itself. */
export function handoffBindings(content: string): { configuration: string; targetTask: string; expectedResult: string; memory: { id: string; revision: number; digest: string }[] } | null {
  const marker = '\n\n## 交接来源与待核对事项\n'
  const index = content.lastIndexOf(marker)
  if (index < 0) return null
  const data = JSON.parse(content.slice(index + marker.length)) as { target?: { configuration?: unknown; task?: unknown; expectedResult?: unknown }; selectedMemory?: unknown }
  return { configuration: z.string().regex(/^[a-f0-9]{64}$/).parse(data.target?.configuration),
    targetTask: z.string().trim().min(1).max(4000).parse(data.target?.task),
    expectedResult: z.string().trim().min(1).max(4000).parse(data.target?.expectedResult),
    memory: z.array(z.strictObject({ id: z.uuid(), revision: z.number().int().positive(),
      digest: z.string().regex(/^[a-f0-9]{64}$/) })).max(20).parse(data.selectedMemory) }
}

/** The target's scope is reviewed independently of the historical source proposal. */
export function reviseHandoffPermission(content: string, permission: TaskPermission): string {
  const marker = '\n\n## 交接来源与待核对事项\n'
  const index = content.lastIndexOf(marker)
  if (index < 0) return content
  const data = JSON.parse(content.slice(index + marker.length)) as { target?: Record<string, unknown> }
  if (!data.target || typeof data.target !== 'object') throw new Error('交接目标范围无效。')
  const allowed = permission === 'read-only' ? ['read workspace files'] : ['read workspace files', 'request approved workspace edits']
  const prohibited = ['shell', 'external tools', 'outside workspace access', ...(permission === 'read-only' ? ['file changes'] : [])]
  data.target = { ...data.target, permission, allowed, prohibited }
  return content.slice(0, index + marker.length) + JSON.stringify(data, null, 2)
}

export function assertHandoffPermission(content: string, permission: TaskPermission): void {
  const marker = '\n\n## 交接来源与待核对事项\n'
  const index = content.lastIndexOf(marker)
  if (index < 0) return
  const data = JSON.parse(content.slice(index + marker.length)) as { target?: { permission?: unknown } }
  if (data.target?.permission !== permission) throw new Error('交接权限与当前方案不一致，请修订权限。')
}
