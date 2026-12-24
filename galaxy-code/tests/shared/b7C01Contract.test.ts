import { describe, expect, expectTypeOf, it } from 'vitest'
import type { GalaxyApi } from '../../src/shared/api'
import type {
  CapabilitySnapshotReference,
  C01ExecutionApi,
  C01ProposalApi,
  CorrectionRequest,
  EvidenceReference,
  ExecutionTaskDetailView,
  IntentPreview,
  ProgressSnapshot,
  RuntimeStatus,
  WorkspaceChangeObservation
} from '../../src/shared/b7C01'
import type { ExecutionApi, ExecutionEventDTO, ExecutionTask, TaskSummary } from '../../src/shared/execution'
import type { ApprovalRecord, ProposalRef } from '../../src/shared/proposals'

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

describe('B7 C01 shared contracts', () => {
  it('preserves existing IPC shapes without exposing planned methods in GalaxyApi', () => {
    expectTypeOf<C01ProposalApi>().toExtend<GalaxyApi['proposals']>()
    expectTypeOf<C01ExecutionApi>().toExtend<ExecutionApi>()
    expectTypeOf<C01ProposalApi['compare']>().toEqualTypeOf<GalaxyApi['proposals']['compare']>()
    expectTypeOf<C01ExecutionApi['listEvents']>().toEqualTypeOf<ExecutionApi['listEvents']>()
    expectTypeOf<'revise' extends keyof GalaxyApi['proposals'] ? true : false>().toEqualTypeOf<false>()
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
})
