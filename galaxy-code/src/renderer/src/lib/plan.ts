import { parseFrontMatter } from '@shared/artifacts'
import { useStore } from '../store'
import { claudeScopeKey } from './runtimeValidation'
import type { ProposalReview } from '@shared/proposals'

/** The plan written in Plan mode is plan.md in the chat's artifacts folder. */
export const PLAN_FILE = /[/\\]\.galaxy[/\\][^/\\]+[/\\]artifacts[/\\]plan\.md$/i

/** The plan's name and overview from its front matter, and the body without it. */
export function planInfo(text: string): { name: string; overview: string; body: string; raw: string } {
  const front = parseFrontMatter(text)
  return { name: front.meta.name?.trim() || 'Plan', overview: front.meta.overview?.trim() ?? '', body: front.body, raw: front.raw }
}

/** Main resolves the frozen content and independently verifies the approval at admission. */
export async function buildPlan(chatId: string, path: string, review: ProposalReview): Promise<void> {
  const record = review.latestApproval
  if (!review.canBuild || !record) throw new Error('Approve the current proposal before building.')
  if (record.approvalScope.runtimeId === 'claude-agent-sdk') {
    const confirmed = await useStore.getState().ensureClaudeConfirmed(claudeScopeKey(chatId), 'session-resume')
    if (!confirmed) throw new Error('Claude experimental risk confirmation is required before building.')
  }
  const { proposalId, version, contentHash, approvalId } = record
  // Revalidate the exact approval, never silently adopt a newer one.
  const fresh = await window.galaxy.proposals.review(chatId, path)
  const current = fresh?.latestApproval
  if (!fresh?.canBuild || !current ||
      current.approvalId !== approvalId || current.proposalId !== proposalId ||
      current.version !== version || current.contentHash !== contentHash) {
    throw new Error('Build approval is no longer eligible. Review the current proposal and approve again if needed.')
  }
  await window.galaxy.chats.send({
    chatId, text: '', attachments: [], plan: path, proposal: { proposalId, version, contentHash, approvalId }
  })
  useStore.getState().setComposerMode(chatId, undefined)
}
