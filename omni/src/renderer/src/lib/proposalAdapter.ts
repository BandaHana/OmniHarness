import type {
  BuildBlocker,
  C01ProposalApi,
  C01Result,
  CorrectionCategory,
  CorrectionReceipt,
  CorrectionRequest,
  IntentPreview,
  ProposalComparison,
  ProposalComparisonRequest,
  ProposalReviewState,
  ProposalVersionSummary
} from '@shared/b7C01'
import type { ProposalRef, ProposalStatus } from '@shared/proposals'

/**
 * Frozen C01 v1.1 Renderer adapter.
 *
 * Production mode delegates to `window.galaxy.proposals` ONLY when the four C01
 * IPC methods are actually registered by Preload/Main. It never uses fixtures,
 * never fakes success, and never falls back to `chats.send` or numeric compare.
 */

type C01ErrorCode = Extract<C01Result<never>, { ok: false }>['error']['code']

type OptionalC01ProposalBridge = Partial<
  Pick<C01ProposalApi, 'getPreview' | 'getReviewState' | 'compareRefs' | 'revise'>
>

const UNAVAILABLE_MESSAGE = '当前版本暂不支持正式方案预览与修订接口（等待核心 C01 IPC 接线）。'

export const CORRECTION_CATEGORIES: readonly {
  readonly value: CorrectionCategory
  readonly label: string
  readonly labelEn: string
  readonly hint: string
  readonly hintEn: string
}[] = [
  {
    value: 'misunderstanding',
    label: 'Agent 理解错了',
    labelEn: 'Misunderstanding',
    hint: '指出 Agent 对你原话或需求的误解',
    hintEn: 'Point out where the Agent misread your request'
  },
  {
    value: 'goal-mismatch',
    label: '目标不是我想要的',
    labelEn: 'Goal mismatch',
    hint: '说明实际希望达成的目标方向',
    hintEn: 'Clarify the actual goal you want to achieve'
  },
  {
    value: 'missing-requirement',
    label: '缺少某项要求',
    labelEn: 'Missing requirement',
    hint: '补充方案中遗漏的功能、约束或边界条件',
    hintEn: 'Add missing features, constraints, or edge cases'
  },
  {
    value: 'outcome-change',
    label: '修改预期结果',
    labelEn: 'Outcome change',
    hint: '调整最终输出、文件变化或验收标准',
    hintEn: 'Adjust the expected output, file changes, or acceptance criteria'
  }
] as const

export function getCorrectionCategoryLabel(category: CorrectionCategory | null | undefined, en = false): string {
  if (!category) return en ? 'Unknown' : '未知'
  const entry = CORRECTION_CATEGORIES.find((item) => item.value === category)
  if (!entry) return en ? 'Unknown' : '未知'
  return en ? entry.labelEn : entry.label
}

export function validateCorrectionText(raw: string): { valid: boolean; trimmed: string; error: string | null } {
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return { valid: false, trimmed, error: '请填写纠错说明后再提交。' }
  }
  if (trimmed.length > 4000) {
    return { valid: false, trimmed, error: '纠错说明不能超过 4000 个字符。' }
  }
  return { valid: true, trimmed, error: null }
}

export function sanitizeC01Message(raw: string | undefined | null): string {
  if (!raw || !raw.trim()) return '操作失败，请稍后重试。'
  const cleaned = raw
    .replace(/\b(?:at\s+\S+\s+\([^)]+\)|Error:\s*)/g, '')
    .replace(/(?:\/Users\/|\/home\/|[A-Za-z]:\\)\S+/g, '[路径已隐藏]')
    .replace(/\bproposals\.(?:getPreview|getReviewState|compareRefs|compare|revise|review|decide)\b/g, '方案接口')
    .replace(/\bchats\.(?:send|stop)\b/g, '对话接口')
    .replace(/\bgalaxy:invoke\b/g, '内部通道')
    .trim()
  if (!cleaned) return '操作失败，请稍后重试。'
  return cleaned.length > 240 ? `${cleaned.slice(0, 240)}…` : cleaned
}

export function formatC01Error(code: C01ErrorCode | string, rawMessage?: string): string {
  switch (code) {
    case 'INVALID_ARGUMENT':
      return rawMessage ? sanitizeC01Message(rawMessage) : '提交的参数格式无效，请检查后重试。'
    case 'NOT_FOUND':
      return '未找到对应的方案版本或记录。'
    case 'CONFLICT':
      return '当前方案归属、版本或草稿存在冲突，请刷新后重新检查。'
    case 'UNAVAILABLE':
      return rawMessage?.includes('暂不支持') ? rawMessage : UNAVAILABLE_MESSAGE
    case 'STALE_PROPOSAL':
      return '方案版本已更新，你基于旧版本编写的纠错已保留，请先查看最新版本再决定是否重新提交。'
    case 'BUSY':
      return '当前对话正在生成或有待处理操作，请等待完成或先停止后再试。'
    case 'RUNTIME_UNSUPPORTED':
      return '当前所选运行环境不支持方案修订，请切换回 Galaxy Native 后重试。'
    default:
      return sanitizeC01Message(rawMessage)
  }
}

