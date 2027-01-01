import { describe, expect, it } from 'vitest'
import {
  CORRECTION_CATEGORIES,
  RequestGenerationGuard,
  createProductionProposalAdapter,
  findAdjacentComparisonRefs,
  formatBuildBlocker,
  formatC01Error,
  formatProposalStatus,
  getCorrectionCategoryLabel,
  isC01ProposalApiAvailable,
  refsEqual,
  sanitizeC01Message,
  validateCorrectionText
} from '../../../src/renderer/src/lib/proposalAdapter'
import {
  FIXTURE_CHAT_ID,
  FIXTURE_REVIEW_STATE_V2,
  FIXTURE_V1_REF,
  FIXTURE_V2_REF
} from '../../../src/renderer/src/lib/proposalFixtures'

describe('GP-01-B proposalAdapter', () => {
  it('detects unavailable production C01 IPC bridge and never fakes success', async () => {
    expect(isC01ProposalApiAvailable(null)).toBe(false)
    expect(isC01ProposalApiAvailable({})).toBe(false)

    const adapter = createProductionProposalAdapter()
    expect(adapter.source).toBe('unavailable')

    const stateRes = await adapter.getReviewState(FIXTURE_CHAT_ID)
    expect(stateRes.ok).toBe(false)
    if (!stateRes.ok) {
      expect(stateRes.error.code).toBe('UNAVAILABLE')
      expect(stateRes.error.message).toContain('暂不支持')
    }

    const previewRes = await adapter.getPreview(FIXTURE_CHAT_ID, FIXTURE_V1_REF)
    expect(previewRes.ok).toBe(false)

    const compareRes = await adapter.compareRefs({
      chatId: FIXTURE_CHAT_ID,
      from: FIXTURE_V1_REF,
      to: FIXTURE_V2_REF
    })
    expect(compareRes.ok).toBe(false)

    const reviseRes = await adapter.revise({
      chatId: FIXTURE_CHAT_ID,
      expected: FIXTURE_V1_REF,
      category: 'misunderstanding',
      text: '需要中文问候语'
    })
    expect(reviseRes.ok).toBe(false)
  })

  it('defines the four exact C01 v1.1 correction categories and validates text bounds', () => {
    expect(CORRECTION_CATEGORIES.map((c) => c.value)).toEqual([
      'misunderstanding',
      'goal-mismatch',
      'missing-requirement',
      'outcome-change'
    ])
    expect(getCorrectionCategoryLabel('misunderstanding')).toBe('Agent 理解错了')
    expect(getCorrectionCategoryLabel('goal-mismatch')).toBe('目标不是我想要的')
    expect(getCorrectionCategoryLabel('missing-requirement')).toBe('缺少某项要求')
    expect(getCorrectionCategoryLabel('outcome-change')).toBe('修改预期结果')
    expect(getCorrectionCategoryLabel(null)).toBe('未知')

    expect(validateCorrectionText('   ').valid).toBe(false)
    expect(validateCorrectionText('a'.repeat(4001)).valid).toBe(false)
    const ok = validateCorrectionText('  请改为中文问候语  ')
    expect(ok.valid).toBe(true)
    expect(ok.trimmed).toBe('请改为中文问候语')
  })

  it('sanitizes internal identifiers, paths, and stacks from error messages', () => {
    const cleaned = sanitizeC01Message(
      'Error: proposals.compareRefs failed at /Users/dev/project/file.ts via galaxy:invoke'
    )
    expect(cleaned).not.toContain('proposals.compareRefs')
    expect(cleaned).not.toContain('/Users/dev')
    expect(cleaned).not.toContain('galaxy:invoke')

    expect(formatC01Error('STALE_PROPOSAL')).toContain('已保留')
    expect(formatC01Error('BUSY')).toContain('正在生成')
    expect(formatC01Error('RUNTIME_UNSUPPORTED')).toContain('Galaxy Native')
  })

  it('distinguishes current, historical, historical approval, and blocker states', () => {
    const histApproved = formatProposalStatus('approved', false)
    expect(histApproved.label).toContain('历史版本')
    expect(histApproved.detail).toContain('失效')

    const currentAwaiting = formatProposalStatus('awaiting-approval', true)
    expect(currentAwaiting.label).toBe('尚未审批')

    const currentApproved = formatProposalStatus('approved', true)
    expect(currentApproved.label).toBe('当前版本已审批')

    expect(formatBuildBlocker(null)).toBeNull()
    expect(formatBuildBlocker('unknown')?.label).toBe('不符合当前执行资格')
    expect(formatBuildBlocker('scope-changed')?.label).toBe('不符合当前执行资格')
    expect(formatBuildBlocker('approval-consumed')?.label).toBe('审批已使用')
    expect(formatBuildBlocker('superseded')?.label).toBe('历史版本已被替代')
  })

  it('resolves exact adjacent comparison refs from parentVersion and returns null for v1', () => {
    const versions = FIXTURE_REVIEW_STATE_V2.versions!
    const v1Pair = findAdjacentComparisonRefs(versions, versions[0])
    expect(v1Pair).toBeNull()

    const v2Pair = findAdjacentComparisonRefs(versions, versions[1])
    expect(v2Pair).not.toBeNull()
    expect(refsEqual(v2Pair?.from, FIXTURE_V1_REF)).toBe(true)
    expect(refsEqual(v2Pair?.to, FIXTURE_V2_REF)).toBe(true)
  })

  it('protects against late A responses during rapid A -> B -> A switches', () => {
    const guard = new RequestGenerationGuard()
    const firstA = guard.begin('ref-A')
    const tokenB = guard.begin('ref-B')
    const secondA = guard.begin('ref-A')

    expect(guard.isCurrent(firstA)).toBe(false)
    expect(guard.isCurrent(tokenB)).toBe(false)
    expect(guard.isCurrent(secondA)).toBe(true)

    guard.invalidate()
    expect(guard.isCurrent(secondA)).toBe(false)
  })
})
