import { randomUUID } from 'node:crypto'
import { diffLines } from 'diff'
import type {
  ApprovalRecord, ApprovalRevocationReason, ApprovalScope, ProposalBuildBinding, ProposalBuildRequest, ProposalDecisionInput,
  ProposalDocument, ProposalRef, ProposalReview, ProposalVersion, TaskPermission
} from '@shared/proposals'
import { isTaskPermission } from '@shared/proposals'
import { freezeSnapshot } from '../runtime/capabilityModel'
import { latestApproval, latestVersion, normalizeProposalContent, proposalContentHash, sameRef, sameScope } from './proposalModel'
import { ProposalRepository } from './proposalRepository'
import { readPlanDraft, replaceReviewedDraft } from './planDraft'
import { assertHandoffPermission, reviseHandoffPermission } from './runtimeHandoff'
import type { ProposalComparisonRequest, IntentPreview } from '@shared/b7C01'

export interface ProposalContext {
  readonly chatId: string
  readonly projectId: string | null
  readonly scope: ApprovalScope | null
  readonly knownProposalId?: string
}

export type ProposalContextSource = ProposalContext | (() => ProposalContext)

function resolveContext(source: ProposalContextSource): ProposalContext {
  return typeof source === 'function' ? source() : source
}

type VersionContext = Pick<ProposalVersion, 'createdByRuntime' | 'taskContext'>

export interface ApprovedBuild {
  readonly binding: ProposalBuildBinding
  readonly content: string
}

function assertOwner(document: ProposalDocument, context: ProposalContext): void {
  if (document.proposal.chatId !== context.chatId || document.proposal.projectId !== context.projectId ||
      context.knownProposalId && document.proposal.proposalId !== context.knownProposalId) {
    throw new Error('Proposal belongs to a different chat or project.')
  }
}

function assertExisting(document: ProposalDocument | null, context: ProposalContext): void {
  if (document) assertOwner(document, context)
  else if (context.knownProposalId) throw new Error('Persisted proposal history is missing. Recovery is required.')
}

function assertLatest(document: ProposalDocument, ref: ProposalRef): void {
  if (!sameRef(latestVersion(document), ref)) throw new Error('Proposal version or hash is stale. Review the latest version.')
}

function approval(
  version: ProposalVersion, decision: ApprovalRecord['decision'], scope: ApprovalScope,
  prior: ApprovalRecord | null, by: ApprovalRecord['approvedBy'], reason?: ApprovalRevocationReason
): ApprovalRecord {
  const now = new Date().toISOString()
  return {
    approvalId: randomUUID(), proposalId: version.proposalId, version: version.version,
    proposalVersion: version.version, contentHash: version.contentHash, decision,
    status: { approve: 'approved', reject: 'rejected', revoke: 'revoked', supersede: 'superseded' }[decision] as ApprovalRecord['status'],
    decidedAt: now, approvedAt: decision === 'approve' ? now : null, approvedBy: by,
    approvalScope: scope, previousApprovalId: prior?.approvalId ?? null,
    ...(reason ? { reason } : {})
  }
}

function appendVersion(current: ProposalDocument | null, context: ProposalContext, draft: string, origin: VersionContext, permission: TaskPermission = 'read-only'): ProposalDocument {
  const content = normalizeProposalContent(draft)
  if (!content.trim()) throw new Error('The plan draft is empty.')
  const proposalId = current?.proposal.proposalId ?? randomUUID()
  const version = (current?.proposal.latestVersion ?? 0) + 1
  const now = new Date().toISOString()
  const entry: ProposalVersion = {
    proposalId, version, content, permission, contentHash: proposalContentHash(content), parentVersion: version === 1 ? null : version - 1,
    createdAt: now, ...origin
  }
  const approvals = [...(current?.approvals ?? [])]
  const prior = current && latestApproval(current)
  if (current && prior) approvals.push(approval(latestVersion(current), 'supersede', prior.approvalScope, prior, 'system'))
  return {
    schemaVersion: 1,
    proposal: { proposalId, chatId: context.chatId, projectId: context.projectId,
      createdAt: current?.proposal.createdAt ?? now, latestVersion: version, status: 'awaiting-approval' },
    versions: [...(current?.versions ?? []), entry], approvals
  }
}

