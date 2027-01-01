import type {
  CorrectionCategory,
  IntentPreview,
  ProposalReviewState
} from '@shared/b7C01'
import type { ProposalRef, ProposalReview } from '@shared/proposals'
import type { ChatEvent } from '@shared/types'
import {
  RequestGenerationGuard,
  formatC01Error,
  refsEqual,
  validateCorrectionText,
  type C01ProposalAdapter
} from './proposalAdapter'

export type RevisionPhase =
  | 'idle'
  | 'submitting'
  | 'accepted-waiting'
  | 'completed'
  | 'failed'
  | 'stale'
  | 'stopped'

export interface CorrectionDraftState {
  readonly open: boolean
  readonly category: CorrectionCategory
  readonly text: string
  readonly expectedRef: ProposalRef | null
  readonly phase: RevisionPhase
  readonly message: string | null
  readonly error: string | null
}

export const INITIAL_CORRECTION_STATE: CorrectionDraftState = {
  open: false,
  category: 'misunderstanding',
  text: '',
  expectedRef: null,
  phase: 'idle',
  message: null,
  error: null
}

/**
 * Pure guard confirming Build strictly targets the exact latest approved version currently displayed.
 */
export function canBuildDisplayedVersion(params: {
  source: 'ipc' | 'unavailable' | 'fixture'
  isLatest: boolean
  preview: IntentPreview | null
  freshReview: ProposalReview | null
  freshReviewBusy: boolean
  actionBusy: boolean
}): boolean {
  const { source, isLatest, preview, freshReview, freshReviewBusy, actionBusy } = params
  if (source !== 'ipc' || !isLatest || !preview || !freshReview) return false
  if (freshReviewBusy || actionBusy || preview.version.permissionUnconfirmed) return false
  if (!freshReview.canBuild || !freshReview.latestApproval) return false
  if (!refsEqual(freshReview.latestApproval, preview.version)) return false
  const latestDocVersion = freshReview.document.versions.find(
    (entry) => entry.version === freshReview.document.proposal.latestVersion
  )
  if (!latestDocVersion || latestDocVersion.permissionUnconfirmed || !refsEqual(latestDocVersion, preview.version)) return false
  return true
}

export interface RevisionControllerCallbacks {
  readonly onCorrectionChange: (state: CorrectionDraftState) => void
  readonly onReviewState: (chatId: string, state: ProposalReviewState) => void
  readonly onNewVersionReady: (chatId: string, ref: ProposalRef) => Promise<void>
  readonly onStaleRefresh: (chatId: string) => Promise<void>
  readonly subscribeChatEvents: (listener: (event: ChatEvent) => void) => () => void
  readonly stopChat: (chatId: string) => Promise<void>
}

interface PendingTurnSignals {
  sawActiveTurn: boolean
  sawItemOrReset: boolean
  sawTerminal: 'idle' | 'error' | null
  receiptAccepted: boolean
}

/**
 * Deterministic controller for the GP-01-B2/B3 correction lifecycle.
 *
 * Guarantees:
 * - Subscribes to `chat-event` BEFORE invoking `adapter.revise`.
 * - Buffers pre-receipt events and ignores pre-receipt idle/error from earlier turns.
 * - Exits `accepted-waiting` when a turn ends (`idle`), fails (`error`), or is stopped without a new version,
 *   while preserving the user's draft, category, and original expectedRef.
 * - Never auto-rebinds or auto-resends on `STALE_PROPOSAL`.
 * - Guards every async response against chat switches, cancellations, stops, and duplicate submits.
 */
export class RevisionController {
  private state: CorrectionDraftState = INITIAL_CORRECTION_STATE
  private activeChatId: string | null = null
  private pollGuard = new RequestGenerationGuard()
  private sessionGuard = new RequestGenerationGuard()
  private unsubscribe: (() => void) | null = null
  private baselineRef: ProposalRef | null = null
  private submitInFlight = false
  private signals: PendingTurnSignals = {
    sawActiveTurn: false,
    sawItemOrReset: false,
    sawTerminal: null,
    receiptAccepted: false
  }

  constructor(
    private readonly adapter: C01ProposalAdapter,
    private readonly callbacks: RevisionControllerCallbacks
  ) {}

  getState(): CorrectionDraftState {
    return this.state
  }

  private setState(next: CorrectionDraftState): void {
    this.state = next
    this.callbacks.onCorrectionChange(next)
  }

  private clearSubscription(): void {
    if (this.unsubscribe) {
      this.unsubscribe()
      this.unsubscribe = null
    }
  }

