import { isUnverifiedExperimentalRuntime, RUNTIME_UI_META, type RuntimeId } from '@shared/omniharness'
import { SUBSCRIPTION_ACCOUNT, type AccountId, type ResolvedModel, type Subscription } from '@shared/types'
import type { Locale } from './i18n'

export type ClaudeConfirmationReason = 'switch' | 'session-resume' | 'handoff'

/** Strictly maps subscription identifier to RuntimeId. Never inspects model display names. */
export function runtimeIdForSubscription(subscription: Subscription | null | undefined): RuntimeId | null {
  if (!subscription) return null
  if (subscription === 'Default') return 'galaxy-native'
  if (subscription === 'Claude') return 'claude-agent-sdk'
  if (subscription === 'Codex') return 'codex-app-server'
  if (SUBSCRIPTION_ACCOUNT[subscription] === 'opencode') return 'opencode-acp'
  return null
}

/** Strictly maps account identifier to RuntimeId. */
export function runtimeIdForAccount(accountId: AccountId | null | undefined): RuntimeId | null {
  if (accountId === 'claude') return 'claude-agent-sdk'
  if (accountId === 'codex') return 'codex-app-server'
  if (accountId === 'opencode') return 'opencode-acp'
  return null
}

export function isClaudeRuntimeSubscription(subscription: Subscription | null | undefined): boolean {
  return isUnverifiedExperimentalRuntime(runtimeIdForSubscription(subscription))
}

export function isClaudeRuntimeModel(model: Pick<ResolvedModel, 'subscription'> | null | undefined): boolean {
  return isClaudeRuntimeSubscription(model?.subscription)
}

export function claudeScopeKey(chatId?: string | null): string {
  return chatId ? `chat:${chatId}` : 'draft'
}

export function runtimeDisplayName(runtimeId: RuntimeId): string {
  return RUNTIME_UI_META[runtimeId]?.displayName ?? runtimeId
}

export interface ClaudeUnverifiedCopy {
  readonly tagShort: string
  readonly tagFull: string
  readonly persistentBadge: string
  readonly modalTitle: string
  readonly modalIntro: string
  readonly modalRisksIntro: string
  readonly modalRisks: readonly string[]
  readonly modalTempHint: string
  readonly modalAlternativeHint: string
  readonly modalGovernanceNote: string
  readonly resumeNotice: string
  readonly handoffNotice: string
  readonly memoryNotice: string
  readonly runtimeStatusNotice: string
  readonly settingsNote: string
  readonly cancelLabel: string
  readonly confirmLabel: string
  readonly viewDetailsLabel: string
  readonly closeLabel: string
}

const ZH_COPY: ClaudeUnverifiedCopy = {
  tagShort: '未经真实验证',
  tagFull: '实验性 · 未经真实验证',
  persistentBadge: 'Claude · 未经真实验证',
  modalTitle: 'Claude 功能尚未经过真实验证',
  modalIntro: 'OmniHarness 已接入 Claude Agent SDK，但目前尚未完成真实 API 推理及完整执行流程的验证。',
  modalRisksIntro: '使用过程中可能出现以下问题：',
  modalRisks: [
    '请求失败或无法正常执行任务',
    '工具调用与权限提示行为异常',
    '任务取消、恢复或状态记录不符合预期',
    '使用真实 API 时可能产生费用'
  ],
  modalTempHint: '建议仅在临时项目中进行尝试，避免直接用于重要开发任务。',
  modalAlternativeHint: '如需使用已经完成部分真实验收的运行环境，可以选择 Codex 或 OpenCode。',
  modalGovernanceNote: '说明：确认实验性风险仅允许切换或尝试使用 Claude，不代表 API 已配置、不代表通过真实验证，也不会批准任何任务或文件编辑权限。',
  resumeNotice: '检测到正在恢复已有 Claude 会话，本次会话首次实际使用前仍需重新确认实验性风险。',
  handoffNotice: '目标 Runtime 为 Claude Agent SDK（实验性 · 未经真实验证），尚未完成真实 API 推理验收；即使交接或确认风险，仍需目标方案独立审批。',
  memoryNotice: 'Claude Agent SDK 尚未经过真实验证。授权或共享记忆不代表已配置 API、不代表通过真实验收，也不替代任务审批。',
  runtimeStatusNotice: '已接入 Claude Agent SDK，但当前未完成真实 API 推理及完整执行流程验收（validation_state: unverified）。接入、配置与真实验收为独立状态，请勿将本状态视为可生产使用。',
  settingsNote: '使用 Settings → Providers 中的 Anthropic API key。当前尚未完成真实 API 推理与完整执行流程验收。',
  cancelLabel: '取消并返回',
  confirmLabel: '我已了解风险，继续使用',
  viewDetailsLabel: '查看风险说明',
  closeLabel: '关闭'
}

const EN_COPY: ClaudeUnverifiedCopy = {
  tagShort: 'Unverified',
  tagFull: 'Experimental · Unverified',
  persistentBadge: 'Claude · Unverified',
  modalTitle: 'Claude Agent SDK is unverified',
  modalIntro: 'OmniHarness integrates the Claude Agent SDK, but live API inference and full execution flows have not been verified yet.',
  modalRisksIntro: 'You may encounter the following issues:',
  modalRisks: [
    'Requests may fail or tasks may not execute properly',
    'Tool calls and permission prompts may behave unexpectedly',
    'Task cancellation, recovery, or status recording may not match expectations',
    'Using a real Anthropic API key may incur billing charges'
  ],
  modalTempHint: 'Try this only in a temporary project; avoid using it directly on important development work.',
  modalAlternativeHint: 'If you need a runtime with partial live acceptance already completed, choose Codex or OpenCode instead.',
  modalGovernanceNote: 'Note: Acknowledging this risk only allows switching to or attempting Claude. It does not mean an API key is configured, does not mark Claude as verified, and does not approve any task or file edit.',
  resumeNotice: 'Resuming an existing Claude session requires fresh confirmation for this app session before its first actual request.',
  handoffNotice: 'The target runtime is Claude Agent SDK (Experimental · Unverified). Live API inference is not verified, and independent proposal approval is still required in the target session.',
  memoryNotice: 'Claude Agent SDK is unverified. Granting or sharing memory does not configure an API key, verify live inference, or replace task approval.',
  runtimeStatusNotice: 'Claude Agent SDK is integrated, but live API inference and full execution verification have not been completed (validation_state: unverified). Integration, configuration, and live verification are separate states.',
  settingsNote: 'Uses the Anthropic API key from Settings → Providers. Live API inference and full execution verification have not been completed.',
  cancelLabel: 'Cancel and go back',
  confirmLabel: 'I understand the risks, continue',
  viewDetailsLabel: 'View risk details',
  closeLabel: 'Close'
}

export function getClaudeUnverifiedCopy(locale: Locale): ClaudeUnverifiedCopy {
  return locale === 'zh-CN' ? ZH_COPY : EN_COPY
}
