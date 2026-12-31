import type { ProposalRef } from './proposals'

export type ScopeClass = 'expected' | 'unexpected' | 'uncertain' | 'unchanged'
export interface ScopeRow {
  path: string | null
  classification: ScopeClass
  reason: string
  evidence: { eventId: string; observedAt: string; beforeSnapshotId: string; afterSnapshotId: string } | null
}
export interface ScopeVerification {
  taskId: string
  workspaceId: string | null
  proposal: ProposalRef | null
  approvalId: string | null
  expectedPaths: string[]
  complete: boolean
  coverage: 'checkpoint' | 'partial' | 'unknown'
  rows: ScopeRow[]
  notes: string[]
}
export interface TaskEvidenceQuery { title?: string; cursor?: string; limit?: number }
export interface TaskEvidenceItem {
  taskId: string
  chatId: string
  title: string | null
  status: string
  createdAt: string
  proposal: ProposalRef
}
export interface TaskEvidencePage { items: TaskEvidenceItem[]; nextCursor: string | null }
export interface ScopeVerificationApi {
  history(chatId: string, query?: TaskEvidenceQuery): Promise<TaskEvidencePage>
  inspect(chatId: string, taskId: string): Promise<ScopeVerification>
}