export interface StatusPresentation {
  readonly label: string
  readonly detail: string
  readonly tone: 'neutral' | 'warn' | 'ok' | 'error'
}

export function formatProposalStatus(status: ProposalStatus, isLatest: boolean, en = false): StatusPresentation {
  if (!isLatest) {
    if (status === 'approved') {
      return {
        label: en ? 'Historical · Previously approved' : '历史版本 · 曾获审批',
        detail: en
          ? 'This historical approval was superseded by a newer version and cannot be used to execute.'
          : '该历史审批已随新版本生成而失效，不能直接用于执行。',
        tone: 'neutral'
      }
    }
    return {
      label: en ? 'Historical · Superseded' : '历史版本 · 已被替代',
      detail: en
        ? 'A newer version exists. This version is read-only for review and comparison.'
        : '已有更新版本，此版本仅供只读回看与差异比较。',
      tone: 'neutral'
    }
  }
  switch (status) {
    case 'approved':
      return {
        label: en ? 'Approved' : '当前版本已审批',
        detail: en
          ? 'Host will still re-verify scope and eligibility before starting execution.'
          : '仍需在启动执行前由宿主再次校验范围与资格。',
        tone: 'ok'
      }
    case 'rejected':
      return {
        label: en ? 'Rejected' : '已拒绝',
        detail: en
          ? 'Submit a correction below to generate a new version.'
          : '请在下方提交纠错以生成新版本。',
        tone: 'error'
      }
    case 'revoked':
      return {
        label: en ? 'Approval revoked' : '审批已撤销',
        detail: en
          ? 'Review and approve again before continuing execution.'
          : '需重新审阅并批准后方可继续执行。',
        tone: 'warn'
      }
    case 'superseded':
      return {
        label: en ? 'Superseded' : '已被替代',
        detail: en ? 'Refresh to inspect the latest version.' : '请刷新查看最新版本。',
        tone: 'neutral'
      }
    case 'awaiting-approval':
    default:
      return {
        label: en ? 'Awaiting approval' : '尚未审批',
        detail: en
          ? 'Review the content below; submit a correction if needed, or independently approve when ready.'
          : '请核对下方内容；如需修改请提交纠错，确认无误后独立批准。',
        tone: 'warn'
      }
  }
}

export function formatBuildBlocker(blocker: BuildBlocker | null, en = false): StatusPresentation | null {
  if (blocker === null) return null
  switch (blocker) {
    case 'approval-required':
      return {
        label: en ? 'Awaiting approval' : '尚未审批',
        detail: en ? 'Independently approve the current version before clicking Build.' : '请先独立批准当前版本，再点击 Build 执行。',
        tone: 'warn'
      }
    case 'approval-consumed':
      return {
        label: en ? 'Approval consumed' : '审批已使用',
        detail: en ? 'This approval is already bound to an execution task and cannot be reused.' : '该批准已绑定过执行任务，不能重复使用。',
        tone: 'neutral'
      }
    case 'rejected':
      return {
        label: en ? 'Not eligible to build' : '不符合当前执行资格',
        detail: en ? 'Current version was rejected. Revise to create a new version first.' : '当前版本已被拒绝，请先修订生成新版本。',
        tone: 'error'
      }
    case 'revoked':
      return {
        label: en ? 'Not eligible to build' : '不符合当前执行资格',
        detail: en ? 'Approval was revoked. Re-approve the current version.' : '审批已撤销，需重新批准当前版本。',
        tone: 'warn'
      }
    case 'superseded':
      return {
        label: en ? 'Superseded' : '历史版本已被替代',
        detail: en ? 'A newer proposal version exists. Switch to the latest version.' : '已有更新的方案版本，请切换到最新版本审阅。',
        tone: 'neutral'
      }
    case 'scope-changed':
      return {
        label: en ? 'Not eligible to build' : '不符合当前执行资格',
        detail: en ? 'Runtime or workspace changed. Re-approve for the current scope.' : '运行环境或工作区已变化，请针对当前环境重新批准。',
        tone: 'warn'
      }
    case 'draft-changed':
      return {
        label: en ? 'Not eligible to build' : '不符合当前执行资格',
        detail: en ? 'Draft file differs from the frozen version. Refresh to inspect.' : '草稿文件已变更，与冻结版本不一致，请刷新核对。',
        tone: 'error'
      }
    case 'busy':
      return {
        label: en ? 'Busy' : '当前操作正在处理',
        detail: en ? 'The conversation is currently running. Wait or stop it first.' : '对话正在运行中，请等待完成或先停止后再试。',
        tone: 'neutral'
      }
    case 'unknown':
    default:
      return {
        label: en ? 'Not eligible to build' : '不符合当前执行资格',
        detail: en ? 'Unable to verify build eligibility right now. Refresh or review again.' : '暂无法核验当前执行资格，请刷新或重新审阅。',
        tone: 'warn'
      }
  }
}