  private resetSignals(): void {
    this.signals = {
      sawActiveTurn: false,
      sawItemOrReset: false,
      sawTerminal: null,
      receiptAccepted: false
    }
  }

  setChat(chatId: string | null): void {
    if (this.activeChatId === chatId) return
    this.activeChatId = chatId
    this.abortSession()
    this.setState(INITIAL_CORRECTION_STATE)
  }

  private abortSession(): void {
    this.sessionGuard.invalidate()
    this.pollGuard.invalidate()
    this.clearSubscription()
    this.baselineRef = null
    this.submitInFlight = false
    this.resetSignals()
  }

  dispose(): void {
    this.activeChatId = null
    this.abortSession()
  }

  open(expectedRef: ProposalRef): void {
    this.abortSession()
    this.setState({
      open: true,
      category: 'misunderstanding',
      text: '',
      expectedRef,
      phase: 'idle',
      message: null,
      error: null
    })
  }

  cancel(): void {
    this.abortSession()
    this.setState(INITIAL_CORRECTION_STATE)
  }

  setCategory(category: CorrectionCategory): void {
    this.setState({ ...this.state, category })
  }

  setText(text: string): void {
    this.setState({ ...this.state, text, error: null })
  }

  async submit(): Promise<void> {
    if (!this.activeChatId || !this.state.expectedRef) return
    await this.executeSubmit(this.activeChatId, this.state.expectedRef)
  }

  /**
   * Explicit user action after STALE_PROPOSAL:
   * rebinds expectedRef to the latest inspected version and submits the preserved draft.
   */
  async resubmitOnLatest(latestRef: ProposalRef): Promise<void> {
    if (!this.activeChatId || this.state.phase !== 'stale') return
    if (refsEqual(latestRef, this.state.expectedRef)) return
    this.setState({
      ...this.state,
      expectedRef: latestRef,
      error: null,
      message: null
    })
    await this.executeSubmit(this.activeChatId, latestRef)
  }

  private isSessionCurrent(chatId: string, token: { generation: number; key: string }): boolean {
    return this.activeChatId === chatId && this.sessionGuard.isCurrent(token)
  }

  private async executeSubmit(targetChatId: string, expectedRef: ProposalRef): Promise<void> {
    if (
      this.submitInFlight ||
      this.state.phase === 'submitting' ||
      this.state.phase === 'accepted-waiting'
    ) {
      return
    }
    const validation = validateCorrectionText(this.state.text)
    if (!validation.valid) {
      this.setState({ ...this.state, error: validation.error })
      return
    }

    this.abortSession()
    const token = this.sessionGuard.begin(`${targetChatId}:${expectedRef.proposalId}@${expectedRef.version}:${expectedRef.contentHash}`)
    this.baselineRef = expectedRef
    this.submitInFlight = true
    this.resetSignals()

    // Subscribe BEFORE invoking revise so early updates are never lost.
    this.unsubscribe = this.callbacks.subscribeChatEvents((event) => {
      this.handleChatEvent(targetChatId, token, event)
    })

    this.setState({
      ...this.state,
      expectedRef,
      phase: 'submitting',
      message: null,
      error: null
    })

    const res = await this.adapter.revise({
      chatId: targetChatId,
      expected: expectedRef,
      category: this.state.category,
      text: validation.trimmed
    })

    if (!this.isSessionCurrent(targetChatId, token)) {
      return
    }
    this.submitInFlight = false

    if (!res.ok) {
      this.clearSubscription()
      this.pollGuard.invalidate()
      if (res.error.code === 'STALE_PROPOSAL') {
        // Preserve user's text, category, and original expectedRef. Refresh state, never auto-rebind or auto-resend.
        this.setState({
          ...this.state,
          phase: 'stale',
          error: formatC01Error('STALE_PROPOSAL', res.error.message),
          message: null
        })
        await this.callbacks.onStaleRefresh(targetChatId)
        return
      }
      this.setState({
        ...this.state,
        phase: 'failed',
        error: formatC01Error(res.error.code, res.error.message),
        message: null
      })
      return
    }

    // Accepted receipt does NOT mean v2 is generated or approved.
    this.signals.receiptAccepted = true
    this.setState({
      ...this.state,
      phase: 'accepted-waiting',
      message: '已接收修订请求，正在等待同一对话生成新版方案（尚未完成或批准）。',
      error: null
    })

    // Check any relevant events that arrived before the receipt resolved.
    if (this.signals.sawItemOrReset) {
      await this.pollAfterEvent(targetChatId, token, this.signals.sawActiveTurn ? this.signals.sawTerminal : null)
    } else if (this.signals.sawActiveTurn && this.signals.sawTerminal) {
      await this.pollAfterEvent(targetChatId, token, this.signals.sawTerminal)
    }
  }

