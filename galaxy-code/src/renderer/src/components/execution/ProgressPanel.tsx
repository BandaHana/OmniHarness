import { Clock, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TaskEstimate } from '@shared/executionExperience'
import type { ProgressView } from '../../execution/viewModels'
import { useT } from '../../lib/i18n'
import { formatDuration } from '../../lib/utils'

export function ProgressPanel({ progress, estimate, completed = false, fixture = false }: { progress: ProgressView; estimate?: TaskEstimate | null; completed?: boolean; fixture?: boolean }): ReactNode {
  const t = useT()
  const samples = fixture ? progress.historicalSampleCount : estimate?.sampleCount ?? 0
  return (
    <section className="rounded-xl border border-line bg-elev p-3.5" aria-label={t('Execution progress', '执行进度与耗时')}>
      <div className="flex flex-wrap items-center gap-2">
        <Clock size={14} className="shrink-0 text-muted" />
        <span className="text-[12.5px] font-medium text-fg">{t('Progress & Timing', '进度与耗时')}</span>
        <span className="ml-auto text-[11.5px] text-subtle">{completed ? t('Completed', '已完成') : progress.currentStage}</span>
      </div>

      <div className="mt-2.5 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg @md:grid-cols-3 @md:divide-x @md:divide-y-0">
        <div className="min-w-0 px-3 py-2">
          <div className="text-[11px] text-subtle">{t('Elapsed Runtime', '已运行时间')}</div>
          <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-fg">
            {progress.elapsedMs !== null ? formatDuration(progress.elapsedMs) : t('Not started', '未开始')}
          </div>
          <div className="min-h-[16px]" aria-hidden="true" />
        </div>

        <div className="min-w-0 px-3 py-2">
          <div className="text-[11px] text-subtle">{t('Historical Median', '历史中位数')}</div>
          <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-fg">
            {fixture && progress.historicalMedianMs !== null
              ? formatDuration(progress.historicalMedianMs)
              : !fixture && estimate?.sampleCount ? t('Historical samples', '有历史样本') : t('Insufficient data', '样本不足')}
          </div>
          <div className="min-h-[16px] text-[10.5px] tabular-nums text-subtle">
            {samples} {t(samples === 1 ? 'sample' : 'samples', '条样本')}
          </div>
        </div>

        <div className="min-w-0 px-3 py-2">
          <div className="text-[11px] text-subtle">{t('Estimated Remaining (ETA)', '预计剩余 (ETA)')}</div>
          <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-fg">
            {completed ? t('Completed', '已完成') : fixture ? (progress.etaMs !== null ? formatDuration(progress.etaMs) : t('Unavailable', '不可用')) :
              estimate?.remaining && Date.parse(estimate.expiresAt) > Date.now()
                ? `${formatDuration(estimate.remaining.minMs)} – ${formatDuration(estimate.remaining.maxMs)}` : t('Unavailable (unknown)', '未知（暂不可用）')}
          </div>
          {!completed && !fixture && (
            <div className="mt-0.5 min-h-[16px] truncate text-[10.5px] text-subtle" title={estimate ? `${estimate.reason} · ${estimate.sampleCount} samples` : undefined}>
              {estimate ? `${estimate.reason}` : t('Main estimate unavailable.', '暂无主进程估计。')}
            </div>
          )}
          {fixture && <div className="min-h-[16px] text-[10.5px] text-subtle">Fixture estimate</div>}
          {fixture && progress.etaUnavailableReason && (
            <div className="mt-0.5 text-[10.5px] leading-snug text-subtle">
              {progress.etaUnavailableReason}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5">
        {progress.measuredProgress !== null ? (
          <div>
            <div className="flex items-center justify-between text-[11.5px] text-muted">
              <span>{t('Measured progress (backend-reported)', '实测进度（后端上报）')}</span>
              <span className="tabular-nums text-fg">{progress.measuredProgress}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-hover">
              <div
                className="h-full origin-left rounded-full bg-accent transition-transform duration-150"
                style={{ width: `${progress.measuredProgress}%` }}
              />
            </div>
          </div>
        ) : completed ? null : (
          <div className="flex items-start gap-2 rounded-lg bg-bg px-3 py-1.5 text-[11.5px] text-muted">
            <Info size={13} className="mt-0.5 shrink-0 text-subtle" />
            <span>{t(progress.progressUnavailableReason ?? '', '尚未收到实测进度。')}</span>
          </div>
        )}
      </div>

      {progress.reportedSteps.length > 0 && (
        <div className="mt-3 border-t border-line pt-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-subtle">
            <span>{t('Agent-Reported Plan Steps', 'Agent 自报计划步骤')}</span>
            <span className="font-normal">({t('Unverified', '未验证')})</span>
          </div>
          <ul className="mt-1.5 space-y-1 text-[12px] text-muted">
            {progress.reportedSteps.map((step, index) => (
              <li key={`${step.label}-${index}`} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-subtle" />
                <span className="min-w-0 flex-1 truncate">{step.label}</span>
                <span className="shrink-0 text-[11px] text-subtle">{step.status}</span>
              </li>
            ))}
          </ul>
          {progress.reportedStepsDisclaimer && (
            <p className="mt-1.5 text-[11px] text-subtle">{progress.reportedStepsDisclaimer}</p>
          )}
        </div>
      )}
    </section>
  )
}