export function refsEqual(a: ProposalRef | null | undefined, b: ProposalRef | null | undefined): boolean {
  if (!a || !b) return false
  return a.proposalId === b.proposalId && a.version === b.version && a.contentHash === b.contentHash
}

export function findAdjacentComparisonRefs(
  versions: readonly ProposalVersionSummary[] | undefined,
  current: ProposalVersionSummary | undefined
): { from: ProposalRef; to: ProposalRef } | null {
  if (!versions || !current || current.parentVersion === null) return null
  const parent = versions.find(
    (entry) => entry.ref.proposalId === current.ref.proposalId && entry.ref.version === current.parentVersion
  )
  if (!parent) return null
  return { from: parent.ref, to: current.ref }
}

/**
 * Client-side request generation guard.
 * Ensures A -> B -> A rapid switches discard late responses from the first A.
 */
export class RequestGenerationGuard {
  private generation = 0
  private activeKey: string | null = null

  begin(key: string): { generation: number; key: string } {
    this.generation += 1
    this.activeKey = key
    return { generation: this.generation, key }
  }

  invalidate(): void {
    this.generation += 1
    this.activeKey = null
  }

  isCurrent(token: { generation: number; key: string }): boolean {
    return this.generation === token.generation && this.activeKey === token.key
  }
}

function getBridge(): OptionalC01ProposalBridge | null {
  if (typeof window === 'undefined') return null
  const proposals = (window as unknown as { galaxy?: { proposals?: OptionalC01ProposalBridge } }).galaxy?.proposals
  return proposals ?? null
}

export function isC01ProposalApiAvailable(bridge: OptionalC01ProposalBridge | null = getBridge()): boolean {
  if (!bridge) return false
  return (
    typeof bridge.getPreview === 'function' &&
    typeof bridge.getReviewState === 'function' &&
    typeof bridge.compareRefs === 'function' &&
    typeof bridge.revise === 'function'
  )
}

function unavailableResult<T>(): C01Result<T> {
  return {
    ok: false,
    error: {
      code: 'UNAVAILABLE',
      message: UNAVAILABLE_MESSAGE
    }
  }
}

function normalizeThrownError<T>(err: unknown): C01Result<T> {
  const message = err instanceof Error ? err.message : String(err)
  return {
    ok: false,
    error: {
      code: 'UNAVAILABLE',
      message: sanitizeC01Message(message)
    }
  }
}

export interface C01ProposalAdapter {
  readonly isProductionBridgeAvailable: boolean
  readonly source: 'ipc' | 'unavailable' | 'fixture'
  getPreview(chatId: string, proposal: ProposalRef): Promise<C01Result<IntentPreview>>
  getReviewState(chatId: string): Promise<C01Result<ProposalReviewState>>
  compareRefs(input: ProposalComparisonRequest): Promise<C01Result<ProposalComparison>>
  revise(input: CorrectionRequest): Promise<C01Result<CorrectionReceipt>>
}

export function createProductionProposalAdapter(): C01ProposalAdapter {
  return {
    get isProductionBridgeAvailable() {
      return isC01ProposalApiAvailable()
    },
    get source() {
      return isC01ProposalApiAvailable() ? 'ipc' : 'unavailable'
    },
    async getPreview(chatId: string, proposal: ProposalRef): Promise<C01Result<IntentPreview>> {
      const bridge = getBridge()
      if (!bridge || typeof bridge.getPreview !== 'function') return unavailableResult()
      try {
        return await bridge.getPreview(chatId, proposal)
      } catch (err) {
        return normalizeThrownError(err)
      }
    },
    async getReviewState(chatId: string): Promise<C01Result<ProposalReviewState>> {
      const bridge = getBridge()
      if (!bridge || typeof bridge.getReviewState !== 'function') return unavailableResult()
      try {
        return await bridge.getReviewState(chatId)
      } catch (err) {
        return normalizeThrownError(err)
      }
    },
    async compareRefs(input: ProposalComparisonRequest): Promise<C01Result<ProposalComparison>> {
      const bridge = getBridge()
      if (!bridge || typeof bridge.compareRefs !== 'function') return unavailableResult()
      try {
        return await bridge.compareRefs(input)
      } catch (err) {
        return normalizeThrownError(err)
      }
    },
    async revise(input: CorrectionRequest): Promise<C01Result<CorrectionReceipt>> {
      const bridge = getBridge()
      if (!bridge || typeof bridge.revise !== 'function') return unavailableResult()
      try {
        return await bridge.revise(input)
      } catch (err) {
        return normalizeThrownError(err)
      }
    }
  }
}

export const productionProposalAdapter: C01ProposalAdapter = createProductionProposalAdapter()
