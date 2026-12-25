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
import type { ProposalDecisionInput, ProposalRef, ProposalReview } from '@shared/proposals'
import type { ChatEvent } from '@shared/types'
import { buildPlan } from '../lib/plan'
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
  validateCorrectionText,
  type C01ProposalAdapter
} from '../lib/proposalAdapter'
import { cn } from '../lib/utils'
import { useStore } from '../store'
import { Markdown } from './Markdown'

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

const INITIAL_CORRECTION: CorrectionDraftState = {
  open: false,
  category: 'misunderstanding',
  text: '',
  expectedRef: null,
  phase: 'idle',
  message: null,
  error: null
}

function toneClasses(tone: 'neutral' | 'warn' | 'ok' | 'error'): string {
  switch (tone) {
    case 'ok':
      return 'border-green-500/30 bg-green-500/10 text-green-600 dark:text-green-400'
    case 'warn':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
    case 'error':
      return 'border-red-500/30 bg-red-500/10 text-error'
    default:
      return 'border-line bg-inset text-muted'
  }
}

function formatExpectedFiles(summary: IntentPreview['summary']): ReactNode {
  const files = summary.expectedFiles
  if (files === null) return <span className="text-subtle">未知</span>
  if (files.length === 0) return <span className="text-muted">方案明确未涉及文件修改</span>
  return (
    <ul className="space-y-1 text-[12.5px]">
      {files.map((item, idx) => {
        if (item.kind === 'path') {
          return (
            <li key={`path-${idx}`} className="flex items-center gap-1.5">
              <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-[11.5px] text-fg">{item.relativePath}</code>
              <span className="text-[11px] text-subtle">文件</span>
            </li>
          )
        }
        if (item.kind === 'module') {
          return (
            <li key={`mod-${idx}`} className="flex items-center gap-1.5">
              <span className="font-medium text-fg">{item.label}</span>
              <span className="text-[11px] text-subtle">模块</span>
            </li>
          )
        }
        return (
          <li key={`unk-${idx}`} className="text-muted">
            未知：{item.reason}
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
  readonly onStopGeneration: () => void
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
    onStopGeneration,
    onApprove,
    onReject,
    onRevoke,
    onBuild,
    onSwitchToDraft
  } = props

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
    return formatProposalStatus(baseStatus, isLatest)
  }, [activeVersionSummary?.status, isLatest, preview, reviewState?.latest?.status])

  const blockerDisplay = useMemo(() => {
    if (!isLatest) return null
    return formatBuildBlocker(reviewState?.latest?.buildBlocker ?? null)
  }, [isLatest, reviewState?.latest?.buildBlocker])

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

  const canBuildCurrent =
    source === 'ipc' &&
    isLatest &&
    !freshReviewBusy &&
    !actionBusy &&
    !!freshReview?.canBuild &&
    !!freshReview.latestApproval &&
    refsEqual(freshReview.latestApproval, preview?.version)

  const isCorrectionLocked =
    correction.phase === 'submitting' || correction.phase === 'accepted-waiting'

  const hasUnavailableError = source === 'unavailable'

  if (hasUnavailableError) {
    return (
      <div className="flex h-full flex-col overflow-y-auto p-4 text-[13px] text-fg">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 space-y-1.5">
              <div className="font-medium text-fg">正式方案预览接口暂未接线</div>
              <p className="text-[12.5px] leading-[1.55] text-muted">
                当前版本的宿主尚未注册 C01 方案预览、修订与精确比较接口（<code className="font-mono text-[11.5px]">proposals.getPreview</code> 等）。为保证真实性，本界面不会使用模拟数据或伪造批准状态。
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {onSwitchToDraft && (
                  <button
                    type="button"
                    onClick={onSwitchToDraft}
                    className="rounded-md border border-line bg-elev px-2.5 py-1 text-[12px] font-medium text-fg hover:bg-hover"
                  >
                    查看草稿文件
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefresh}
                  className="rounded-md px-2 py-1 text-[12px] text-subtle hover:bg-hover hover:text-fg"
                >
                  重新检测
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
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-elev/50 px-3 py-2">
        {source === 'fixture' && (
          <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            Fixture 演示数据 · 无真实授权
          </span>
        )}
        {versions.length > 0 && (
          <div className="flex min-w-0 items-center gap-1.5">
            <History size={13} className="shrink-0 text-subtle" />
            <select
              aria-label="选择方案版本"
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
                  ? `v${entry.ref.version} · 当前版本`
                  : entry.status === 'approved'
                    ? `v${entry.ref.version} · 历史版本（曾审批）`
                    : `v${entry.ref.version} · 历史版本`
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
          <span className={cn('rounded-full border px-2 py-0.5 text-[11.5px] font-medium', toneClasses(statusDisplay.tone))}>
            {statusDisplay.label}
          </span>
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
              {showCompare ? '查看完整正文' : `比较 v${adjacentRefs.from.version} → v${adjacentRefs.to.version}`}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            title="刷新方案状态"
            aria-label="刷新方案状态"
            className="flex h-7 w-7 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg disabled:opacity-40"
          >
            <RefreshCw size={13} className={cn(loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {loadError && (
          <div role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[12.5px] text-error">
            {loadError}
          </div>
        )}

        {loading && !preview && (
          <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-subtle">
            <Clock size={14} className="animate-pulse" />
            正在读取冻结方案…
          </div>
        )}

        {!loading && !preview && !loadError && (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-subtle">
            <FileText size={20} />
            <div className="text-[13px] text-muted">当前对话还没有冻结的方案版本</div>
            <div className="text-[12px]">在 Plan 模式下描述你的目标后，方案会显示在这里供审阅与纠错。</div>
          </div>
        )}

        {preview && (
          <div className="space-y-4">
            {/* Status explanation banner */}
            {(statusDisplay || blockerDisplay) && (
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
              <div className="rounded-lg border border-line bg-elev px-3 py-2.5 text-[12.5px]">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-muted">
                  <span>上一版理解偏差说明</span>
                  {preview.summary.correctionCategory && (
                    <span className="rounded bg-inset px-1.5 py-0.5 text-fg">
                      {getCorrectionCategoryLabel(preview.summary.correctionCategory)}
                    </span>
                  )}
                </div>
                <p className="leading-[1.55] text-fg">{preview.summary.previousMisunderstanding}</p>
              </div>
            )}

            {/* Exact adjacent version comparison */}
            {showCompare && (
              <section aria-label="相邻版本差异" className="rounded-lg border border-line bg-elev p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-fg">
                    {adjacentRefs ? `精确差异对比：v${adjacentRefs.from.version} → v${adjacentRefs.to.version}` : '相邻版本差异'}
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-subtle">
                    <span className="text-green-600 dark:text-green-400">＋ 新增</span>
                    <span className="text-red-600 line-through dark:text-red-400">－ 删除</span>
                  </div>
                </div>
                {compareBusy && (
                  <div className="py-4 text-center text-[12px] text-subtle">正在对比精确版本…</div>
                )}
                {!compareBusy && compareError && (
                  <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-[12px] text-error">
                    {compareError}
                  </div>
                )}
                {!compareBusy && !compareError && compareParts && (
                  <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-bg p-2.5 font-mono text-[12px] leading-[1.6]">
                    {compareParts.length === 0 ? (
                      <span className="text-subtle">两个版本正文无差异。</span>
                    ) : (
                      compareParts.map((part, idx) => (
                        <span
                          key={idx}
                          className={
                            part.type === 'added'
                              ? 'bg-green-500/15 text-green-700 dark:text-green-300'
                              : part.type === 'removed'
                                ? 'bg-red-500/15 text-red-700 line-through dark:text-red-300'
                                : 'text-fg'
                          }
                        >
                          {part.text}
                        </span>
                      ))
                    )}
                  </pre>
                )}
              </section>
            )}

            {/* Cohesive 6-item structured summary (no 6 repetitive heavy cards) */}
            {!showCompare && (
              <>
                <section aria-label="方案要点" className="rounded-lg border border-line bg-elev px-3.5 py-1.5">
                  <dl>
                    <SummaryFieldRow label="任务目标">
                      {preview.summary.goal ?? <span className="text-subtle">未知</span>}
                    </SummaryFieldRow>
                    <SummaryFieldRow label="预期结果">
                      {preview.summary.expectedOutcome ?? <span className="text-subtle">未知</span>}
                    </SummaryFieldRow>
                    <SummaryFieldRow label="主要步骤">
                      {preview.summary.steps === null ? (
                        <span className="text-subtle">未知</span>
                      ) : preview.summary.steps.length === 0 ? (
                        <span className="text-muted">暂无步骤</span>
                      ) : (
                        <ol className="list-decimal space-y-0.5 pl-4">
                          {preview.summary.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      )}
                    </SummaryFieldRow>
                    <SummaryFieldRow label="预计文件/模块">
                      {formatExpectedFiles(preview.summary)}
                    </SummaryFieldRow>
                    <SummaryFieldRow label="技术假设">
                      {preview.summary.assumptions === null ? (
                        <span className="text-subtle">未知</span>
                      ) : preview.summary.assumptions.length === 0 ? (
                        <span className="text-muted">无额外假设</span>
                      ) : (
                        <ul className="list-disc space-y-0.5 pl-4">
                          {preview.summary.assumptions.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </SummaryFieldRow>
                    <SummaryFieldRow label="不确定性">
                      {preview.summary.uncertainties === null ? (
                        <span className="text-subtle">未知</span>
                      ) : preview.summary.uncertainties.length === 0 ? (
                        <span className="text-muted">暂无明确不确定项</span>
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
                <section aria-label="冻结方案全文" className="rounded-lg border border-line bg-bg px-3.5 py-3">
                  <div className="mb-2 flex items-center justify-between border-b border-line/60 pb-1.5 text-[11.5px] text-subtle">
                    <span>冻结方案全文（v{preview.version.version} · 只读）</span>
                    {!isLatest && <span>历史版本仅供回看</span>}
                  </div>
                  <Markdown
                    text={preview.previewMarkdown ?? preview.version.content}
                    root={root}
                    html={false}
                    allowRemoteImages={false}
                  />
                </section>

                {/* Subtle collapsible technical info for users who want IDs/hashes */}
                <details className="rounded-md border border-line/60 bg-elev/30 px-3 py-1.5 text-[11.5px] text-subtle">
                  <summary className="cursor-pointer select-none hover:text-fg">技术详情（版本引用与校验哈希）</summary>
                  <div className="mt-1.5 space-y-1 break-all font-mono text-[11px]">
                    <div>版本：v{preview.version.version}（父版本：{preview.version.parentVersion ?? '无'}）</div>
                    <div>方案 ID：{preview.version.proposalId}</div>
                    <div>SHA-256：{preview.version.contentHash}</div>
                    <div>来源：{preview.version.createdByRuntime}</div>
                    <div>创建时间：{preview.version.createdAt}</div>
                  </div>
                </details>
              </>
            )}

            {/* Four-category Correction workflow */}
            {correction.open && (
              <section aria-label="指出理解偏差" className="rounded-lg border border-line-strong bg-elev p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-fg">指出理解偏差 / 请求修订</span>
                  {!isCorrectionLocked && (
                    <button
                      type="button"
                      onClick={onCancelCorrection}
                      aria-label="关闭纠错"
                      className="rounded p-1 text-subtle hover:bg-hover hover:text-fg"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {correction.phase === 'stale' && (
                  <div role="alert" className="mb-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[12px] text-amber-700 dark:text-amber-300">
                    <div>
                      你基于 <strong>v{correction.expectedRef?.version ?? '?'}</strong> 编写的纠错已保留，方案版本已更新。系统不会自动重发或改绑，请先查看最新版本，再决定是否重新提交。
                    </div>
                  </div>
                )}

                {correction.phase === 'accepted-waiting' && (
                  <div role="status" className="mb-2.5 flex items-center justify-between gap-2 rounded-md border border-line bg-inset p-2.5 text-[12px] text-fg">
                    <span className="flex items-center gap-1.5">
                      <Clock size={13} className="shrink-0 animate-pulse text-subtle" />
                      {correction.message ?? '已接收修订请求，正在等待新版方案生成（尚未完成或批准）。'}
                    </span>
                    <button
                      type="button"
                      onClick={onStopGeneration}
                      className="flex shrink-0 items-center gap-1 rounded border border-line bg-elev px-2 py-1 text-[11.5px] hover:bg-hover"
                    >
                      <Square size={11} />
                      停止生成
                    </button>
                  </div>
                )}

                {correction.phase === 'completed' && correction.message && (
                  <div role="status" className="mb-2.5 flex items-center gap-1.5 rounded-md border border-green-500/30 bg-green-500/10 p-2 text-[12px] text-green-700 dark:text-green-300">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span>{correction.message}</span>
                  </div>
                )}

                {correction.error && (
                  <div role="alert" className="mb-2.5 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-[12px] text-error">
                    {correction.error}
                  </div>
                )}

                <fieldset disabled={isCorrectionLocked} className="space-y-2.5 disabled:opacity-60">
                  <legend className="sr-only">纠错类型</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CORRECTION_CATEGORIES.map((item) => {
                      const active = correction.category === item.value
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => onCorrectionCategoryChange(item.value)}
                          className={cn(
                            'rounded-md border px-2.5 py-1.5 text-left transition-colors',
                            active ? 'border-fg/50 bg-active text-fg' : 'border-line bg-bg text-muted hover:bg-hover hover:text-fg'
                          )}
                        >
                          <div className="text-[12px] font-medium">{item.label}</div>
                          <div className="truncate text-[11px] text-subtle">{item.hint}</div>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <textarea
                      value={correction.text}
                      onChange={(event) => onCorrectionTextChange(event.target.value)}
                      rows={3}
                      maxLength={4000}
                      placeholder="请具体说明 Agent 哪里理解偏差、缺少什么要求，或你希望的最终结果…"
                      className="w-full resize-y rounded-md border border-line bg-bg px-2.5 py-2 text-[12.5px] leading-[1.5] text-fg placeholder:text-subtle focus:border-line-strong focus:outline-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-[11px] text-subtle">
                      <span>
                        目标引用：{correction.expectedRef ? `v${correction.expectedRef.version}` : '未指定'}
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
                      取消
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isCorrectionLocked || correction.text.trim().length === 0 || reviewState?.correctionMode === 'unavailable'}
                    onClick={onSubmitCorrection}
                    className="rounded-md bg-fg px-3 py-1 text-[12px] font-medium text-bg hover:opacity-90 disabled:opacity-40"
                  >
                    {correction.phase === 'submitting'
                      ? '正在提交…'
                      : correction.phase === 'accepted-waiting'
                        ? '等待生成中…'
                        : correction.phase === 'stale'
                          ? '重新提交纠错'
                          : '提交纠错并生成新版'}
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Footer: Correction entry + Independent Approve & Build actions */}
      {preview && (
        <div className="shrink-0 space-y-2 border-t border-line bg-elev/60 px-3.5 py-2.5">
          {(actionError || freshReviewError) && (
            <div role="alert" className="text-[12px] text-error">
              {actionError || freshReviewError}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {isLatest && !correction.open && (
              <button
                type="button"
                disabled={reviewState?.correctionMode === 'unavailable'}
                onClick={onOpenCorrection}
                className="flex items-center gap-1.5 rounded-md border border-line bg-bg px-2.5 py-1.5 text-[12px] font-medium text-fg hover:bg-hover disabled:opacity-40"
              >
                <Edit3 size={12.5} />
                指出理解偏差
              </button>
            )}
            {isLatest && reviewState?.correctionMode === 'switch-to-native' && (
              <span className="text-[11.5px] text-subtle">切换回 Galaxy Native 后可发起修订</span>
            )}
            {!isLatest && latestRef && (
              <button
                type="button"
                onClick={() => onSelectVersion(latestRef)}
                className="rounded-md border border-line bg-bg px-2.5 py-1.5 text-[12px] text-fg hover:bg-hover"
              >
                返回最新版本 v{latestRef.version}
              </button>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {canRevokeCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onRevoke}
                  className="rounded-md border border-line px-2.5 py-1.5 text-[12px] text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
                >
                  撤销审批
                </button>
              )}
              {canRejectCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onReject}
                  className="rounded-md border border-line px-2.5 py-1.5 text-[12px] text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
                >
                  拒绝 v{preview.version.version}
                </button>
              )}
              {canApproveCurrent && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onApprove}
                  className="rounded-md border border-fg/40 bg-bg px-3 py-1.5 text-[12px] font-medium text-fg hover:bg-hover disabled:opacity-40"
                >
                  批准当前版本 v{preview.version.version}
                </button>
              )}
              {isLatest && (
                <button
                  type="button"
                  disabled={!canBuildCurrent}
                  onClick={onBuild}
                  title={canBuildCurrent ? '使用已批准版本启动受控执行' : '需先独立批准当前版本并通过宿主资格校验'}
                  className="plan-build rounded-md px-3 py-1.5 text-[12px] font-medium disabled:opacity-40"
                >
                  {actionBusy ? '处理中…' : `Build v${preview.version.version}`}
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

  const [correction, setCorrection] = useState<CorrectionDraftState>(INITIAL_CORRECTION)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const activeChatRef = useRef(chatId)
  activeChatRef.current = chatId

  const stateGuard = useRef(new RequestGenerationGuard())
  const previewGuard = useRef(new RequestGenerationGuard())
  const compareGuard = useRef(new RequestGenerationGuard())
  const revisionSubmitRef = useRef(false)
  const revisionSubRef = useRef<(() => void) | null>(null)
  const revisionBaselineRef = useRef<ProposalRef | null>(null)
  const revisionChatIdRef = useRef<string | null>(null)
  const revisionSawEarlyEventRef = useRef(false)

  const cleanupRevisionSubscription = useCallback(() => {
    if (revisionSubRef.current) {
      revisionSubRef.current()
      revisionSubRef.current = null
    }
    revisionSawEarlyEventRef.current = false
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stateGuard.current.invalidate()
      previewGuard.current.invalidate()
      compareGuard.current.invalidate()
      cleanupRevisionSubscription()
    }
  }, [cleanupRevisionSubscription])

  const loadFreshReview = useCallback(
    async (targetChatId: string) => {
      if (adapter.source !== 'ipc') {
        setFreshReview(null)
        setFreshReviewError(null)
        return
      }
      setFreshReviewBusy(true)
      setFreshReviewError(null)
      try {
        const result = await window.galaxy.proposals.review(targetChatId, path)
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        setFreshReview(result)
      } catch (err) {
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        setFreshReview(null)
        setFreshReviewError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
      } finally {
        if (mountedRef.current && activeChatRef.current === targetChatId) {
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

  // Reset state when switching chats
  useEffect(() => {
    stateGuard.current.invalidate()
    previewGuard.current.invalidate()
    compareGuard.current.invalidate()
    cleanupRevisionSubscription()
    revisionSubmitRef.current = false
    setShowCompare(false)
    setCompareParts(null)
    setCompareError(null)
    setActionError(null)
    setCorrection(INITIAL_CORRECTION)
    void refreshState(false)
  }, [chatId, path, adapter])

  const handleSelectVersion = useCallback(
    (ref: ProposalRef) => {
      if (!chatId) return
      compareGuard.current.invalidate()
      setShowCompare(false)
      setCompareParts(null)
      setCompareError(null)
      setSelectedRef(ref)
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

  const pollAfterRevisionEvent = useCallback(
    async (targetChatId: string) => {
      const stateRes = await adapter.getReviewState(targetChatId)
      if (!mountedRef.current || activeChatRef.current !== targetChatId) return
      if (!stateRes.ok) return
      setReviewState(stateRes.data)
      const latest = stateRes.data.latest?.ref ?? null
      const baseline = revisionBaselineRef.current
      if (latest && !refsEqual(latest, baseline)) {
        cleanupRevisionSubscription()
        await loadPreviewForRef(targetChatId, latest)
        void loadFreshReview(targetChatId)
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        setCorrection((prev) => ({
          ...prev,
          phase: 'completed',
          message: `已生成新版方案 v${latest.version}，请核对内容并独立批准。`,
          error: null
        }))
      }
    },
    [adapter, cleanupRevisionSubscription, loadFreshReview, loadPreviewForRef]
  )

  const handleOpenCorrection = useCallback(() => {
    const latest = reviewState?.latest?.ref ?? selectedRef
    if (!latest) return
    setCorrection({
      open: true,
      category: 'misunderstanding',
      text: '',
      expectedRef: latest,
      phase: 'idle',
      message: null,
      error: null
    })
  }, [reviewState?.latest?.ref, selectedRef])

  const handleSubmitCorrection = useCallback(async () => {
    if (!chatId || !correction.expectedRef) return
    if (revisionSubmitRef.current || correction.phase === 'submitting' || correction.phase === 'accepted-waiting') {
      return
    }
    const validation = validateCorrectionText(correction.text)
    if (!validation.valid) {
      setCorrection((prev) => ({ ...prev, error: validation.error }))
      return
    }

    const targetChatId = chatId
    const expectedRef = correction.expectedRef
    revisionSubmitRef.current = true
    revisionBaselineRef.current = expectedRef
    revisionChatIdRef.current = targetChatId
    revisionSawEarlyEventRef.current = false
    cleanupRevisionSubscription()

    // Subscribe to galaxy:chat-event BEFORE calling revise so early updates are never lost.
    if (typeof window !== 'undefined' && typeof window.galaxy?.onChatEvent === 'function') {
      revisionSubRef.current = window.galaxy.onChatEvent((event: ChatEvent) => {
        if (!mountedRef.current || activeChatRef.current !== targetChatId) return
        const eventChatId =
          event.type === 'chat'
            ? event.chat.id
            : event.type === 'chat-removed'
              ? event.chatId
              : event.chatId
        if (eventChatId !== targetChatId) return
        if (event.type === 'chat-removed') {
          cleanupRevisionSubscription()
          setCorrection((prev) => ({ ...prev, phase: 'failed', error: '当前对话已移除，修订已中止。' }))
          return
        }
        if (event.type === 'chat' && (event.chat.status === 'idle' || event.chat.status === 'error')) {
          revisionSawEarlyEventRef.current = true
          void pollAfterRevisionEvent(targetChatId)
          return
        }
        if (event.type === 'item' || event.type === 'items-reset') {
          revisionSawEarlyEventRef.current = true
          void pollAfterRevisionEvent(targetChatId)
        }
      })
    }

    setCorrection((prev) => ({
      ...prev,
      phase: 'submitting',
      message: null,
      error: null
    }))

    const res = await adapter.revise({
      chatId: targetChatId,
      expected: expectedRef,
      category: correction.category,
      text: validation.trimmed
    })

    revisionSubmitRef.current = false
    if (!mountedRef.current || activeChatRef.current !== targetChatId) {
      cleanupRevisionSubscription()
      return
    }

    if (!res.ok) {
      cleanupRevisionSubscription()
      if (res.error.code === 'STALE_PROPOSAL') {
        // Preserve user's text, category, and original expectedRef. Refresh state, never auto-rebind or auto-resend.
        setCorrection((prev) => ({
          ...prev,
          phase: 'stale',
          error: formatC01Error('STALE_PROPOSAL', res.error.message),
          message: null
        }))
        void refreshState(false)
        return
      }
      setCorrection((prev) => ({
        ...prev,
        phase: 'failed',
        error: formatC01Error(res.error.code, res.error.message),
        message: null
      }))
      return
    }

    // Accepted receipt does NOT mean v2 is generated or approved.
    setCorrection((prev) => ({
      ...prev,
      phase: 'accepted-waiting',
      message: '已接收修订请求，正在等待同一对话生成新版方案（尚未完成或批准）。',
      error: null
    }))

    // Handle any event that arrived before the receipt resolved.
    if (revisionSawEarlyEventRef.current) {
      void pollAfterRevisionEvent(targetChatId)
    }
  }, [adapter, chatId, cleanupRevisionSubscription, correction.category, correction.expectedRef, correction.phase, correction.text, pollAfterRevisionEvent, refreshState])

  const handleStopGeneration = useCallback(() => {
    if (!chatId) return
    void window.galaxy.chats.stop(chatId).catch(() => {})
    cleanupRevisionSubscription()
    setCorrection((prev) => ({
      ...prev,
      phase: 'stopped',
      message: '已请求停止生成，请刷新检查当前方案状态。'
    }))
    void refreshState(false)
  }, [chatId, cleanupRevisionSubscription, refreshState])

  const runDecision = useCallback(
    async (decision: ProposalDecisionInput['decision']) => {
      if (!chatId || !freshReview || !preview || actionBusy || adapter.source !== 'ipc') return
      const latestVersion = freshReview.document.versions.find(
        (entry) => entry.version === freshReview.document.proposal.latestVersion
      )
      if (!latestVersion || !refsEqual(latestVersion, preview.version)) return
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
    if (!chatId || !freshReview || actionBusy || adapter.source !== 'ipc') return
    setActionBusy(true)
    setActionError(null)
    try {
      await buildPlan(chatId, path, freshReview)
      notify('已发起受控执行请求。')
    } catch (err) {
      setActionError(formatC01Error('UNKNOWN', err instanceof Error ? err.message : String(err)))
    } finally {
      if (mountedRef.current) setActionBusy(false)
    }
  }, [actionBusy, adapter.source, chatId, freshReview, notify, path])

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
      onCancelCorrection={() => {
        cleanupRevisionSubscription()
        setCorrection(INITIAL_CORRECTION)
      }}
      onCorrectionCategoryChange={(category) => setCorrection((prev) => ({ ...prev, category }))}
      onCorrectionTextChange={(text) => setCorrection((prev) => ({ ...prev, text, error: null }))}
      onSubmitCorrection={() => void handleSubmitCorrection()}
      onStopGeneration={handleStopGeneration}
      onApprove={() => void runDecision('approve')}
      onReject={() => void runDecision('reject')}
      onRevoke={() => void runDecision('revoke')}
      onBuild={() => void handleBuild()}
      onSwitchToDraft={onSwitchToDraft}
    />
  )
}
