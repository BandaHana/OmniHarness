import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  History,
  RefreshCw,
  ShieldAlert,
  Square,
  X
} from 'lucide-react'
import type {
  CorrectionCategory,
  IntentPreview,
  ProposalComparison,
  ProposalReviewState,
  ProposalVersionSummary
} from '@shared/b7C01'
import type { ProposalDecisionInput, ProposalRef, ProposalReview, TaskPermission } from '@shared/proposals'
import { buildPlan } from '../lib/plan'
import { useLocale, useZhFirstT } from '../lib/i18n'
import {
  CORRECTION_CATEGORIES,
  RequestGenerationGuard,
  findAdjacentComparisonRefs,
  formatBuildBlocker,
  formatC01Error,
  formatProposalStatus,
  getCorrectionCategoryLabel,
  productionProposalAdapter,
  refsEqual,
  type C01ProposalAdapter
} from '../lib/proposalAdapter'
import {
  INITIAL_CORRECTION_STATE,
  RevisionController,
  canBuildDisplayedVersion,
  type CorrectionDraftState,
  type RevisionPhase
} from '../lib/revisionController'
import { stripYamlFrontmatter } from '../lib/textFormat'
import { cn } from '../lib/utils'
import { useStore } from '../store'
import { Markdown } from './Markdown'
import { TaskPermissionInfo, TaskPermissionRevision } from './TaskPermissionControl'
import { Skeleton } from './ui'

export type { CorrectionDraftState, RevisionPhase }

function toneClasses(tone: 'neutral' | 'warn' | 'ok' | 'error'): string {
  switch (tone) {
    case 'ok':
      return 'border-ok/30 bg-ok/10 text-ok'
    case 'warn':
      return 'border-warn/30 bg-warn/10 text-warn'
    case 'error':
      return 'border-danger/30 bg-danger/10 text-danger'
    default:
      return 'border-line bg-inset text-muted'
  }
}

function formatExpectedFiles(summary: IntentPreview['summary'], tz: (zh: string, en: string) => string): ReactNode {
  const files = summary.expectedFiles
  if (files === null) return <span className="text-subtle">{tz('未知', 'Unknown')}</span>
  if (files.length === 0) return <span className="text-muted">{tz('方案明确未涉及文件修改', 'No file changes declared')}</span>
  return (
    <ul className="space-y-1 text-[12.5px]">
      {files.map((item, idx) => {
        if (item.kind === 'path') {
          return (
            <li key={`path-${idx}`} className="flex items-center gap-1.5">
              <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-[11.5px] text-fg">{item.relativePath}</code>
              <span className="text-[11px] text-subtle">{tz('文件', 'file')}</span>
            </li>
          )
        }
        if (item.kind === 'module') {
          return (
            <li key={`mod-${idx}`} className="flex items-center gap-1.5">
              <span className="font-medium text-fg">{item.label}</span>
              <span className="text-[11px] text-subtle">{tz('模块', 'module')}</span>
            </li>
          )
        }
        return (
          <li key={`unk-${idx}`} className="text-muted">
            {tz('未知：', 'Unknown: ')}{item.reason}
          </li>
        )
      })}
    </ul>
  )
}

function SummaryFieldRow({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-0.5 border-b border-line/60 py-2 last:border-b-0">
      <dt className="shrink-0 text-[12px] font-medium text-subtle">{label}</dt>
      <dd className="min-w-0 break-words text-[12.5px] leading-[1.55] text-fg">{children}</dd>
    </div>
  )
}

export interface IntentPreviewViewProps {
  readonly source: 'ipc' | 'unavailable' | 'fixture'
  readonly loading: boolean
  readonly loadError: string | null
  readonly reviewState: ProposalReviewState | null
  readonly preview: IntentPreview | null
  readonly selectedRef: ProposalRef | null
  readonly root?: string | null
  readonly freshReview: ProposalReview | null
  readonly freshReviewBusy: boolean
  readonly freshReviewError: string | null
  readonly chatRunning: boolean
  readonly showCompare: boolean
  readonly compareBusy: boolean
  readonly compareError: string | null
  readonly compareParts: ProposalComparison | null
  readonly correction: CorrectionDraftState
  readonly actionBusy: boolean
  readonly actionError: string | null
  readonly onRefresh: () => void
  readonly onSelectVersion: (ref: ProposalRef) => void
  readonly onToggleCompare: () => void
  readonly onOpenCorrection: () => void
  readonly onCancelCorrection: () => void
  readonly onCorrectionCategoryChange: (category: CorrectionCategory) => void
  readonly onCorrectionTextChange: (text: string) => void
  readonly onSubmitCorrection: () => void
  readonly onResubmitOnLatest?: (latestRef: ProposalRef) => void
  readonly onStopGeneration: () => void
  readonly onRevisePermission?: (permission: TaskPermission) => void
  readonly onApprove: () => void
  readonly onReject: () => void
  readonly onRevoke: () => void
  readonly onBuild: () => void
  readonly onSwitchToDraft?: () => void
}

/**
 * Pure presentation component for GP-01-B Intent Alignment Preview.
 * Can be rendered directly in unit/SSR tests with typed C01 v1.1 fixtures.
 */
