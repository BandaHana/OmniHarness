import { join } from 'node:path'
import { z } from 'zod'
import type { ExperienceSearchItem, ExperienceSearchQuery } from '@shared/executionExperience'
import { store } from '../../store'
import { ExecutionTaskRepository } from '../governance/taskRepository'
import { ProposalRepository } from '../collaboration/proposalRepository'
import { boundProposal } from '../verification/scopeVerification'
import { latestApproval } from '../collaboration/proposalModel'
import { runtimeCapabilityRegistry } from '../runtime/capabilityRegistry'
import { estimateTask } from './estimate'

const tasks = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))
const proposals = new ProposalRepository(() => join(store.dataDir, 'omniharness', 'proposals'))

export const experience = {
  async estimate(taskId: string, generation: number) {
    z.number().int().positive().parse(generation)
    const task = await tasks.get(taskId)
    const events = await tasks.events(taskId)
    if (generation !== task.executionGeneration) return { ...estimateTask(task, [], [], Date.now()),
      kind: 'unknown' as const, confidence: 'unknown' as const, remaining: null, reason: '任务代次已变化。' }
    if (task.status !== 'running' || !task.projectId) return estimateTask(task, events, [], Date.now())
    const candidates = (await tasks.list({ projectId: task.projectId })).filter((t) =>
      t.status === 'completed' && t.runtimeId === task.runtimeId && t.taskId !== task.taskId).slice(0, 100)
    const checked = await Promise.all(candidates.map(async (t) => {
      const events = await tasks.events(t.taskId)
      const lifecycle = events.filter((e) => e.taskId === t.taskId && e.runtimeId === t.runtimeId &&
        e.source === 'host' && e.evidence === 'host-recorded' && e.operation === 'task.lifecycle')
      return lifecycle.some((e) => e.status === 'running' && e.metadata.generation === t.executionGeneration - 1) && lifecycle.some((e) => e.status === 'completed' && e.metadata.generation === t.executionGeneration) ? t : null
    }))
    const estimate = estimateTask(task, events, checked.filter((t): t is NonNullable<typeof t> => t !== null), Date.now())
    if (generation !== task.executionGeneration) return { ...estimate, kind: 'unknown' as const,
      confidence: 'unknown' as const, remaining: null, reason: '任务代次已变化。' }
    return estimate
  },
  async projection(taskId: string, currentScope: import('@shared/proposals').ApprovalScope | null) {
    const task = await tasks.get(taskId)
    const doc = await proposals.get(task.chatId).catch(() => null)
    const bound = boundProposal(task, doc)
    const latest = doc ? latestApproval(doc, task.proposal.version) : null
    let admission: 'consumed' | 'revoked' | 'superseded' | 'scope-changed' | 'unknown' = 'unknown'
    if (bound && latest) {
      const { sameScope } = await import('../collaboration/proposalModel')
      admission = latest.status === 'revoked' ? 'revoked' : latest.status === 'superseded' ||
        latest.approvalId !== task.proposal.approvalId ? 'superseded' :
        !currentScope ? 'unknown' : !sameScope(latest.approvalScope, currentScope) ? 'scope-changed' : 'consumed'
    }
    const snapshot = await runtimeCapabilityRegistry.historical(task.executionCapabilitySnapshotId ?? task.capabilitySnapshotId).catch(() => null)
    const current = runtimeCapabilityRegistry.latest(task.runtimeId)
    const valid = snapshot?.runtimeId === task.runtimeId && snapshot.configurationFingerprint === (task.executionCapabilityFingerprint ?? task.capabilityFingerprint) ? snapshot : null
    return { taskId, generation: task.executionGeneration, approval: { id: task.proposal.approvalId,
      version: task.proposal.version, hash: task.proposal.contentHash, historical: bound ? 'approved' as const : 'unknown' as const, admission },
      capability: { bound: valid ? { id: valid.capabilitySnapshotId, runtimeId: valid.runtimeId, policyVersion: valid.policyVersion, observedAt: valid.observedAt } : null,
        latestObserved: current ? { id: current.capabilitySnapshotId, policyVersion: current.policyVersion, observedAt: current.observedAt } : null } }
  },
  async search(projectId: string, raw: ExperienceSearchQuery) {
    const query = z.strictObject({ query: z.string().trim().min(1).max(200), cursor: z.string().max(220).optional(),
      limit: z.number().int().min(1).max(100).default(30) }).parse(raw)
    if (!store.project(projectId)) throw new Error('项目不可用。')
    const words = query.query.toLocaleLowerCase().split(/\s+/)
    const matches = (text: string) => words.every((word) => text.toLocaleLowerCase().includes(word))
    const items: ExperienceSearchItem[] = []
    for (const chat of store.chatList().filter((c) => c.projectId === projectId && !c.side)) {
      const text = store.peekChatItems(chat.id).filter((i) => i.kind === 'user' || i.kind === 'assistant').map((i) => i.text).join('\n')
      if (matches(chat.title + '\n' + text)) items.push({ kind: 'chat', id: chat.id, chatId: chat.id,
        title: chat.title, updatedAt: new Date(chat.updatedAt).toISOString(), runtimeId: null })
    }
    for (const task of await tasks.list({ projectId })) {
      const bound = boundProposal(task, await proposals.get(task.chatId).catch(() => null))
      const title = bound?.version.taskContext.userGoal.trim()
      if (title && matches(title)) items.push({ kind: 'task', id: task.taskId, chatId: task.chatId, title,
        updatedAt: task.updatedAt, runtimeId: task.runtimeId })
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || (a.kind + ':' + a.id).localeCompare(b.kind + ':' + b.id))
    const key = (i: ExperienceSearchItem) => i.kind + ':' + i.id
    const index = query.cursor ? items.findIndex((i) => key(i) === query.cursor) : -1
    if (query.cursor && index < 0) throw new Error('搜索游标已失效。')
    const page = items.slice(index + 1, index + 1 + query.limit)
    return { items: page, nextCursor: index + 1 + page.length < items.length ? key(page.at(-1)!) : null }
  }
}
