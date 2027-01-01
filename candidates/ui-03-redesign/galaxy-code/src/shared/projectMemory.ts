import type { RuntimeId } from './omniharness'

export type MemoryStatus = 'current' | 'stale' | 'deleted'
export type MemorySource = { kind: 'user' } | { kind: 'chat'; chatId: string } | { kind: 'task'; taskId: string }
export interface ProjectMemoryEntry {
  id: string
  revision: number
  content: string
  source: MemorySource
  confidence: 'user-confirmed'
  status: MemoryStatus
  createdAt: string
  updatedAt: string
}
export interface MemoryRef { id: string; revision: number }
export interface MemorySuggestion { id: string; content: string; source: MemorySource; createdAt: string }
export interface MemoryRecipient { projectId: string; chatId: string; runtimeId: RuntimeId; workspaceKey: string }
export interface MemoryAudit {
  id: string
  recipient: MemoryRecipient
  turnId: string
  taskId: string | null
  generation: number | null
  grantId: string
  entries: { id: string; revision: number; digest: string }[]
  state: 'prepared' | 'attached' | 'failed'
  at: string
}
export interface MemoryView {
  entries: ProjectMemoryEntry[]
  suggestions: MemorySuggestion[]
  sharing: RuntimeId[]
  audits: MemoryAudit[]
}
export type MemoryEdit =
  | { action: 'add'; content: string; suggestionId?: string }
  | { action: 'update'; id: string; expectedRevision: number; content: string; status: 'current' | 'stale' }
  | { action: 'delete'; id: string; expectedRevision: number }
export interface ProjectMemoryApi {
  view(chatId: string): Promise<MemoryView>
  prepareEdit(chatId: string, edit: MemoryEdit): Promise<{ token: string; edit: MemoryEdit }>
  confirmEdit(chatId: string, token: string): Promise<void>
  setSharing(chatId: string, runtimeId: RuntimeId, allowed: boolean): Promise<void>
  grant(chatId: string, runtimeId: RuntimeId, refs: MemoryRef[]): Promise<void>
  revoke(chatId: string, runtimeId: RuntimeId): Promise<void>
}