export function IntentPreviewView(props: IntentPreviewViewProps): ReactNode {
  const {
    source,
    loading,
    loadError,
    reviewState,
    preview,
    selectedRef,
    root,
    freshReview,
    freshReviewBusy,
    freshReviewError,
    chatRunning,
    showCompare,
    compareBusy,
    compareError,
    compareParts,
    correction,
    actionBusy,
    actionError,
    onRefresh,
    onSelectVersion,
    onToggleCompare,
    onOpenCorrection,
    onCancelCorrection,
    onCorrectionCategoryChange,
    onCorrectionTextChange,
    onSubmitCorrection,
    onResubmitOnLatest,
    onStopGeneration,
    onRevisePermission,
    onApprove,
    onReject,
    onRevoke,
    onBuild,
    onSwitchToDraft
  } = props

  const tz = useZhFirstT()
  const locale = useLocale()
  const isEn = typeof window !== 'undefined' && locale === 'en'
  const versions = reviewState?.versions ?? []
  const latestRef = reviewState?.latest?.ref ?? null
  const activeVersionSummary = useMemo<ProposalVersionSummary | undefined>(() => {
    if (!selectedRef) return versions[versions.length - 1]
    return versions.find((entry) => refsEqual(entry.ref, selectedRef))
  }, [selectedRef, versions])

  const isLatest = latestRef && preview ? refsEqual(preview.version, latestRef) : false
  const adjacentRefs = useMemo(
    () => findAdjacentComparisonRefs(versions, activeVersionSummary),
    [activeVersionSummary, versions]
  )

  const statusDisplay = useMemo(() => {
    if (!preview) return null
    const baseStatus = activeVersionSummary?.status ?? (isLatest ? reviewState?.latest?.status : 'superseded') ?? 'awaiting-approval'
    return formatProposalStatus(baseStatus, isLatest, isEn)
  }, [activeVersionSummary?.status, isLatest, preview, reviewState?.latest?.status, isEn])

  const blockerDisplay = useMemo(() => {
    if (!isLatest) return null
    return formatBuildBlocker(reviewState?.latest?.buildBlocker ?? null, isEn)
  }, [isLatest, reviewState?.latest?.buildBlocker, isEn])

  const isRevokedByRuntimeChange =
    isLatest &&
    freshReview?.latestApproval?.status === 'revoked' &&
    freshReview.latestApproval.reason === 'runtime_changed'

  // Authorization is NEVER derived from buildBlocker === null or fixture state.
  // Build strictly requires fresh proposals.review with canBuild === true and latestApproval.
  const canApproveCurrent =
    source !== 'unavailable' &&
    isLatest &&
    !chatRunning &&
    !freshReviewBusy &&
    !actionBusy &&
    !!freshReview?.scope &&
    freshReview.draftMatches &&
    !preview?.version.permissionUnconfirmed &&
    !freshReview.canBuild &&
    freshReview.latestApproval?.status !== 'rejected' &&
    refsEqual(freshReview.document.versions.find((v) => v.version === freshReview.document.proposal.latestVersion), preview?.version)

  const canRejectCurrent =
    source !== 'unavailable' &&
    isLatest &&
    !chatRunning &&
    !freshReviewBusy &&
    !actionBusy &&
    !!freshReview?.scope &&
    freshReview.draftMatches &&
    freshReview.latestApproval?.status !== 'rejected'

  const canRevokeCurrent =
    source !== 'unavailable' &&
    isLatest &&
    !freshReviewBusy &&
    !actionBusy &&
    freshReview?.latestApproval?.status === 'approved'

  const canBuildCurrent = !chatRunning && canBuildDisplayedVersion({
    source,
    isLatest,
    preview,
    freshReview,
    freshReviewBusy,
    actionBusy
  })

  const staleHasNewerLatest =
    correction.phase === 'stale' &&
    !!latestRef &&
    !refsEqual(latestRef, correction.expectedRef)

  const isCorrectionLocked =
    correction.phase === 'submitting' || correction.phase === 'accepted-waiting'

  const correctionSectionRef = useRef<HTMLElement>(null)
  const correctionTextareaRef = useRef<HTMLTextAreaElement>(null)
  const prevCorrectionOpen = useRef(false)
  useEffect(() => {
    if (correction.open && !prevCorrectionOpen.current) {
      correctionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      correctionTextareaRef.current?.focus({ preventScroll: true })
    }
    prevCorrectionOpen.current = correction.open
  }, [correction.open])

  const hasUnavailableError = source === 'unavailable'

  if (hasUnavailableError) {
    return (
      <div className="flex h-full flex-col overflow-y-auto p-4 text-[13px] text-fg">
        <div className="rounded-lg border border-warn/30 bg-warn/10 p-3.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-warn" />
            <div className="min-w-0 space-y-1.5">
              <div className="font-medium text-fg">{tz('正式方案预览接口暂未接线', 'Formal proposal preview API not connected')}</div>
              <p className="text-[12.5px] leading-[1.55] text-muted">
                {tz(
                  '当前版本的宿主尚未注册 C01 方案预览、修订与精确比较接口（',
                  'This host build has not registered the C01 proposal preview, revision, and exact compare APIs ('
                )}
                <code className="font-mono text-[11.5px]">proposals.getPreview</code>
                {tz(' 等）。为保证真实性，本界面不会使用模拟数据或伪造批准状态。', ', etc.). To stay honest, this view never uses mock data or fabricated approvals.')}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {onSwitchToDraft && (
                  <button
                    type="button"
                    onClick={onSwitchToDraft}
                    className="rounded-md border border-line bg-elev px-2.5 py-1 text-[12px] font-medium text-fg hover:bg-hover"
                  >
                    {tz('查看草稿文件', 'View draft file')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefresh}
                  className="rounded-md px-2 py-1 text-[12px] text-subtle hover:bg-hover hover:text-fg"
                >
                  {tz('重新检测', 'Recheck')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-bg text-[13px] text-fg">
      {/* Top status & version bar */}
      <div className="flex min-h-[45px] shrink-0 flex-wrap items-center gap-2 border-b border-line bg-bg px-4 py-2">
        {source === 'fixture' && (
          <span className="rounded-md bg-warn/12 px-2 py-0.5 text-[11px] font-medium text-warn">
            {tz('Fixture 演示数据 · 无真实授权', 'Fixture demo data · No real authorization')}
          </span>
        )}
        {versions.length > 0 && (
          <div className="flex min-w-0 items-center gap-1.5">
            <History size={13} className="shrink-0 text-subtle" />
            <select
              aria-label={tz('选择方案版本', 'Select proposal version')}
              value={selectedRef ? `${selectedRef.proposalId}@${selectedRef.version}:${selectedRef.contentHash}` : ''}
              onChange={(event) => {
                const chosen = versions.find(
                  (entry) => `${entry.ref.proposalId}@${entry.ref.version}:${entry.ref.contentHash}` === event.target.value
                )
                if (chosen) onSelectVersion(chosen.ref)
              }}
              className="min-w-0 max-w-[220px] rounded-md border border-line bg-elev px-2 py-1 text-[12px] text-fg"
            >
              {versions.map((entry) => {
                const entryIsLatest = !!latestRef && refsEqual(entry.ref, latestRef)
                const label = entryIsLatest
                  ? tz(`v${entry.ref.version} · 当前版本`, `v${entry.ref.version} · Current`)
                  : entry.status === 'approved'
                    ? tz(`v${entry.ref.version} · 历史版本（曾审批）`, `v${entry.ref.version} · Historical (approved)`)
                    : tz(`v${entry.ref.version} · 历史版本`, `v${entry.ref.version} · Historical`)
                return (
                  <option
                    key={`${entry.ref.proposalId}@${entry.ref.version}:${entry.ref.contentHash}`}
                    value={`${entry.ref.proposalId}@${entry.ref.version}:${entry.ref.contentHash}`}
                  >
                    {label}
                  </option>
                )
              })}
            </select>
          </div>
        )}
        {statusDisplay && (
          statusDisplay.tone === 'warn' || statusDisplay.tone === 'error' ? (
            <span className={cn('rounded-full border px-2 py-0.5 text-[11.5px] font-medium', toneClasses(statusDisplay.tone))}>
              {statusDisplay.label}
            </span>
          ) : (
            <span className={cn('inline-flex items-center gap-1.5 text-[12px]', statusDisplay.tone === 'ok' ? 'text-ok' : 'text-muted')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', statusDisplay.tone === 'ok' ? 'bg-ok' : 'bg-subtle')} />
              {statusDisplay.label}
            </span>
          )
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {adjacentRefs && (
            <button
              type="button"
              onClick={onToggleCompare}
              className={cn(
                'flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] transition-colors',
                showCompare ? 'border-fg/30 bg-active text-fg' : 'border-line bg-elev text-muted hover:bg-hover hover:text-fg'
              )}
            >
              <ArrowLeftRight size={12} />
              {showCompare ? tz('查看完整正文', 'Show full proposal') : tz(`比较 v${adjacentRefs.from.version} → v${adjacentRefs.to.version}`, `Compare v${adjacentRefs.from.version} → v${adjacentRefs.to.version}`)}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            title={tz('刷新方案状态', 'Refresh proposal state')}
            aria-label={tz('刷新方案状态', 'Refresh proposal state')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg disabled:opacity-40"
          >
            <RefreshCw size={13} className={cn(loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {loadError && (
          <div role="alert" className="mb-3 rounded-lg border border-danger/30 bg-danger/10 p-2.5 text-[12.5px] text-danger">
            {loadError}
          </div>
        )}

        {loading && !preview && (
          <div className="space-y-4" aria-busy="true">
            <span className="sr-only">{tz('正在读取冻结方案…', 'Loading frozen proposal…')}</span>
            <section className="rounded-lg border border-line bg-elev px-3.5 py-1.5">
              <div className="divide-y divide-line/60">
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <div key={index} className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 py-2.5">
                    <Skeleton className="h-3.5 w-16" />
                    <div className="space-y-1.5">
                      <Skeleton className={cn('h-3.5', index % 2 === 0 ? 'w-3/4' : 'w-1/2')} />
                      {index === 2 && <Skeleton className="h-3.5 w-2/3" />}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className="space-y-2 rounded-lg border border-line bg-bg px-3.5 py-3">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </section>
          </div>
        )}

        {!loading && !preview && !loadError && (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-subtle">
            <FileText size={20} />
            <div className="text-[13px] text-muted">{tz('当前对话还没有冻结的方案版本', 'No frozen proposal version yet')}</div>
            <div className="text-[12px]">{tz('在 Plan 模式下描述你的目标后，方案会显示在这里供审阅与纠错。', 'Describe your goal in Plan mode and the proposal will appear here for review and correction.')}</div>
          </div>
        )}

        {preview && (
          <div className="space-y-4">
            {/* Actionable status explanation banner (abnormal / pending only) */}
            {(blockerDisplay?.tone === 'warn' || blockerDisplay?.tone === 'error' || (!blockerDisplay && (statusDisplay?.tone === 'warn' || statusDisplay?.tone === 'error'))) && (
              <div className={cn('rounded-lg border px-3 py-2 text-[12px] leading-[1.5]', toneClasses(blockerDisplay?.tone ?? statusDisplay?.tone ?? 'neutral'))}>
                <div className="flex items-start gap-2">
                  <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-medium">{blockerDisplay?.label ?? statusDisplay?.label}：</span>
                    <span>{blockerDisplay?.detail ?? statusDisplay?.detail}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Revision / misunderstanding callout (CR-03) */}
            {preview.summary.previousMisunderstanding && (
              <div className="rounded-lg border border-accent/30 bg-active px-3.5 py-2.5 text-[12.5px]">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-fg">
                  <span>{tz('上一版理解偏差说明', 'Previous misunderstanding')}</span>
                  {preview.summary.correctionCategory && (
                    <span className="rounded-full border border-accent/35 bg-elev px-2 py-0 text-[11px] text-accent">
                      {getCorrectionCategoryLabel(preview.summary.correctionCategory, isEn)}
                    </span>
                  )}
                </div>
                <p className="leading-[1.55] text-fg">{preview.summary.previousMisunderstanding}</p>
              </div>
            )}

            {/* Exact adjacent version comparison */}
            {showCompare && (
              <section aria-label={tz('相邻版本差异', 'Adjacent version diff')} className="overflow-hidden rounded-lg border border-line bg-elev">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-elev px-3 py-2 text-[12px]">
                  <span className="font-medium text-fg">
                    {adjacentRefs ? tz(`精确差异对比：v${adjacentRefs.from.version} → v${adjacentRefs.to.version}`, `Exact diff: v${adjacentRefs.from.version} → v${adjacentRefs.to.version}`) : tz('相邻版本差异', 'Adjacent version diff')}
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="rounded px-1.5 py-0.5 omni-diff-add">{tz('＋ 新增', '+ Added')}</span>
                    <span className="rounded px-1.5 py-0.5 line-through omni-diff-del">{tz('－ 删除', '- Removed')}</span>
                  </div>
                </div>
                <div className="p-2.5">
                  {compareBusy && (
                    <div className="py-4 text-center text-[12px] text-subtle">{tz('正在对比精确版本…', 'Comparing exact versions…')}</div>
                  )}
                  {!compareBusy && compareError && (
                    <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-2 text-[12px] text-danger">
                      {compareError}
                    </div>
                  )}
                  {!compareBusy && !compareError && compareParts && (
                    <div className="max-h-[48vh] overflow-auto rounded-md border border-line bg-inset py-1 font-mono text-[12px] leading-[1.65]">
                      {compareParts.length === 0 ? (
                        <div className="px-3 py-2 text-subtle">{tz('两个版本正文无差异。', 'No textual difference between these versions.')}</div>
                      ) : (
                        compareParts.map((part, idx) => (
                          <div
                            key={idx}
                            className={cn(
                              'whitespace-pre-wrap break-words px-3 py-0.5',
                              part.type === 'added' && 'omni-diff-add',
                              part.type === 'removed' && 'omni-diff-del line-through',
                              part.type === 'unchanged' && 'text-fg'
                            )}
                          >
                            {part.type === 'added' ? '+ ' : part.type === 'removed' ? '- ' : '  '}
                            {part.text}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Cohesive 6-item structured summary (no 6 repetitive heavy cards) */}
            {!showCompare && (
              <>
                {isRevokedByRuntimeChange && (
                  <section role="status" data-runtime-revoked-banner="true" className="mb-3 rounded-lg border border-warn/35 bg-warn/10 px-3.5 py-2.5 text-[12.5px] text-warn">
                    <div className="font-medium">
                      {tz('原批准已因运行环境变化而撤销，请重新批准。', 'The previous approval was revoked because the runtime changed. Please approve again.')}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                      {onSwitchToDraft && (
                        <button type="button" onClick={onSwitchToDraft} className="cursor-pointer underline hover:opacity-80">
                          {tz('查看原方案', 'View original proposal')}
                        </button>
                      )}
                      {canApproveCurrent && (
                        <button type="button" disabled={actionBusy} onClick={onApprove} className="cursor-pointer rounded border border-warn/45 bg-bg px-2 py-0.5 font-medium text-warn hover:bg-warn/10 disabled:opacity-45">
                          {tz(`重新批准 v${preview.version.version}`, `Approve v${preview.version.version} again`)}
                        </button>
                      )}
                    </div>
                  </section>
                )}
                {isLatest && freshReview && !freshReview.scope && (
                  <section role="alert" className="mb-3 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2 text-[12px] text-danger">
                    {tz('当前运行环境或工作区不支持该方案的审批与执行，请切换至兼容的运行环境后再批准。', 'The current runtime or workspace is unavailable for this proposal. Switch to a compatible runtime before approving.')}
                  </section>
                )}
                <section className="mb-3 space-y-2 rounded-lg border border-line bg-elev p-3">
                  <TaskPermissionInfo permission={preview.version.permission} unconfirmed={preview.version.permissionUnconfirmed} />
                  {isLatest && onRevisePermission && <TaskPermissionRevision
                    key={preview.version.contentHash + ':' + preview.version.version}
                    permission={preview.version.permission} unconfirmed={preview.version.permissionUnconfirmed}
                    disabled={actionBusy || chatRunning || freshReviewBusy || source !== 'ipc'}
                    onRevise={onRevisePermission} />}
                </section>
                <section aria-label={tz('方案要点', 'Proposal summary')} className="rounded-lg border border-line bg-elev px-3.5 py-1.5">
                  <dl>
                    <SummaryFieldRow label={tz('任务目标', 'Goal')}>
                      {preview.summary.goal ?? <span className="text-subtle">{tz('未知', 'Unknown')}</span>}
                    </SummaryFieldRow>
                    <SummaryFieldRow label={tz('预期结果', 'Expected outcome')}>
                      {preview.summary.expectedOutcome ?? <span className="text-subtle">{tz('未知', 'Unknown')}</span>}
                    </SummaryFieldRow>
                    <SummaryFieldRow label={tz('主要步骤', 'Key steps')}>
                      {preview.summary.steps === null ? (
                        <span className="text-subtle">{tz('未知', 'Unknown')}</span>
                      ) : preview.summary.steps.length === 0 ? (
                        <span className="text-muted">{tz('暂无步骤', 'No steps')}</span>
                      ) : (
                        <ol className="list-decimal space-y-0.5 pl-4">
                          {preview.summary.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      )}
                    </SummaryFieldRow>
                    <SummaryFieldRow label={tz('预计文件/模块', 'Expected files')}>
                      {formatExpectedFiles(preview.summary, tz)}
                    </SummaryFieldRow>
                    <SummaryFieldRow label={tz('技术假设', 'Assumptions')}>
                      {preview.summary.assumptions === null ? (
                        <span className="text-subtle">{tz('未知', 'Unknown')}</span>
                      ) : preview.summary.assumptions.length === 0 ? (
                        <span className="text-muted">{tz('无额外假设', 'No extra assumptions')}</span>
                      ) : (
                        <ul className="list-disc space-y-0.5 pl-4">
                          {preview.summary.assumptions.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </SummaryFieldRow>
                    <SummaryFieldRow label={tz('不确定性', 'Uncertainties')}>
                      {preview.summary.uncertainties === null ? (
                        <span className="text-subtle">{tz('未知', 'Unknown')}</span>
                      ) : preview.summary.uncertainties.length === 0 ? (
                        <span className="text-muted">{tz('暂无明确不确定项', 'No explicit uncertainties')}</span>
                      ) : (
                        <ul className="list-disc space-y-0.5 pl-4">
                          {preview.summary.uncertainties.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </SummaryFieldRow>
                  </dl>
                </section>

                {/* Full frozen Markdown body */}
                <section aria-label={tz('冻结方案全文', 'Frozen proposal body')} className="rounded-lg border border-line bg-bg px-3.5 py-3">
                  <div className="mb-2 flex items-center justify-between border-b border-line/60 pb-1.5 text-[11.5px] text-subtle">
                    <span>{tz(`冻结方案全文（v${preview.version.version} · 只读）`, `Frozen proposal body (v${preview.version.version} · Read-only)`)}</span>
                    {!isLatest && <span>{tz('历史版本仅供回看', 'Historical version (read-only)')}</span>}
                  </div>
                  <Markdown
                    text={stripYamlFrontmatter(preview.previewMarkdown ?? preview.version.content)}
                    root={root}
                    html={false}
                    allowRemoteImages={false}
                  />
                </section>

                {/* Subtle collapsible technical info for users who want IDs/hashes */}
                <details className="rounded-md border border-line/60 bg-elev/30 px-3 py-1.5 text-[11.5px] text-subtle">
                  <summary className="cursor-pointer select-none hover:text-fg">{tz('技术详情（版本引用与校验哈希）', 'Technical details (version ref & SHA-256)')}</summary>
                  <div className="mt-1.5 space-y-1 break-all font-mono text-[11px]">
                    <div>{tz(`版本：v${preview.version.version}（父版本：${preview.version.parentVersion ?? '无'}）`, `Version: v${preview.version.version} (parent: ${preview.version.parentVersion ?? 'none'})`)}</div>
                    <div>{tz('方案 ID：', 'Proposal ID: ')}{preview.version.proposalId}</div>
                    <div>SHA-256：{preview.version.contentHash}</div>
                    <div>{tz('来源：', 'Source: ')}{preview.version.createdByRuntime}</div>
                    <div>{tz('创建时间：', 'Created at: ')}{preview.version.createdAt}</div>
                  </div>
                </details>
              </>
            )}

            {/* Four-category Correction workflow */}
            {correction.open && (
              <section ref={correctionSectionRef} aria-label={tz('指出理解偏差', 'Point out misunderstanding')} className="rounded-xl border border-line-strong bg-elev p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-fg">{tz('指出理解偏差 / 请求修订', 'Request revision / correction')}</span>
                  {!isCorrectionLocked && (
                    <button
                      type="button"
                      onClick={onCancelCorrection}
                      aria-label={tz('关闭纠错', 'Close correction')}
                      className="rounded p-1 text-subtle hover:bg-hover hover:text-fg"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {correction.phase === 'stale' && (
                  <div role="alert" className="mb-2.5 rounded-md border border-warn/40 bg-warn/10 p-2 text-[12px] text-warn">
                    <div>
                      {isEn ? (
                        <>
                          Your correction drafted against <strong>v{correction.expectedRef?.version ?? '?'}</strong> is preserved
                          {staleHasNewerLatest && latestRef ? <>, while the latest version is now <strong>v{latestRef.version}</strong></> : ', and the proposal has been updated'}.
                          It will not be auto-resent or rebound. Inspect the latest version first, then explicitly resubmit.
                        </>
                      ) : (
                        <>
                          你基于 <strong>v{correction.expectedRef?.version ?? '?'}</strong> 编写的纠错已保留
                          {staleHasNewerLatest && latestRef ? <>，当前最新版本为 <strong>v{latestRef.version}</strong></> : '，方案版本已更新'}
                          。系统不会自动重发或改绑，请先查看最新版本，再明确选择重新提交。
                        </>
                      )}
                    </div>
                  </div>
                )}

                {correction.phase === 'stopped' && correction.message && (
                  <div role="status" className="mb-2.5 rounded-md border border-line bg-inset p-2 text-[12px] text-fg">
                    {correction.message}
                  </div>
                )}

                {correction.phase === 'accepted-waiting' && (
                  <div role="status" className="mb-2.5 flex items-center justify-between gap-2 rounded-md border border-line bg-inset p-2.5 text-[12px] text-fg">
                    <span className="flex items-center gap-1.5">
                      <Clock size={13} className="shrink-0 animate-pulse text-subtle" />
                      {correction.message ?? tz('已接收修订请求，正在等待新版方案生成（尚未完成或批准）。', 'Revision accepted; waiting for the new proposal version (not yet completed or approved).')}
                    </span>
                    <button
                      type="button"
                      onClick={onStopGeneration}
                      className="flex shrink-0 items-center gap-1 rounded border border-line bg-elev px-2 py-1 text-[11.5px] hover:bg-hover"
                    >
                      <Square size={11} />
                      {tz('停止生成', 'Stop')}
                    </button>
                  </div>
                )}

                {correction.phase === 'completed' && correction.message && (
                  <div role="status" className="mb-2.5 flex items-center gap-1.5 rounded-md border border-ok/30 bg-ok/10 p-2 text-[12px] text-ok">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span>{correction.message}</span>
                  </div>
                )}

                {correction.error && (
                  <div role="alert" className="mb-2.5 rounded-md border border-danger/30 bg-danger/10 p-2 text-[12px] text-danger">
                    {correction.error}
                  </div>
                )}

                <fieldset disabled={isCorrectionLocked} className="space-y-2.5 disabled:opacity-60">
                  <legend className="sr-only">{tz('纠错类型', 'Correction category')}</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CORRECTION_CATEGORIES.map((item) => {
                      const active = correction.category === item.value
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => onCorrectionCategoryChange(item.value)}
                          className={cn(
                            'cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors',
                            active ? 'border-accent bg-active text-fg' : 'border-line bg-bg text-muted hover:bg-hover hover:text-fg'
                          )}
                        >
                          <div className="text-[12px] font-medium">{isEn ? item.labelEn : item.label}</div>
                          <div className="truncate text-[11px] text-subtle">{isEn ? item.hintEn : item.hint}</div>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <textarea
                      ref={correctionTextareaRef}
                      value={correction.text}
                      onChange={(event) => onCorrectionTextChange(event.target.value)}
                      rows={3}
                      maxLength={4000}
                      placeholder={tz('请具体说明 Agent 哪里理解偏差、缺少什么要求，或你希望的最终结果…', 'Explain what was misunderstood, what requirement is missing, or the outcome you want…')}
                      className="w-full resize-y rounded-md border border-line bg-bg px-2.5 py-2 text-[12.5px] leading-[1.5] text-fg placeholder:text-subtle focus:border-line-strong focus:outline-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-[11px] text-subtle">
                      <span>
                        {tz('目标引用：', 'Target ref: ')}{correction.expectedRef ? `v${correction.expectedRef.version}` : tz('未指定', 'None')}
                      </span>
                      <span className="tabular-nums">{correction.text.trim().length} / 4000</span>
                    </div>
                  </div>
                </fieldset>

                <div className="mt-3 flex items-center justify-end gap-2">
                  {!isCorrectionLocked && (
                    <button
                      type="button"
                      onClick={onCancelCorrection}
                      className="rounded-md border border-line px-3 py-1 text-[12px] text-muted hover:bg-hover hover:text-fg"
                    >
                      {tz('取消', 'Cancel')}
                    </button>
                  )}
                  {staleHasNewerLatest && latestRef && onResubmitOnLatest ? (
                    <button
                      type="button"
                      disabled={isCorrectionLocked || correction.text.trim().length === 0 || reviewState?.correctionMode === 'unavailable'}
                      onClick={() => onResubmitOnLatest(latestRef)}
                      className="rounded-md bg-fg px-3 py-1 text-[12px] font-medium text-bg hover:opacity-90 disabled:opacity-40"
                    >
                      {tz(`基于最新版本 v${latestRef.version} 重新提交`, `Resubmit on latest v${latestRef.version}`)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isCorrectionLocked || correction.text.trim().length === 0 || reviewState?.correctionMode === 'unavailable'}
                      onClick={onSubmitCorrection}
                      className="rounded-md bg-fg px-3 py-1 text-[12px] font-medium text-bg hover:opacity-90 disabled:opacity-40"
                    >
                      {correction.phase === 'submitting'
                        ? tz('正在提交…', 'Submitting…')
                        : correction.phase === 'accepted-waiting'
                          ? tz('等待生成中…', 'Waiting…')
                          : correction.phase === 'stale'
                            ? tz('重新提交纠错', 'Resubmit correction')
                            : tz('提交纠错并生成新版', 'Submit correction')}
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Footer: Correction entry + Independent Approve & Build actions */}
      {loading && !preview && (
        <div className="flex min-h-[49px] shrink-0 items-center justify-between border-t border-line bg-elev/60 px-3.5 py-2.5">
          <Skeleton className="h-7 w-28 rounded-md" />
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-7 w-24 rounded-md" />
            <Skeleton className="h-7 w-20 rounded-md" />
          </div>
        </div>
      )}
      {preview && (
        <div className="min-h-[49px] shrink-0 space-y-2 border-t border-line bg-elev/95 px-4 py-2.5">
          {(actionError || freshReviewError) && (
            <div role="alert" className="text-[12px] text-danger">
              {actionError || freshReviewError}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {isLatest && !correction.open && (
              <button
                type="button"
                disabled={reviewState?.correctionMode === 'unavailable'}
                onClick={onOpenCorrection}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[12px] font-medium text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
              >
                <Edit3 size={12.5} />
                {tz('指出理解偏差', 'Request revision')}
              </button>
            )}
            {isLatest && reviewState?.correctionMode === 'switch-to-native' && (
              <span className="text-[11.5px] text-subtle">{tz('切换回 Galaxy Native 后可发起修订', 'Switch back to Galaxy Native to revise')}</span>
            )}
            {!isLatest && latestRef && (
              <button
                type="button"
                onClick={() => onSelectVersion(latestRef)}
                className="cursor-pointer rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[12px] text-fg hover:bg-hover"
              >
                {tz(`返回最新版本 v${latestRef.version}`, `Back to latest v${latestRef.version}`)}
              </button>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {canRevokeCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onRevoke}
                  className="cursor-pointer rounded-lg border border-danger/35 bg-bg px-2.5 py-1.5 text-[12px] font-medium text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {tz('撤销审批', 'Revoke approval')}
                </button>
              )}
              {canRejectCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onReject}
                  className="cursor-pointer rounded-lg border border-line-strong bg-bg px-2.5 py-1.5 text-[12px] font-medium text-fg hover:border-danger/35 hover:bg-danger/8 hover:text-danger disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {tz(`拒绝 v${preview.version.version}`, `Reject v${preview.version.version}`)}
                </button>
              )}
              {canApproveCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onApprove}
                  className="cursor-pointer rounded-lg border border-accent/40 bg-active px-3 py-1.5 text-[12px] font-medium text-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isRevokedByRuntimeChange
                    ? tz(`重新批准 v${preview.version.version}`, `Approve v${preview.version.version} again`)
                    : tz(`批准当前版本 v${preview.version.version}`, `Approve v${preview.version.version}`)}
                </button>
              )}
              {isLatest && (
                <button
                  type="button"
                  disabled={!canBuildCurrent}
                  onClick={onBuild}
                  title={canBuildCurrent ? tz('使用已批准版本启动受控执行', 'Start governed execution using the approved version') : tz('需先独立批准当前版本并通过宿主资格校验', 'Requires independent approval and host eligibility check')}
                  className="plan-build cursor-pointer rounded-lg px-3.5 py-1.5 text-[12px] font-medium hover:opacity-88 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {actionBusy ? tz('处理中…', 'Processing…') : `Build v${preview.version.version}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export interface IntentPreviewPanelProps {
  readonly chatId: string | null
  readonly path: string
  readonly root: string | null
  readonly adapter?: C01ProposalAdapter
  readonly onSwitchToDraft?: () => void
}

/**
 * Connected container component for GP-01-B inside SidePanel.
 * Handles C01 request generation guards, pre-submit event subscription,
 * receipt waiting, STALE_PROPOSAL draft preservation, and fresh review before Build.
 */
export function IntentPreviewPanel({
  chatId,
  path,
  root,
  adapter = productionProposalAdapter,
  onSwitchToDraft
}: IntentPreviewPanelProps): ReactNode {
  const notify = useStore((s) => s.notify)
  const chat = useStore((s) => (chatId ? s.chats[chatId] : undefined))
  const chatRunning = chat?.status === 'running' || chat?.status === 'awaiting'

  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reviewState, setReviewState] = useState<ProposalReviewState | null>(null)
  const [preview, setPreview] = useState<IntentPreview | null>(null)
  const [selectedRef, setSelectedRef] = useState<ProposalRef | null>(null)

  const [freshReview, setFreshReview] = useState<ProposalReview | null>(null)
  const [freshReviewBusy, setFreshReviewBusy] = useState(false)
  const [freshReviewError, setFreshReviewError] = useState<string | null>(null)

  const [showCompare, setShowCompare] = useState(false)
  const [compareBusy, setCompareBusy] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareParts, setCompareParts] = useState<ProposalComparison | null>(null)

  const [correction, setCorrection] = useState<CorrectionDraftState>(INITIAL_CORRECTION_STATE)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const activeChatRef = useRef(chatId)
  activeChatRef.current = chatId

  const stateGuard = useRef(new RequestGenerationGuard())
  const previewGuard = useRef(new RequestGenerationGuard())
  const compareGuard = useRef(new RequestGenerationGuard())
  const freshReviewGuard = useRef(new RequestGenerationGuard())
  const buildInFlight = useRef(false)
  const activeBuildTarget = useRef({ chatId, path })
  activeBuildTarget.current = { chatId, path }
  const controllerRef = useRef<RevisionController | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stateGuard.current.invalidate()
      previewGuard.current.invalidate()
      compareGuard.current.invalidate()
      freshReviewGuard.current.invalidate()
      controllerRef.current?.dispose()
    }
  }, [])

  const loadFreshReview = useCallback(
    async (targetChatId: string) => {
      if (adapter.source !== 'ipc') {
        freshReviewGuard.current.invalidate()
        setFreshReview(null)
        setFreshReviewError(null)
        return
      }
      const token = freshReviewGuard.current.begin(`${targetChatId}:${path}`)
      setFreshReviewBusy(true)
      setFreshReviewError(null)
      try {
        const result = await window.galaxy.proposals.review(targetChatId, path)
        if (!mountedRef.current || activeChatRef.current !== targetChatId || !freshReviewGuard.current.isCurrent(token)) {
          return
        }
        setFreshReview(result)
      } catch (err) {
        if (!mountedRef.current || activeChatRef.current !== targetChatId || !freshReviewGuard.current.isCurrent(token)) {
          return
        }
        setFreshReview(null)
        setFreshReviewError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
      } finally {
        if (mountedRef.current && activeChatRef.current === targetChatId && freshReviewGuard.current.isCurrent(token)) {
          setFreshReviewBusy(false)
        }
      }
    },
    [adapter.source, path]
  )

  const loadPreviewForRef = useCallback(
    async (targetChatId: string, ref: ProposalRef) => {
      const key = `${targetChatId}:${ref.proposalId}@${ref.version}:${ref.contentHash}`
      const token = previewGuard.current.begin(key)
      setLoading(true)
      setLoadError(null)
      const res = await adapter.getPreview(targetChatId, ref)
      if (!mountedRef.current || activeChatRef.current !== targetChatId || !previewGuard.current.isCurrent(token)) {
        return
      }
      setLoading(false)
      if (!res.ok) {
        setPreview(null)
        setLoadError(formatC01Error(res.error.code, res.error.message))
        return
      }
      setPreview(res.data)
      setSelectedRef(res.data.version)
    },
    [adapter]
  )

  const refreshState = useCallback(
    async (preserveSelection = false) => {
      if (!chatId) {
        setReviewState(null)
        setPreview(null)
        setSelectedRef(null)
        return
      }
      if (!adapter.isProductionBridgeAvailable && adapter.source === 'unavailable') {
        setReviewState(null)
        setPreview(null)
        setSelectedRef(null)
        return
      }
      const token = stateGuard.current.begin(chatId)
      setLoading(true)
      setLoadError(null)
      const res = await adapter.getReviewState(chatId)
      if (!mountedRef.current || activeChatRef.current !== chatId || !stateGuard.current.isCurrent(token)) {
        return
      }
      if (!res.ok) {
        setLoading(false)
        setReviewState(null)
        setPreview(null)
        setLoadError(formatC01Error(res.error.code, res.error.message))
        return
      }
      setReviewState(res.data)
      const latest = res.data.latest?.ref ?? res.data.versions?.[res.data.versions.length - 1]?.ref ?? null
      const chosen =
        preserveSelection && selectedRef && res.data.versions?.some((v) => refsEqual(v.ref, selectedRef))
          ? selectedRef
          : latest
      if (chosen) {
        await loadPreviewForRef(chatId, chosen)
      } else {
        setLoading(false)
        setPreview(null)
        setSelectedRef(null)
      }
      void loadFreshReview(chatId)
    },
    [adapter, chatId, loadFreshReview, loadPreviewForRef, selectedRef]
  )

  // Recreate revision controller whenever adapter changes.
  useEffect(() => {
    const controller = new RevisionController(adapter, {
      onCorrectionChange: (next) => {
        if (mountedRef.current) setCorrection(next)
      },
      onReviewState: (targetChatId, state) => {
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        setReviewState(state)
      },
      onNewVersionReady: async (targetChatId, ref) => {
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        await loadPreviewForRef(targetChatId, ref)
        void loadFreshReview(targetChatId)
      },
      onStaleRefresh: async (targetChatId) => {
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        await refreshState(false)
      },
      subscribeChatEvents: (listener) => {
        if (typeof window !== 'undefined' && typeof window.galaxy?.onChatEvent === 'function') {
          return window.galaxy.onChatEvent(listener)
        }
        return () => {}
      },
      stopChat: async (targetChatId) => {
        if (typeof window !== 'undefined' && typeof window.galaxy?.chats?.stop === 'function') {
          await window.galaxy.chats.stop(targetChatId)
        }
      }
    })
    controller.setChat(chatId)
    controllerRef.current = controller
    return () => {
      controller.dispose()
      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }, [adapter, loadFreshReview, loadPreviewForRef, refreshState])

  // Reset state when switching chats or changing the active runtime/model
  useEffect(() => {
    stateGuard.current.invalidate()
    previewGuard.current.invalidate()
    compareGuard.current.invalidate()
    freshReviewGuard.current.invalidate()
    controllerRef.current?.setChat(chatId)
    setShowCompare(false)
    setCompareParts(null)
    setCompareError(null)
    setActionError(null)
    setFreshReview(null)
    setFreshReviewError(null)
    void refreshState(false)
  }, [chatId, path, adapter, chat?.modelKey])

  const handleSelectVersion = useCallback(
    (ref: ProposalRef) => {
      if (!chatId) return
      compareGuard.current.invalidate()
      setShowCompare(false)
      setCompareParts(null)
      setCompareError(null)
      setSelectedRef(ref)
      // Historical read-only browsing strictly uses getPreview and never calls proposals.review.
      void loadPreviewForRef(chatId, ref)
    },
    [chatId, loadPreviewForRef]
  )

  const handleToggleCompare = useCallback(async () => {
    if (!chatId || !reviewState || !selectedRef) return
    if (showCompare) {
      compareGuard.current.invalidate()
      setShowCompare(false)
      return
    }
    const activeSummary = reviewState.versions?.find((entry) => refsEqual(entry.ref, selectedRef))
    const pair = findAdjacentComparisonRefs(reviewState.versions, activeSummary)
    if (!pair) {
      setShowCompare(true)
      setCompareParts(null)
      setCompareError('当前版本没有可比较的上一版本引用。')
      return
    }
    const key = `${chatId}:${pair.from.proposalId}@${pair.from.version}:${pair.from.contentHash}->${pair.to.version}:${pair.to.contentHash}`
    const token = compareGuard.current.begin(key)
    setShowCompare(true)
    setCompareBusy(true)
    setCompareError(null)
    setCompareParts(null)
    const res = await adapter.compareRefs({ chatId, from: pair.from, to: pair.to })
    if (!mountedRef.current || activeChatRef.current !== chatId || !compareGuard.current.isCurrent(token)) {
      return
    }
    setCompareBusy(false)
    if (!res.ok) {
      // NEVER fall back to numeric proposals.compare.
      setCompareError(formatC01Error(res.error.code, res.error.message))
      return
    }
    setCompareParts(res.data)
  }, [adapter, chatId, reviewState, selectedRef, showCompare])

  const handleOpenCorrection = useCallback(() => {
    const latest = reviewState?.latest?.ref ?? selectedRef
    if (!latest) return
    controllerRef.current?.open(latest)
  }, [reviewState?.latest?.ref, selectedRef])

  const handleSubmitCorrection = useCallback(async () => {
    await controllerRef.current?.submit()
  }, [])

  const handleResubmitOnLatest = useCallback(async (latestRef: ProposalRef) => {
    await controllerRef.current?.resubmitOnLatest(latestRef)
  }, [])

  const handleStopGeneration = useCallback(() => {
    void controllerRef.current?.stop()
    void refreshState(false)
  }, [refreshState])

  const revisePermission = useCallback(async (permission: TaskPermission) => {
    if (!chatId || !preview || !freshReview || actionBusy || chatRunning || adapter.source !== 'ipc') return
    const latest = freshReview.document.versions.find((v) => v.version === freshReview.document.proposal.latestVersion)
    if (!latest || !refsEqual(latest, preview.version)) return
    setActionBusy(true)
    setActionError(null)
    try {
      await window.galaxy.proposals.revisePermission(chatId, latest, permission)
      await refreshState(false)
    } catch (err) {
      if (mountedRef.current) setActionError(String(err))
    } finally {
      if (mountedRef.current) setActionBusy(false)
    }
  }, [chatId, preview, freshReview, actionBusy, chatRunning, adapter.source, refreshState])

  const runDecision = useCallback(
    async (decision: ProposalDecisionInput['decision']) => {
      if (!chatId || !freshReview || !preview || actionBusy || adapter.source !== 'ipc') return
      const latestVersion = freshReview.document.versions.find(
        (entry) => entry.version === freshReview.document.proposal.latestVersion
      )
      if (!latestVersion || !refsEqual(latestVersion, preview.version)) {
        setActionError('当前展示版本与宿主最新方案不一致，请刷新后再操作。')
        return
      }
      if (decision === 'approve' && latestVersion.permissionUnconfirmed) return
      const record = freshReview.latestApproval
      const scope = decision === 'revoke' ? record?.approvalScope : freshReview.scope
      if (!scope) return
      setActionBusy(true)
      setActionError(null)
      try {
        await window.galaxy.proposals.decide(chatId, {
          proposal: {
            proposalId: latestVersion.proposalId,
            version: latestVersion.version,
            contentHash: latestVersion.contentHash
          },
          decision,
          scope,
          expectedApprovalId: record?.approvalId ?? null
        })
        await refreshState(false)
      } catch (err) {
        setActionError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
      } finally {
        if (mountedRef.current) setActionBusy(false)
      }
    },
    [actionBusy, adapter.source, chatId, freshReview, preview, refreshState]
  )

  const handleBuild = useCallback(async () => {
    if (!chatId || !preview || !freshReview || actionBusy || chatRunning || buildInFlight.current) return
    const latestRef = reviewState?.latest?.ref ?? null
    const isLatestDisplayed = !!latestRef && refsEqual(preview.version, latestRef)
    if (
      !canBuildDisplayedVersion({
        source: adapter.source,
        isLatest: isLatestDisplayed,
        preview,
        freshReview,
        freshReviewBusy,
        actionBusy
      })
    ) {
      setActionError('当前展示版本与宿主最新批准版本不一致或未通过校验，请刷新后再执行 Build。')
      return
    }
    const isCurrent = () =>
      mountedRef.current && activeBuildTarget.current.chatId === chatId && activeBuildTarget.current.path === path
    buildInFlight.current = true
    // Cached eligibility is no longer actionable once an admission attempt starts.
    freshReviewGuard.current.invalidate()
    setFreshReview(null)
    setActionBusy(true)
    setActionError(null)
    try {
      await buildPlan(chatId, path, freshReview)
      notify('已发起受控执行请求。')
    } catch (err) {
      if (isCurrent()) setActionError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
    } finally {
      try {
        // Main may have consumed the approval even if the request returned an error.
        // Never restore the pre-admission snapshot; fetch the authoritative state.
        if (isCurrent()) await refreshState(true)
      } catch (err) {
        if (isCurrent()) setActionError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
      } finally {
        buildInFlight.current = false
        if (mountedRef.current) setActionBusy(false)
      }
    }
  }, [actionBusy, adapter.source, chatId, chatRunning, freshReview, freshReviewBusy, notify, path, preview, refreshState, reviewState?.latest?.ref])

  return (
    <IntentPreviewView
      source={adapter.source}
      loading={loading}
      loadError={loadError}
      reviewState={reviewState}
      preview={preview}
      selectedRef={selectedRef}
      root={root}
      freshReview={freshReview}
      freshReviewBusy={freshReviewBusy}
      freshReviewError={freshReviewError}
      chatRunning={chatRunning}
      showCompare={showCompare}
      compareBusy={compareBusy}
      compareError={compareError}
      compareParts={compareParts}
      correction={correction}
      actionBusy={actionBusy}
      actionError={actionError}
      onRefresh={() => void refreshState(true)}
      onSelectVersion={handleSelectVersion}
      onToggleCompare={() => void handleToggleCompare()}
      onOpenCorrection={handleOpenCorrection}
      onCancelCorrection={() => controllerRef.current?.cancel()}
      onCorrectionCategoryChange={(category) => controllerRef.current?.setCategory(category)}
      onCorrectionTextChange={(text) => controllerRef.current?.setText(text)}
      onSubmitCorrection={() => void handleSubmitCorrection()}
      onResubmitOnLatest={(latestRef) => void handleResubmitOnLatest(latestRef)}
      onStopGeneration={handleStopGeneration}
      onRevisePermission={(permission) => void revisePermission(permission)}
      onApprove={() => void runDecision('approve')}
      onReject={() => void runDecision('reject')}
      onRevoke={() => void runDecision('revoke')}
      onBuild={() => void handleBuild()}
      onSwitchToDraft={onSwitchToDraft}
    />
  )
}
