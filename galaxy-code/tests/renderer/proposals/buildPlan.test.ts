import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProposalReview } from '../../../src/shared/proposals'
import { buildPlan } from '../../../src/renderer/src/lib/plan'
import { canBuildDisplayedVersion } from '../../../src/renderer/src/lib/revisionController'
import {
  FIXTURE_V2_REF, FIXTURE_PREVIEW_V1, FIXTURE_PREVIEW_V2, FIXTURE_CHAT_ID
} from '../../../src/renderer/src/lib/proposalFixtures'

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

const planPath = '/tmp/fixture/.galaxy/chat/artifacts/plan.md'
function bridge(result: ProposalReview | null) {
  const review = vi.fn().mockResolvedValue(result)
  const send = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('window', { galaxy: { proposals: { review }, chats: { send } } })
  return { review, send }
}

afterEach(() => vi.unstubAllGlobals())

describe('RS-03 consumed approval renderer regression', () => {
  it('revalidates and sends the exact displayed approval, version and hash', async () => {
    const { review, send } = bridge(approvedV2Review)
    await buildPlan(FIXTURE_CHAT_ID, planPath, approvedV2Review)
    expect(review).toHaveBeenCalledWith(FIXTURE_CHAT_ID, planPath)
    expect(send).toHaveBeenCalledExactlyOnceWith({
      chatId: FIXTURE_CHAT_ID, text: '', attachments: [], plan: planPath,
      proposal: { ...FIXTURE_V2_REF, approvalId: 'approval-v2' }
    })
  })
  it('does not resend a consumed approval even if the displayed snapshot was eligible', async () => {
    const consumed = { ...approvedV2Review, canBuild: false }
    const { send } = bridge(consumed)
    await expect(buildPlan(FIXTURE_CHAT_ID, planPath, approvedV2Review)).rejects.toThrow('no longer eligible')
    expect(send).not.toHaveBeenCalled()
    expect(canBuildDisplayedVersion({
      source: 'ipc', isLatest: true, preview: FIXTURE_PREVIEW_V2,
      freshReview: consumed, freshReviewBusy: false, actionBusy: false
    })).toBe(false)
  })
  it.each([
    { approvalId: 'new-approval' },
    { contentHash: 'changed-hash' },
    { version: 3 }
  ])('does not automatically bind a changed approval (%j)', async (change) => {
    const { send } = bridge({
      ...approvedV2Review,
      latestApproval: { ...approvedV2Review.latestApproval, ...change }
    })
    await expect(buildPlan(FIXTURE_CHAT_ID, planPath, approvedV2Review)).rejects.toThrow('no longer eligible')
    expect(send).not.toHaveBeenCalled()
  })
  it('fails closed if the current approval cannot be retrieved', async () => {
    const { send } = bridge(null)
    await expect(buildPlan(FIXTURE_CHAT_ID, planPath, approvedV2Review)).rejects.toThrow('no longer eligible')
    expect(send).not.toHaveBeenCalled()
  })
})
