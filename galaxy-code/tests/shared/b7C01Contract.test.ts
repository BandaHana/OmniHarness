import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { GalaxyApi } from '../../src/shared/api'
import type {
  CapabilitySnapshotReference,
  CapabilityRouteSummary,
  C01ExecutionApi,
  C01ProposalApi,
  CorrectionRequest,
  C01Result,
  EvidenceReference,
  ExecutionTaskDetailView,
  IntentPreview,
  ProposalComparison,
  ProposalComparisonRequest,
  ProposalReviewState,
  ProposalVersionSummary,
  ProgressSnapshot,
  RuntimeStatus,
  WorkspaceChangeObservation
} from '../../src/shared/b7C01'
import type { ExecutionApi, ExecutionEventDTO, ExecutionTask, TaskSummary } from '../../src/shared/execution'
import type { ApprovalRecord, ProposalRef } from '../../src/shared/proposals'
import type { CapabilityRoutes, CapabilityRoute } from '../../src/shared/omniharness'
import type { ChatEvent } from '../../src/shared/types'

const reference = {
  proposalId: '00000000-0000-4000-8000-000000000001',
  version: 1,
  contentHash: 'a'.repeat(64)
} satisfies ProposalRef

const legacyPreview = {
  version: {
    ...reference,
    content: '# Dashboard',
    parentVersion: null,
    createdAt: '2026-12-24T00:00:00.000Z',
    createdByRuntime: 'legacy',
    taskContext: { sourceUserItemId: null, userGoal: '' }
  },
  summary: {
    goal: null,
    expectedOutcome: null,
    steps: null,
    expectedFiles: null,
    assumptions: null,
    uncertainties: null
  },
  previewMarkdown: null
} satisfies IntentPreview

const newerRef = { ...reference, version: 2, contentHash: 'b'.repeat(64) } satisfies ProposalRef
const history = [
  { ref: reference, parentVersion: null, createdAt: '2026-12-24T00:00:00.000Z', status: 'superseded' },
  { ref: newerRef, parentVersion: 1, createdAt: '2026-12-24T00:01:00.000Z', status: 'awaiting-approval' }
] as const satisfies readonly ProposalVersionSummary[]
const reviewState = {
  governed: true,
  latest: { ref: newerRef, status: 'awaiting-approval', buildBlocker: 'approval-required' },
  correctionMode: 'native-plan',
  versions: history,
  planPath: null
} satisfies ProposalReviewState
const adjacent = { chatId: 'chat-example', from: reference, to: newerRef } satisfies ProposalComparisonRequest

function deferredComparison() {
  let resolve!: (value: C01Result<ProposalComparison>) => void
  const promise = new Promise<C01Result<ProposalComparison>>((accept) => { resolve = accept })
  return { promise, resolve }
}