  private handleChatEvent(
    targetChatId: string,
    token: { generation: number; key: string },
    event: ChatEvent
  ): void {
    if (!this.isSessionCurrent(targetChatId, token)) return

    const eventChatId = event.type === 'chat' ? event.chat.id : event.chatId
    if (eventChatId !== targetChatId) return

    if (event.type === 'chat-removed') {
      this.abortSession()
      this.setState({
        ...this.state,
        phase: 'failed',
        message: null,
        error: '当前对话已移除，修订已中止。你的纠错内容已保留。'
      })
      return
    }

    if (event.type === 'chat') {
      const status = event.chat.status
      if (status === 'running' || status === 'awaiting') {
        this.signals.sawActiveTurn = true
        return
      }
      if (status === 'idle' || status === 'error') {
        // Ignore idle/error arriving BEFORE receipt unless we already observed this turn running.
        if (!this.signals.receiptAccepted) {
          if (this.signals.sawActiveTurn) {
            this.signals.sawTerminal = status
          }
          return
        }
        void this.pollAfterEvent(targetChatId, token, status)
      }
      return
    }

    if (event.type === 'item' || event.type === 'items-reset') {
      this.signals.sawItemOrReset = true
      if (this.signals.receiptAccepted) {
        void this.pollAfterEvent(targetChatId, token, null)
      }
    }
  }

  private async pollAfterEvent(
    targetChatId: string,
    token: { generation: number; key: string },
    terminalStatus: 'idle' | 'error' | null
  ): Promise<void> {
    if (!this.isSessionCurrent(targetChatId, token)) return
    const pollToken = this.pollGuard.begin(`${targetChatId}:${token.generation}:${terminalStatus ?? 'update'}`)
    const stateRes = await this.adapter.getReviewState(targetChatId)
    if (!this.isSessionCurrent(targetChatId, token) || !this.pollGuard.isCurrent(pollToken)) {
      return
    }
    if (!stateRes.ok) {
      if (terminalStatus) {
        this.clearSubscription()
        this.setState({
          ...this.state,
          phase: 'failed',
          message: null,
          error:
            terminalStatus === 'error'
              ? '新版方案生成失败，且无法读取最新状态。你的纠错内容已保留，请刷新后重试。'
              : '本轮对话已结束，但无法核实是否生成新版方案。你的纠错内容已保留，请刷新检查。'
        })
      }
      return
    }

    this.callbacks.onReviewState(targetChatId, stateRes.data)
    const latest = stateRes.data.latest?.ref ?? null
    if (latest && !refsEqual(latest, this.baselineRef)) {
      this.clearSubscription()
      this.pollGuard.invalidate()
      await this.callbacks.onNewVersionReady(targetChatId, latest)
      if (!this.isSessionCurrent(targetChatId, token)) return
      this.setState({
        ...this.state,
        phase: 'completed',
        message: `已生成新版方案 v${latest.version}，请核对内容并独立批准。`,
        error: null
      })
      return
    }

    // No new version yet. If the turn has explicitly ended or failed, exit accepted-waiting and keep the draft.
    if (terminalStatus === 'error') {
      this.clearSubscription()
      this.pollGuard.invalidate()
      this.setState({
        ...this.state,
        phase: 'failed',
        message: null,
        error: '新版方案生成失败，未产生新版本。你的纠错内容已保留，请检查后重试。'
      })
      return
    }

    if (terminalStatus === 'idle') {
      this.clearSubscription()
      this.pollGuard.invalidate()
      this.setState({
        ...this.state,
        phase: 'failed',
        message: null,
        error: '本轮对话已结束，但未生成新版方案。你的纠错内容已保留，请确认或调整说明后重试。'
      })
    }
  }

  async stop(): Promise<void> {
    if (!this.activeChatId) return
    const targetChatId = this.activeChatId
    this.abortSession()
    this.setState({
      ...this.state,
      phase: 'stopped',
      message: '已停止等待新版方案生成。你的纠错内容已保留，请刷新检查当前方案状态。',
      error: null
    })
    try {
      await this.callbacks.stopChat(targetChatId)
    } catch {
      // Stopping failed or unsupported; state already safely exited accepted-waiting.
    }
  }
}
