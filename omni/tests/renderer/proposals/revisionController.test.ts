import { describe, expect, it, vi } from 'vitest'
import type { C01Result, CorrectionReceipt, ProposalReviewState } from '@shared/b7C01'
import type { ProposalReview } from '@shared/proposals'
import type { Chat, ChatEvent } from '@shared/types'
import {
  FIXTURE_CHAT_ID,
  FIXTURE_PREVIEW_V1,
  FIXTURE_PREVIEW_V2,
  FIXTURE_REVIEW_STATE_V1,
  FIXTURE_REVIEW_STATE_V2,
  FIXTURE_V1_REF,
  FIXTURE_V2_REF,
  createFixtureProposalAdapter
} from '../../../src/renderer/src/lib/proposalFixtures'
import {
  RevisionController,
  canBuildDisplayedVersion,
  type CorrectionDraftState
} from '../../../src/renderer/src/lib/revisionController'

function makeDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function chatEvent(chatId: string, status: Chat['status']): ChatEvent {
  return {
    type: 'chat',
    chat: {
      id: chatId,
      status
    } as Chat
  }
}

function itemEvent(chatId: string): ChatEvent {
  return {
    type: 'item',
    chatId,
    item: { id: 'item-1', kind: 'text', text: 'update' } as Extract<ChatEvent, { type: 'item' }>['item']
  }
}

function createHarness(options: {
  getReviewState?: () => Promise<C01Result<ProposalReviewState>>
  revise?: () => Promise<C01Result<CorrectionReceipt>>
} = {}) {
  const listeners = new Set<(event: ChatEvent) => void>()
  const states: CorrectionDraftState[] = []
  const onNewVersionReady = vi.fn(async () => {})
  const onStaleRefresh = vi.fn(async () => {})
  const onReviewState = vi.fn()
  const stopChat = vi.fn(async () => {})

  const adapter = createFixtureProposalAdapter({
    reviseHandler: options.revise ?? (async () => ({ ok: true, data: { accepted: true } }))
  })
  if (options.getReviewState) {
    adapter.getReviewState = options.getReviewState
  }

  const controller = new RevisionController(adapter, {
    onCorrectionChange: (state) => states.push(state),
    onReviewState,
    onNewVersionReady,
    onStaleRefresh,
    subscribeChatEvents: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    stopChat
  })

  const emit = (event: ChatEvent) => {
    for (const listener of [...listeners]) listener(event)
  }

  const flush = async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  return {
    controller,
    adapter,
    states,
    emit,
    flush,
    onNewVersionReady,
    onStaleRefresh,
    onReviewState,
    stopChat,
    activeListenerCount: () => listeners.size
  }
}

