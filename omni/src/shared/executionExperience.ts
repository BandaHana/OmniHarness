import type { RuntimeId } from './omniharness'

export interface TaskEstimate {
  taskId: string
  generation: number
  observedAt: string
  expiresAt: string
  kind: 'historical' | 'unknown'
  confidence: 'low' | 'unknown'
  remaining: { minMs: number; maxMs: number } | null
  sampleCount: number
  reason: string
}
export interface TaskEvidenceProjection {
  taskId: string
  generation: number
  approval: { id: string; version: number; hash: string; historical: 'approved' | 'unknown';
    admission: 'consumed' | 'revoked' | 'superseded' | 'scope-changed' | 'unknown' }
  capability: { bound: { id: string; runtimeId: RuntimeId; policyVersion: string; observedAt: string } | null;
    latestObserved: { id: string; policyVersion: string; observedAt: string } | null }
}
export interface ExperienceSearchQuery { query: string; cursor?: string; limit?: number }
export interface ExperienceSearchItem {
  kind: 'chat' | 'task'
  id: string
  chatId: string
  title: string
  updatedAt: string
  runtimeId: RuntimeId | null
}
export interface ExperienceSearchPage { items: ExperienceSearchItem[]; nextCursor: string | null }
export interface ExecutionExperienceApi {
  estimate(taskId: string, generation: number): Promise<TaskEstimate>
  projection(taskId: string): Promise<TaskEvidenceProjection>
  search(chatId: string, query: ExperienceSearchQuery): Promise<ExperienceSearchPage>
}
