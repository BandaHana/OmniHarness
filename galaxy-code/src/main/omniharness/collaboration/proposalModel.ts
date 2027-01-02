import { createHash } from 'node:crypto'
import { z } from 'zod'
import { RUNTIME_IDS } from '@shared/omniharness'
import type { ApprovalRecord, ApprovalScope, ProposalDocument, ProposalRef, ProposalVersion } from '@shared/proposals'

/** Normalize line endings only. Preserve all other Markdown characters, including whitespace. */
export function normalizeProposalContent(content: string): string {
  return content.replace(/\r\n?/g, '\n')
}

export function proposalContentHash(content: string): string {
  return createHash('sha256').update(normalizeProposalContent(content), 'utf8').digest('hex')
}

const id = z.string().min(1)
const version = z.number().int().positive()
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const runtime = z.enum(RUNTIME_IDS)
const time = z.iso.datetime()
const permission = z.enum(['read-only', 'controlled-edit'])
const status = z.enum(['approved', 'rejected', 'revoked', 'superseded'])
const ref = { proposalId: id, version, contentHash: hash }
const scopeSchema = z.strictObject({
  permission: permission.optional().transform((value) => value ?? 'read-only'), projectId: id.nullable(), chatId: id, runtimeId: runtime, workspace: z.enum(['local', 'worktree']), worktreeId: id.nullable(), configurationFingerprint: hash.optional()
})
const documentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  proposal: z.strictObject({
    proposalId: id, projectId: id.nullable(), chatId: id, createdAt: time, latestVersion: version,
    status: z.enum(['awaiting-approval', 'approved', 'rejected', 'revoked', 'superseded'])
  }),
  versions: z.array(z.strictObject({
    ...ref, content: z.string().min(1), permission: permission.optional(), permissionUnconfirmed: z.literal(true).optional(), parentVersion: version.nullable(), createdAt: time,
    createdByRuntime: z.enum([...RUNTIME_IDS, 'user', 'legacy']),
    taskContext: z.strictObject({ sourceUserItemId: id.nullable(), userGoal: z.string() })
  }).transform((entry) => ({ ...entry, permission: entry.permission ?? 'read-only',
    ...(!entry.permission ? { permissionUnconfirmed: true as const } : {}) }))).min(1),
  approvals: z.array(z.strictObject({
    ...ref, approvalId: id, proposalVersion: version,
    decision: z.enum(['approve', 'reject', 'revoke', 'supersede']), status,
    decidedAt: time, approvedAt: time.nullable(), approvedBy: z.enum(['local-user', 'system']),
    approvalScope: scopeSchema, previousApprovalId: id.nullable(),
    reason: z.enum(['runtime_changed', 'revision_started', 'user_revoked']).optional()
  }))
})

export function sameRef(a: ProposalRef, b: ProposalRef): boolean {
  return a.proposalId === b?.proposalId && a.version === b.version && a.contentHash === b.contentHash
}

function permissionValid(value: unknown): boolean { return value === 'read-only' || value === 'controlled-edit' }

export function sameScope(a: ApprovalScope, b: ApprovalScope): boolean {
  return !a.permissionUnconfirmed && !b?.permissionUnconfirmed && a.permission === b?.permission && permissionValid(a.permission) && a.projectId === b?.projectId && a.chatId === b.chatId && a.runtimeId === b.runtimeId &&
    a.workspace === b.workspace && a.worktreeId === b.worktreeId && a.configurationFingerprint === b.configurationFingerprint
}

export function latestVersion(document: ProposalDocument): ProposalVersion {
  return document.versions[document.versions.length - 1]
}

export function latestApproval(document: ProposalDocument, number = document.proposal.latestVersion): ApprovalRecord | null {
  return document.approvals.findLast((entry) => entry.proposalVersion === number) ?? null
}

/** Validate every historic version and approval before returning any data. */
export function parseProposalDocument(input: unknown, chatId: string): ProposalDocument {
  // Only paired legacy records may omit permission. A partially missing binding is corrupt.
  const raw = z.object({
    versions: z.array(z.object({ permission: permission.optional(), permissionUnconfirmed: z.literal(true).optional() })),
    approvals: z.array(z.object({ proposalVersion: version, approvalScope: z.object({ permission: permission.optional() }) }))
  }).parse(input)
  for (const entry of raw.approvals) {
    const target = raw.versions[entry.proposalVersion - 1]
    if (target?.permission && !target.permissionUnconfirmed && !entry.approvalScope.permission) {
      throw new Error('Approval permission is missing.')
    }
  }
  const doc = documentSchema.parse(input)
  const { proposal, versions, approvals } = doc
  if (proposal.chatId !== chatId || proposal.latestVersion !== versions.length) throw new Error('Proposal identity or version index is invalid.')
  for (const [index, entry] of versions.entries()) {
    if (entry.proposalId !== proposal.proposalId || entry.version !== index + 1 ||
        entry.parentVersion !== (index === 0 ? null : index) || !entry.content.trim() ||
        entry.content !== normalizeProposalContent(entry.content) || proposalContentHash(entry.content) !== entry.contentHash) {
      throw new Error(`Proposal version ${index + 1} failed integrity validation.`)
    }
  }
  const previous = new Map<number, ApprovalRecord>()
  const ids = new Set<string>()
  const decisionStatus = { approve: 'approved', reject: 'rejected', revoke: 'revoked', supersede: 'superseded' } as const
  for (const entry of approvals) {
    const target = versions[entry.proposalVersion - 1]
    const prior = previous.get(entry.proposalVersion)
    if (!target || !sameRef(target, entry) || entry.version !== entry.proposalVersion ||
        entry.approvalScope.permission !== target.permission || entry.status !== decisionStatus[entry.decision] || entry.approvalScope.chatId !== chatId ||
        entry.approvalScope.projectId !== proposal.projectId || ids.has(entry.approvalId) ||
        entry.previousApprovalId !== (prior?.approvalId ?? null) ||
        (entry.decision === 'approve' ? entry.approvedAt !== entry.decidedAt : entry.approvedAt !== null) ||
        (entry.decision === 'supersede' ? entry.approvedBy !== 'system' || entry.version === proposal.latestVersion : entry.approvedBy !== 'local-user' && entry.decision !== 'revoke') ||
        prior?.status === 'superseded' ||
        (entry.decision === 'revoke' && prior?.status !== 'approved') ||
        (entry.decision === 'approve' && prior?.status === 'rejected')) {
      throw new Error('Invalid proposal approval history.')
    }
    ids.add(entry.approvalId)
    previous.set(entry.proposalVersion, entry)
  }
  for (const [number, entry] of previous) {
    if (number < proposal.latestVersion && entry.status !== 'superseded') throw new Error('Old approval was not superseded.')
  }
  if (proposal.status !== (latestApproval(doc)?.status ?? 'awaiting-approval')) throw new Error('Invalid proposal status.')
  return doc
}