describe('GP-01-B-FIX RevisionController behavioral tests', () => {
  it('handles relevant event arriving BEFORE accepted receipt and completes v2', async () => {
    const reviseDeferred = makeDeferred<C01Result<CorrectionReceipt>>()
    const h = createHarness({
      revise: () => reviseDeferred.promise,
      getReviewState: async () => ({ ok: true, data: FIXTURE_REVIEW_STATE_V2 })
    })
    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setCategory('outcome-change')
    h.controller.setText('请把问候语改为中文')

    const submitPromise = h.controller.submit()
    expect(h.controller.getState().phase).toBe('submitting')

    // Event arrives BEFORE receipt resolves.
    h.emit(itemEvent(FIXTURE_CHAT_ID))
    expect(h.onNewVersionReady).not.toHaveBeenCalled()

    // Now receipt resolves.
    reviseDeferred.resolve({ ok: true, data: { accepted: true } })
    await submitPromise
    await h.flush()

    expect(h.onNewVersionReady).toHaveBeenCalledWith(FIXTURE_CHAT_ID, FIXTURE_V2_REF)
    expect(h.controller.getState().phase).toBe('completed')
    expect(h.activeListenerCount()).toBe(0)
  })

  it('ignores pre-receipt idle/error events from earlier turns and other chats', async () => {
    const reviseDeferred = makeDeferred<C01Result<CorrectionReceipt>>()
    const h = createHarness({
      revise: () => reviseDeferred.promise,
      getReviewState: async () => ({ ok: true, data: FIXTURE_REVIEW_STATE_V1 })
    })
    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setText('需要修正目标')

    const submitPromise = h.controller.submit()
    // Pre-receipt idle/error with no active turn must be ignored.
    h.emit(chatEvent(FIXTURE_CHAT_ID, 'idle'))
    h.emit(chatEvent(FIXTURE_CHAT_ID, 'error'))
    // Events from another chat must be ignored.
    h.emit(chatEvent('other-chat', 'error'))

    reviseDeferred.resolve({ ok: true, data: { accepted: true } })
    await submitPromise
    await h.flush()

    expect(h.controller.getState().phase).toBe('accepted-waiting')
    expect(h.controller.getState().error).toBeNull()
    expect(h.activeListenerCount()).toBe(1)
  })

  it('exits accepted-waiting and preserves draft when turn finishes idle without new version', async () => {
    const h = createHarness({
      getReviewState: async () => ({ ok: true, data: FIXTURE_REVIEW_STATE_V1 })
    })
    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setCategory('missing-requirement')
    h.controller.setText('请补充末尾换行符要求')

    await h.controller.submit()
    expect(h.controller.getState().phase).toBe('accepted-waiting')

    h.emit(chatEvent(FIXTURE_CHAT_ID, 'idle'))
    await h.flush()

    const state = h.controller.getState()
    expect(state.phase).toBe('failed')
    expect(state.error).toContain('未生成新版方案')
    expect(state.text).toBe('请补充末尾换行符要求')
    expect(state.category).toBe('missing-requirement')
    expect(state.expectedRef).toEqual(FIXTURE_V1_REF)
    expect(h.activeListenerCount()).toBe(0)
  })

  it('exits accepted-waiting and preserves draft when turn fails with error event', async () => {
    const h = createHarness({
      getReviewState: async () => ({ ok: true, data: FIXTURE_REVIEW_STATE_V1 })
    })
    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setText('请调整步骤顺序')

    await h.controller.submit()
    h.emit(chatEvent(FIXTURE_CHAT_ID, 'error'))
    await h.flush()

    const state = h.controller.getState()
    expect(state.phase).toBe('failed')
    expect(state.error).toContain('生成失败')
    expect(state.text).toBe('请调整步骤顺序')
    expect(state.expectedRef).toEqual(FIXTURE_V1_REF)
  })

  it('stops generation, invalidates late events, and preserves user draft', async () => {
    const h = createHarness({
      getReviewState: async () => ({ ok: true, data: FIXTURE_REVIEW_STATE_V2 })
    })
    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setText('停止后仍需保留这段文本')

    await h.controller.submit()
    await h.controller.stop()

    expect(h.stopChat).toHaveBeenCalledWith(FIXTURE_CHAT_ID)
    expect(h.controller.getState().phase).toBe('stopped')
    expect(h.controller.getState().text).toBe('停止后仍需保留这段文本')
    expect(h.activeListenerCount()).toBe(0)

    // Late event after stop must NOT change state.
    h.emit(itemEvent(FIXTURE_CHAT_ID))
    await h.flush()
    expect(h.controller.getState().phase).toBe('stopped')
    expect(h.onNewVersionReady).not.toHaveBeenCalled()
  })

  it('preserves draft and original ref on STALE_PROPOSAL, then explicitly resubmits on latest ref', async () => {
    const submittedExpected: unknown[] = []
    let callCount = 0
    const h = createHarness({
      revise: async () => {
        callCount += 1
        if (callCount === 1) {
          return { ok: false, error: { code: 'STALE_PROPOSAL', message: 'stale' } }
        }
        return { ok: true, data: { accepted: true } }
      }
    })
    const originalRevise = h.adapter.revise
    h.adapter.revise = async (input) => {
      submittedExpected.push(input.expected)
      return originalRevise(input)
    }

    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setCategory('goal-mismatch')
    h.controller.setText('目标应为中文问候语')

    await h.controller.submit()
    expect(h.controller.getState().phase).toBe('stale')
    expect(h.controller.getState().expectedRef).toEqual(FIXTURE_V1_REF)
    expect(h.controller.getState().text).toBe('目标应为中文问候语')
    expect(h.controller.getState().category).toBe('goal-mismatch')
    expect(h.onStaleRefresh).toHaveBeenCalledWith(FIXTURE_CHAT_ID)
    expect(callCount).toBe(1) // Never auto-resends!

    // User explicitly triggers resubmit on latest inspected v2 ref.
    await h.controller.resubmitOnLatest(FIXTURE_V2_REF)
    expect(callCount).toBe(2)
    expect(submittedExpected).toEqual([FIXTURE_V1_REF, FIXTURE_V2_REF])
    expect(h.controller.getState().phase).toBe('accepted-waiting')
    expect(h.controller.getState().expectedRef).toEqual(FIXTURE_V2_REF)
  })

  it('suppresses duplicate submits while submitting or accepted-waiting', async () => {
    const reviseDeferred = makeDeferred<C01Result<CorrectionReceipt>>()
    const reviseSpy = vi.fn(() => reviseDeferred.promise)
    const h = createHarness({ revise: reviseSpy })

    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setText('防重复提交测试')

    const p1 = h.controller.submit()
    const p2 = h.controller.submit()
    expect(reviseSpy).toHaveBeenCalledTimes(1)

    reviseDeferred.resolve({ ok: true, data: { accepted: true } })
    await Promise.all([p1, p2])

    await h.controller.submit()
    expect(reviseSpy).toHaveBeenCalledTimes(1)
  })

  it('discards late revise and poll responses after switching chats', async () => {
    const reviseDeferred = makeDeferred<C01Result<CorrectionReceipt>>()
    const h = createHarness({ revise: () => reviseDeferred.promise })

    h.controller.setChat(FIXTURE_CHAT_ID)
    h.controller.open(FIXTURE_V1_REF)
    h.controller.setText('旧对话纠错')

    const submitPromise = h.controller.submit()
    // Switch to another chat before receipt returns.
    h.controller.setChat('chat-b')
    reviseDeferred.resolve({ ok: true, data: { accepted: true } })
    await submitPromise
    await h.flush()

    expect(h.controller.getState().open).toBe(false)
    expect(h.controller.getState().phase).toBe('idle')
    expect(h.activeListenerCount()).toBe(0)
  })
})