/** The sole proposal/approval lifecycle in Main. No renderer-supplied plan content is executable. */
export class ProposalManager {
  constructor(
    private readonly repository: ProposalRepository,
    private readonly invalidated: (chatId: string) => void | Promise<void> = () => {},
    private readonly readDraft: (chatId: string) => Promise<string | null> = readPlanDraft
  ) {}

  async review(contextSource: ProposalContextSource, capture: boolean | (() => boolean) = true): Promise<ProposalReview | null> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (existing, save) => {
      const context = resolveContext(contextSource)
      assertExisting(existing, context)
      let draft: string | null = null
      let draftError: string | undefined
      try {
        draft = await this.readDraft(context.chatId)
      } catch (err) {
        if (!existing) throw err
        draftError = err instanceof Error ? err.message : String(err)
      }
      let document = existing
      if ((typeof capture === 'function' ? capture() : capture) && draft?.trim() &&
          (!existing || proposalContentHash(draft) !== latestVersion(existing).contentHash)) {
        document = await save(appendVersion(existing, context, draft, {
          createdByRuntime: existing ? 'user' : 'legacy', taskContext: { sourceUserItemId: null, userGoal: '' }
        }))
        if (existing) await this.invalidated(context.chatId)
      }
      if (!document) return null
      const currentContext = resolveContext(contextSource)
      const record = latestApproval(document)
      const draftMatches = draft !== null && proposalContentHash(draft) === latestVersion(document).contentHash
      return freezeSnapshot({
        document, scope: currentContext.scope ? { ...currentContext.scope, permission: latestVersion(document).permission } : null, draftMatches, ...(draftError ? { draftError } : {}), latestApproval: record,
        canBuild: draftMatches && !latestVersion(document).permissionUnconfirmed && !!currentContext.scope && record?.status === 'approved' && sameScope(record.approvalScope, { ...currentContext.scope, permission: latestVersion(document).permission })
      })
    })
  }

  /** A Plan turn is a revision, so an earlier approval cannot survive a failed or interrupted correction. */
  async beginRevision(contextSource: ProposalContextSource): Promise<ProposalDocument | null> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (existing, save) => {
      const context = resolveContext(contextSource)
      assertExisting(existing, context)
      const draft = await this.readDraft(context.chatId)
      let next = existing
      if (draft?.trim() && (!existing || proposalContentHash(draft) !== latestVersion(existing).contentHash)) {
        next = appendVersion(existing, context, draft, { createdByRuntime: 'legacy', taskContext: { sourceUserItemId: null, userGoal: '' } })
      }
      const prior = next && latestApproval(next)
      if (next && prior?.status === 'approved') next = {
        ...next, proposal: { ...next.proposal, status: 'revoked' },
        approvals: [...next.approvals, approval(latestVersion(next), 'revoke', prior.approvalScope, prior, 'system', 'revision_started')]
      }
      if (next && next !== existing) {
        next = await save(next)
        await this.invalidated(context.chatId)
      }
      return next
    })
  }

  /** Scheme A: immediately revoke an unused active approval when the chat's runtime changes. */
  async revokeUnusedForRuntimeChange(
    contextSource: ProposalContextSource,
    isConsumed: (approvalId: string) => Promise<boolean>
  ): Promise<ApprovalRecord | null> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (existing, save) => {
      const context = resolveContext(contextSource)
      if (!existing) return null
      assertOwner(existing, context)
      const prior = latestApproval(existing)
      if (!prior || prior.status !== 'approved') return null
      if (await isConsumed(prior.approvalId)) return null
      const entry = approval(latestVersion(existing), 'revoke', prior.approvalScope, prior, 'system', 'runtime_changed')
      await save({ ...existing, proposal: { ...existing.proposal, status: 'revoked' }, approvals: [...existing.approvals, entry] })
      await this.invalidated(context.chatId)
      return freezeSnapshot(entry)
    })
  }

  async capturePlan(contextSource: ProposalContextSource, origin: VersionContext): Promise<ProposalVersion> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current, save) => {
      const context = resolveContext(contextSource)
      assertExisting(current, context)
      const draft = await this.readDraft(context.chatId)
      if (draft === null) throw new Error('Plan draft is missing.')
      const next = await save(appendVersion(current, context, draft, origin))
      if (current) await this.invalidated(context.chatId)
      return latestVersion(next)
    })
  }

  /** A handoff creates a new unapproved proposal in an empty target chat. */
  async createHandoff(contextSource: ProposalContextSource, content: string, userGoal: string,
    writeDraft: () => Promise<() => Promise<void>>, permission: TaskPermission = 'read-only'): Promise<ProposalRef> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current, save) => {
      const context = resolveContext(contextSource)
      if (current || context.knownProposalId || !context.scope || await this.readDraft(context.chatId) !== null) {
        throw new Error('交接目标已有方案或草稿。')
      }
      if (!isTaskPermission(permission)) throw new Error('Invalid task permission.')
      const next = appendVersion(null, context, normalizeProposalContent(content), {
        createdByRuntime: 'user', taskContext: { sourceUserItemId: null, userGoal }
      }, permission)
      const cleanup = await writeDraft()
      try {
        const version = latestVersion(await save(next))
        return { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash }
      } catch (error) { await cleanup(); throw error }
    })
  }

  async revisePermission(contextSource: ProposalContextSource, ref: ProposalRef, permission: TaskPermission): Promise<ProposalVersion> {
    if (!isTaskPermission(permission)) throw new Error('Invalid task permission.')
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current, save) => {
      const context = resolveContext(contextSource)
      if (!current) throw new Error('Proposal not found.')
      assertOwner(current, context)
      assertLatest(current, ref)
      const latest = latestVersion(current)
      const draft = await this.readDraft(context.chatId)
      if (draft === null || proposalContentHash(draft) !== latest.contentHash) throw new Error('Plan draft changed. Review the new version first.')
      const content = reviseHandoffPermission(latest.content, permission)
      if (content !== latest.content) await replaceReviewedDraft(context.chatId, latest.content, content)
      const next = await save(appendVersion(current, context, content, {
        createdByRuntime: 'user', taskContext: latest.taskContext
      }, permission))
      await this.invalidated(context.chatId)
      return latestVersion(next)
    })
  }

  async decide(contextSource: ProposalContextSource, input: ProposalDecisionInput): Promise<ApprovalRecord> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current, save) => {
      const context = resolveContext(contextSource)
      if (!current) throw new Error('Review a saved proposal before approval.')
      assertOwner(current, context)
      assertLatest(current, input.proposal)
      const version = latestVersion(current)
      if (input.decision !== 'revoke' && (version.permissionUnconfirmed || !isTaskPermission(version.permission))) throw new Error('Review the task permission in a new version first.')
      if (input.decision === 'approve') assertHandoffPermission(version.content, version.permission)
      const prior = latestApproval(current)
      if ((prior?.approvalId ?? null) !== input.expectedApprovalId) throw new Error('Approval changed. Refresh the proposal review.')
      if (!['approve', 'reject', 'revoke'].includes(input.decision)) throw new Error('Invalid approval decision.')
      if (input.decision === 'revoke') {
        if (prior?.status !== 'approved' || !sameScope(prior.approvalScope, input.scope)) throw new Error('No matching active approval to revoke.')
      } else {
        if (!context.scope || !sameScope({ ...context.scope, permission: version.permission }, input.scope)) throw new Error('Runtime or workspace selection changed. Review the proposal again.')
        const draft = await this.readDraft(context.chatId)
        if (draft === null || proposalContentHash(draft) !== input.proposal.contentHash) throw new Error('Plan draft changed. Review the new version first.')
        if (input.decision === 'approve' && prior?.status === 'rejected') throw new Error('Rejected proposals require a new version.')
        const currentContext = resolveContext(contextSource)
        if (!currentContext.scope || !sameScope({ ...currentContext.scope, permission: version.permission }, input.scope)) {
          throw new Error('Runtime or workspace selection changed. Review the proposal again.')
        }
      }
      const entry = approval(latestVersion(current), input.decision, input.scope, prior, 'local-user', input.decision === 'revoke' ? 'user_revoked' : undefined)
      await save({ ...current, proposal: { ...current.proposal, status: entry.status }, approvals: [...current.approvals, entry] })
      if (prior?.status === 'approved') await this.invalidated(context.chatId)
      return freezeSnapshot(entry)
    })
  }

  async hasProposal(contextSource: ProposalContextSource): Promise<boolean> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current) => {
      const context = resolveContext(contextSource)
      assertExisting(current, context)
      if (current) return true
      return (await this.readDraft(context.chatId)) !== null
    })
  }

  getVersion(chatId: string, version: number): Promise<ProposalVersion | undefined> {
    return this.repository.transaction(chatId, (current) => current?.versions.find((entry) => entry.version === version))
  }

  getDocument(chatId: string): Promise<ProposalDocument | null> {
    return this.repository.get(chatId)
  }

  draftMatches(chatId: string, ref: ProposalRef): Promise<boolean> {
    return this.repository.transaction(chatId, async (current) => {
      if (!current) return false
      const version = current.versions.find((entry) => sameRef(entry, ref))
      if (!version || version.version !== current.proposal.latestVersion) return false
      const draft = await this.readDraft(chatId)
      return draft !== null && proposalContentHash(draft) === version.contentHash
    })
  }

  async getPreview(contextSource: ProposalContextSource, ref: ProposalRef): Promise<IntentPreview | null> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, (current) => {
      const context = resolveContext(contextSource)
      if (!current) return null
      assertOwner(current, context)
      if (ref.proposalId !== current.proposal.proposalId) throw new Error('Proposal belongs to a different chat or project.')
      const version = current.versions.find((entry) => entry.version === ref.version)
      if (!version) return null
      if (!sameRef(version, ref)) throw new Error('Proposal version hash is stale.')
      const headings = ['任务目标', '预期结果', '主要步骤', '预计文件或模块', '技术假设', '不确定性', '前次理解错误', '纠错类别']
      const sections = new Map<string, string[]>()
      let active: string | null = null
      for (const line of version.content.split(/\r?\n/)) {
        const heading = /^##\s+(.+?)\s*$/.exec(line)?.[1]
        if (heading) { active = headings.includes(heading) ? heading : null; if (active && !sections.has(active)) sections.set(active, []); continue }
        if (active) sections.get(active)!.push(line)
      }
      const value = (name: string): string | null => {
        const lines = sections.get(name)
        if (!lines) return null
        const text = lines.join('\n').trim()
        return text || null
      }
      const list = (name: string): readonly string[] | null => {
        const text = value(name)
        return text ? text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '').trim()).filter(Boolean) : null
      }
      const categoryText = value(headings[7])?.trim()
      const correctionCategory = ['misunderstanding', 'goal-mismatch', 'missing-requirement', 'outcome-change'].includes(categoryText ?? '')
        ? categoryText as 'misunderstanding' | 'goal-mismatch' | 'missing-requirement' | 'outcome-change' : null
      return freezeSnapshot({ version, previewMarkdown: version.content, summary: {
        goal: value(headings[0]), expectedOutcome: value(headings[1]), steps: list(headings[2]),
        expectedFiles: list(headings[3])?.map((label) => /^\.\.?\/(?:[^/]+\/)*[^/]+\.[A-Za-z0-9]+$|^(?:src|tests|resources)\/(?:[^/]+\/)*[^/]+\.[A-Za-z0-9]+$/.test(label) && !label.includes('..')
          ? { kind: 'path' as const, relativePath: label } : { kind: 'module' as const, label }) ?? null,
        assumptions: list(headings[4]), uncertainties: list(headings[5]),
        previousMisunderstanding: value(headings[6]), correctionCategory
      } })
    })
  }

  async compareRefs(input: ProposalComparisonRequest): Promise<{ type: 'added' | 'removed' | 'unchanged'; text: string }[]> {
    if (input.from.proposalId !== input.to.proposalId) throw new Error('Proposal references conflict.')
    return this.repository.transaction(input.chatId, (current) => {
      if (!current) throw new Error('Proposal version not found.')
      if (current.proposal.proposalId !== input.from.proposalId || current.proposal.chatId !== input.chatId) throw new Error('Proposal references conflict.')
      const from = current.versions.find((v) => v.version === input.from.version)
      const to = current.versions.find((v) => v.version === input.to.version)
      if (!from || !to) throw new Error('Proposal version not found.')
      if (!sameRef(from, input.from) || !sameRef(to, input.to)) throw new Error('Proposal version hash is stale.')
      return diffLines(from.content, to.content).map((part) => ({ type: part.added ? 'added' : part.removed ? 'removed' : 'unchanged', text: part.value }))
    })
  }

  async compare(chatId: string, from: number, to: number): Promise<{ type: 'added' | 'removed' | 'unchanged'; text: string }[]> {
    return this.repository.transaction(chatId, (current) => {
      const first = current?.versions.find((entry) => entry.version === from)
      const second = current?.versions.find((entry) => entry.version === to)
      if (!first || !second) throw new Error('Proposal version not found.')
      return diffLines(first.content, second.content).map((part) => ({
        type: part.added ? 'added' : part.removed ? 'removed' : 'unchanged', text: part.value
      }))
    })
  }

  /** Validate and reserve admission while the per-chat transaction is held. Return an object
   * containing a started engine promise so the lock is released before the engine completes. */
  async withApproved<T>(contextSource: ProposalContextSource, request: ProposalBuildRequest, admit: (build: ApprovedBuild) => T): Promise<T> {
    const initialContext = resolveContext(contextSource)
    return this.repository.transaction(initialContext.chatId, async (current) => {
      const context = resolveContext(contextSource)
      if (!current) throw new Error('Build requires a saved proposal and approval.')
      assertOwner(current, context)
      assertLatest(current, request)
      const version = latestVersion(current)
      if (version.permissionUnconfirmed || !isTaskPermission(version.permission)) throw new Error('Task permission requires a new review.')
      assertHandoffPermission(version.content, version.permission)
      const record = latestApproval(current)
      if (!record || record.status !== 'approved' || record.approvalId !== request.approvalId ||
          !context.scope || !sameScope(record.approvalScope, { ...context.scope, permission: version.permission })) throw new Error('Build requires an active approval for this version and runtime.')
      const draft = await this.readDraft(context.chatId)
      if (draft === null || proposalContentHash(draft) !== version.contentHash || proposalContentHash(version.content) !== request.contentHash) {
        throw new Error('Plan content changed after review. Build was refused.')
      }
      const currentContext = resolveContext(contextSource)
      if (!currentContext.scope || !sameScope(record.approvalScope, { ...currentContext.scope, permission: version.permission })) {
        throw new Error('Build requires an active approval for this version and runtime.')
      }
      return admit(freezeSnapshot({
        binding: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash,
          approvalId: record.approvalId, approvalScope: record.approvalScope }, content: version.content
      }))
    })
  }
}