describe('B7 C01 shared contracts', () => {
  it('preserves existing IPC shapes without exposing planned methods in GalaxyApi', () => {
    expectTypeOf<C01ProposalApi>().toExtend<GalaxyApi['proposals']>()
    expectTypeOf<C01ExecutionApi>().toExtend<ExecutionApi>()
    expectTypeOf<C01ProposalApi['compare']>().toEqualTypeOf<GalaxyApi['proposals']['compare']>()
    expectTypeOf<C01ExecutionApi['listEvents']>().toEqualTypeOf<ExecutionApi['listEvents']>()
    expectTypeOf<'revise' extends keyof GalaxyApi['proposals'] ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<'compareRefs' extends keyof GalaxyApi['proposals'] ? true : false>().toEqualTypeOf<false>()
  })

  it('round-trips unknown legacy preview sections and explicit unknown file entries', () => {
    const preview: IntentPreview = {
      ...legacyPreview,
      summary: {
        ...legacyPreview.summary,
        expectedFiles: [
          { kind: 'path', relativePath: 'src/components/Dashboard.tsx' },
          { kind: 'unknown', reason: '需要先检查主题配置。' }
        ]
      },
      previewMarkdown: '| 步骤 | 预期结果 |\n| --- | --- |\n| 调整仪表盘 | 保留现有筛选 |'
    }
    expect(JSON.parse(JSON.stringify(legacyPreview))).toEqual(legacyPreview)
    expect(JSON.parse(JSON.stringify(preview))).toEqual(preview)
    expect(legacyPreview.summary.expectedFiles).toBeNull()
    expect(preview.summary.expectedFiles?.[1]).toEqual({ kind: 'unknown', reason: '需要先检查主题配置。' })
  })

  it('uses existing proposal and execution identities for intent and evidence projections', () => {
    expectTypeOf<CorrectionRequest['expected']>().toEqualTypeOf<ProposalRef>()
    expectTypeOf<keyof CorrectionRequest>().toEqualTypeOf<'chatId' | 'expected' | 'category' | 'text'>()
    expectTypeOf<ApprovalRecord['contentHash']>().toEqualTypeOf<ExecutionTask['proposal']['contentHash']>()
    expectTypeOf<ApprovalRecord['approvalId']>().toEqualTypeOf<ExecutionTask['proposal']['approvalId']>()
    expectTypeOf<ExecutionTaskDetailView['capabilitySnapshotId']>().toEqualTypeOf<CapabilitySnapshotReference>()
    expectTypeOf<EvidenceReference['eventId']>().toEqualTypeOf<ExecutionEventDTO['eventId']>()
    expectTypeOf<WorkspaceChangeObservation['evidence']>().toEqualTypeOf<'observed'>()
    expectTypeOf<ProgressSnapshot['status']>().toEqualTypeOf<TaskSummary['status']>()
    expectTypeOf<'progressPercent' extends keyof ProgressSnapshot ? true : false>().toEqualTypeOf<false>()
  })

  it('keeps legacy runtime summaries usable without inventing controls or snapshot evidence', () => {
    const base: RuntimeStatus = {
      runtimeId: 'opencode-acp',
      policy: 'restricted',
      observedAt: null,
      activeTaskCount: 0
    }
    expect(base.controls).toBeUndefined()
    expect(base.currentCapability).toBeUndefined()
    expect({ ...base, currentCapability: null }.currentCapability).toBeNull()
  })

  it('uses Main-projected historical refs without requiring a draft path or minting an approval', async () => {
    const getReviewState = vi.fn<C01ProposalApi['getReviewState']>().mockResolvedValue({ ok: true, data: reviewState })
    const getPreview = vi.fn<C01ProposalApi['getPreview']>().mockResolvedValue({ ok: true, data: legacyPreview })
    const reviewed = await getReviewState(adjacent.chatId)
    if (!reviewed.ok) throw new Error('Fixture review did not load')

    expect(reviewed.data.planPath).toBeNull()
    const selected = reviewed.data.versions?.find((version) => version.ref.version === reviewed.data.latest?.ref.version)
    const v1 = reviewed.data.versions?.find((version) => version.ref.version === selected?.parentVersion)
    expect(v1?.status).toBe('superseded')
    expect(v1).not.toHaveProperty('approvalId')
    if (!v1) throw new Error('Fixture parent version missing')
    await expect(getPreview(adjacent.chatId, v1.ref)).resolves.toMatchObject({ ok: true, data: { version: reference } })
    expect(getPreview).toHaveBeenCalledWith(adjacent.chatId, reference)

    const legacy: ProposalReviewState = { governed: true, latest: null, correctionMode: 'unavailable' }
    expect(legacy.versions).toBeUndefined()
    expect(legacy.planPath).toBeUndefined()
  })

  it('binds the planned comparison request to both precise refs, without extending the legacy IPC', async () => {
    const compareRefs = vi.fn<C01ProposalApi['compareRefs']>().mockResolvedValue({
      ok: true, data: [{ type: 'removed', text: 'before' }, { type: 'added', text: 'after' }]
    })
    await expect(compareRefs(adjacent)).resolves.toMatchObject({ ok: true, data: [{ type: 'removed' }, { type: 'added' }] })
    expect(compareRefs).toHaveBeenCalledWith({
      chatId: 'chat-example',
      from: { proposalId: reference.proposalId, version: 1, contentHash: reference.contentHash },
      to: { proposalId: reference.proposalId, version: 2, contentHash: newerRef.contentHash }
    })
    expectTypeOf<ProposalComparisonRequest['from']>().toEqualTypeOf<ProposalRef>()
    expectTypeOf<ProposalComparisonRequest['to']>().toEqualTypeOf<ProposalRef>()
  })

  it('discards late comparison results after a new request, even when returning to the same selection', async () => {
    const first = deferredComparison()
    const newest = deferredComparison()
    const compareRefs = vi.fn<C01ProposalApi['compareRefs']>()
      .mockReturnValueOnce(first.promise).mockReturnValueOnce(newest.promise)
    const display = vi.fn()
    let generation = 0
    // Contract-consumer fixture. B7-U01 will wire the actual Renderer.
    const request = async (selection: ProposalComparisonRequest) => {
      const current = ++generation
      const result = await compareRefs(selection)
      if (current === generation && result.ok) display(result.data)
    }

    const oldLoad = request(adjacent)
    generation++ // The selected tab was left.
    const newLoad = request(adjacent)
    newest.resolve({ ok: true, data: [{ type: 'added', text: 'current result' }] })
    await newLoad
    first.resolve({ ok: true, data: [{ type: 'added', text: 'late result' }] })
    await oldLoad
    expect(display).toHaveBeenCalledExactlyOnceWith([{ type: 'added', text: 'current result' }])
  })

  it('preserves the Registry category independently from route name and classification, and all phase values', () => {
    const routes = (['analysis', 'execution', 'both'] as const).map((phase): CapabilityRouteSummary => ({
      route: 'example.same-name',
      category: 'fileReadCapability',
      phase,
      classification: 'restricted',
      executionOwner: 'host',
      enforcementAuthority: 'host',
      availability: 'unknown',
      enforcement: 'none',
      verification: 'unverified',
      limitations: []
    }))
    const status: RuntimeStatus = {
      runtimeId: 'opencode-acp', policy: 'restricted', observedAt: legacyPreview.version.createdAt,
      activeTaskCount: 0, currentCapability: { snapshotId: 'snapshot-example', routes }
    }
    expect(JSON.parse(JSON.stringify(status)).currentCapability.routes).toEqual(routes)
    expect(routes.map((route) => [route.category, route.phase])).toEqual([
      ['fileReadCapability', 'analysis'], ['fileReadCapability', 'execution'], ['fileReadCapability', 'both']
    ])
    expectTypeOf<CapabilityRouteSummary['category']>().toEqualTypeOf<keyof CapabilityRoutes>()
    expectTypeOf<CapabilityRouteSummary['phase']>().toEqualTypeOf<CapabilityRoute['phase']>()
  })

  it('refreshes the receipt preview after a matching chat event and suppresses a duplicate submit', async () => {
    const revise = vi.fn<C01ProposalApi['revise']>().mockResolvedValue({ ok: true, data: { accepted: true } })
    const getReviewState = vi.fn<C01ProposalApi['getReviewState']>().mockResolvedValue({ ok: true, data: reviewState })
    const getPreview = vi.fn<C01ProposalApi['getPreview']>().mockResolvedValue({
      ok: true, data: { ...legacyPreview, version: { ...legacyPreview.version, ...newerRef, parentVersion: 1 } }
    })
    const input: CorrectionRequest = { chatId: adjacent.chatId, expected: reference, category: 'outcome-change', text: 'Change the target' }
    let pending = false
    // Minimal fixture for the documented receipt/event sequence, not a production subscriber.
    async function submit() {
      if (pending) return
      pending = true
      const receipt = await revise(input)
      if (!receipt.ok) pending = false
    }
    async function onEvent(event: ChatEvent) {
      if (!pending || event.type !== 'items-reset' || event.chatId !== input.chatId) return
      const result = await getReviewState(input.chatId)
      if (result.ok && result.data.latest) await getPreview(input.chatId, result.data.latest.ref)
      pending = false
    }

    await Promise.all([submit(), submit()])
    expect(revise).toHaveBeenCalledExactlyOnceWith(input)
    await onEvent({ type: 'items-reset', chatId: 'other-chat', items: [] })
    expect(getReviewState).not.toHaveBeenCalled()
    await onEvent({ type: 'items-reset', chatId: input.chatId, items: [] })
    expect(getReviewState).toHaveBeenCalledExactlyOnceWith(input.chatId)
    expect(getPreview).toHaveBeenCalledExactlyOnceWith(input.chatId, newerRef)
    expect(getReviewState).toHaveBeenCalledBefore(getPreview)
  })

  it('retains a stale correction as an unsubmitted draft while refreshing the latest version', async () => {
    const input: CorrectionRequest = { chatId: adjacent.chatId, expected: reference, category: 'missing-requirement', text: 'Keep the filters' }
    const revise = vi.fn<C01ProposalApi['revise']>().mockResolvedValue({
      ok: false, error: { code: 'STALE_PROPOSAL', message: '方案已更新。' }
    })
    const getReviewState = vi.fn<C01ProposalApi['getReviewState']>().mockResolvedValue({ ok: true, data: reviewState })
    const result = await revise(input)
    const draft = !result.ok && result.error.code === 'STALE_PROPOSAL'
      ? { ...input, latestReview: await getReviewState(input.chatId) }
      : null

    expect(draft).toMatchObject({ text: input.text, category: input.category, expected: reference })
    expect(draft?.latestReview).toMatchObject({ ok: true, data: { latest: { ref: newerRef } } })
    expect(revise).toHaveBeenCalledOnce()
  })

  it('keeps Renderer projections free of writable domain and authorization records', () => {
    expectTypeOf<ProposalVersionSummary['ref']>().toEqualTypeOf<ProposalRef>()
    expectTypeOf<'approvalId' extends keyof ProposalVersionSummary ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<'proposal' extends keyof ExecutionTaskDetailView ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<'approvals' extends keyof ProposalReviewState ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<'rawError' extends keyof ExecutionTaskDetailView ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<string>().not.toExtend<NonNullable<ExecutionTaskDetailView['failureCode']>>()
  })
})