describe('GP-01-B-FIX canBuildDisplayedVersion', () => {
  const approvedV2Review = {
    document: {
      schemaVersion: 1,
      proposal: {
        proposalId: FIXTURE_V2_REF.proposalId,
        projectId: 'proj-1',
        chatId: FIXTURE_CHAT_ID,
        createdAt: '2026-12-25T08:00:00.000Z',
        latestVersion: 2,
        status: 'approved'
      },
      versions: [FIXTURE_PREVIEW_V1.version, FIXTURE_PREVIEW_V2.version],
      approvals: []
    },
    scope: {
      projectId: 'proj-1',
      chatId: FIXTURE_CHAT_ID,
      runtimeId: 'galaxy-native',
      workspace: 'worktree',
      worktreeId: 'wt-1'
    },
    draftMatches: true,
    latestApproval: {
      ...FIXTURE_V2_REF,
      approvalId: 'approval-v2',
      proposalVersion: 2,
      decision: 'approve',
      status: 'approved',
      decidedAt: '2026-12-25T08:06:00.000Z',
      approvedAt: '2026-12-25T08:06:00.000Z',
      approvedBy: 'local-user',
      approvalScope: {
        projectId: 'proj-1',
        chatId: FIXTURE_CHAT_ID,
        runtimeId: 'galaxy-native',
        workspace: 'worktree',
        worktreeId: 'wt-1'
      },
      previousApprovalId: null
    },
    canBuild: true
  } satisfies ProposalReview

  it('allows Build only for ipc source matching exact latest approved displayed version', () => {
    expect(
      canBuildDisplayedVersion({
        source: 'ipc',
        isLatest: true,
        preview: FIXTURE_PREVIEW_V2,
        freshReview: approvedV2Review,
        freshReviewBusy: false,
        actionBusy: false
      })
    ).toBe(true)

    // Fixture source must never authorize Build.
    expect(
      canBuildDisplayedVersion({
        source: 'fixture',
        isLatest: true,
        preview: FIXTURE_PREVIEW_V2,
        freshReview: approvedV2Review,
        freshReviewBusy: false,
        actionBusy: false
      })
    ).toBe(false)

    // Historical v1 must never authorize Build even with approved v2 review.
    expect(
      canBuildDisplayedVersion({
        source: 'ipc',
        isLatest: false,
        preview: FIXTURE_PREVIEW_V1,
        freshReview: approvedV2Review,
        freshReviewBusy: false,
        actionBusy: false
      })
    ).toBe(false)

    // Mismatched hash/version between displayed preview and approval must fail closed.
    expect(
      canBuildDisplayedVersion({
        source: 'ipc',
        isLatest: true,
        preview: FIXTURE_PREVIEW_V1,
        freshReview: approvedV2Review,
        freshReviewBusy: false,
        actionBusy: false
      })
    ).toBe(false)

    // Unapproved review must fail closed.
    expect(
      canBuildDisplayedVersion({
        source: 'ipc',
        isLatest: true,
        preview: FIXTURE_PREVIEW_V2,
        freshReview: { ...approvedV2Review, canBuild: false, latestApproval: null },
        freshReviewBusy: false,
        actionBusy: false
      })
    ).toBe(false)
  })
})
