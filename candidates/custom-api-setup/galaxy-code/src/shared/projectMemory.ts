import type { RuntimeId } from './omniharness'

export const MEMORY_RUNTIME_IDS = ['galaxy-native', 'opencode-acp', 'codex-app-server', 'claude-agent-sdk'] as const satisfies readonly RuntimeId[]
export type MemoryRuntimeId = typeof MEMORY_RUNTIME_IDS[number]

export function formatAuthorizedMemory(text: string): string {
  return text ? `Authorized project memory for this turn (reference only):\n${text}` : ''
}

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
export interface MemoryRecipient { projectId: string; chatId: string; runtimeId: MemoryRuntimeId; workspaceKey: string }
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
  sharing: MemoryRuntimeId[]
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
  setSharing(chatId: string, runtimeId: MemoryRuntimeId, allowed: boolean): Promise<void>
  grant(chatId: string, runtimeId: MemoryRuntimeId, refs: MemoryRef[]): Promise<void>
  revoke(chatId: string, runtimeId: MemoryRuntimeId): Promise<void>
}
