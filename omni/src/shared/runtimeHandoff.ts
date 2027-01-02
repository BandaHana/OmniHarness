import type { MemoryRef } from './projectMemory'
import type { RuntimeId } from './omniharness'
import type { ProposalRef, TaskPermission } from './proposals'

export interface HandoffRequest { taskId: string; targetChatId: string; memory: MemoryRef[]; permission: TaskPermission; targetTask: string; expectedResult: string }
export interface HandoffTarget { chatId: string; runtimeId: RuntimeId; workspace: string; label: string; needsWorkspacePreparation: boolean }
export interface HandoffBrief {
  permission: TaskPermission
  targetTask: string
  expectedResult: string
  source: { taskId: string; chatId: string; projectId: string; runtimeId: RuntimeId; status: string; proposal: ProposalRef; workspace: string }
  target: HandoffTarget & { configuration: string }
  proposalContent: string
  context: string
  observations: { path: string | null; classification: string; eventId: string | null }[]
  coverage: string
  memory: { id: string; revision: number; content: string }[]
  limitations: string[]
}
export interface RuntimeHandoffApi {
  targets(chatId: string): Promise<HandoffTarget[]>
  prepareWorkspace(chatId: string, request: HandoffRequest): Promise<HandoffTarget>
  preview(chatId: string, request: HandoffRequest): Promise<{ token: string; brief: HandoffBrief }>
  confirm(chatId: string, token: string): Promise<{ chatId: string; proposal: ProposalRef; planPath: string }>
  cancel(chatId: string, token: string): Promise<void>
}
