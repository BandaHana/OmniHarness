import { Clock, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ProgressView } from '../../execution/viewModels'
import { formatDuration } from '../../lib/utils'

export function ProgressPanel({ progress }: { progress: ProgressView }): ReactNode {
  return (
    <section className="rounded-xl border border-line bg-elev p-3.5" aria-label="Execution progress">
      <div className="flex flex-wrap items-center gap-2">
        <Clock size={14} className="shrink-0 text-muted" />
        <span className="text-[12.5px] font-medium text-fg">Progress &amp; Timing</span>
        <span className="ml-auto text-[11.5px] text-subtle">{progress.currentStage}</span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 @md:grid-cols-3">
        <div className="rounded-lg border border-line bg-bg px-3 py-2">
          <div className="text-[11px] text-subtle">Elapsed Runtime</div>
          <div className="mt-0.5 text-[13px] font-medium tabular-nums text-fg">
            {progress.elapsedMs !== null ? formatDuration(progress.elapsedMs) : 'Not started'}
          </div>
        </div>

        <div className="rounded-lg border border-line bg-bg px-3 py-2">
          <div className="text-[11px] text-subtle">Historical Median</div>
          <div className="mt-0.5 text-[13px] font-medium tabular-nums text-fg">
            {progress.historicalMedianMs !== null
              ? formatDuration(progress.historicalMedianMs)
              : 'Insufficient data'}
          </div>
          <div className="text-[10.5px] text-subtle">
            {progress.historicalSampleCount} {progress.historicalSampleCount === 1 ? 'sample' : 'samples'}
          </div>
        </div>

        <div className="rounded-lg border border-line bg-bg px-3 py-2">
          <div className="text-[11px] text-subtle">Estimated Remaining (ETA)</div>
          <div className="mt-0.5 text-[13px] font-medium tabular-nums text-fg">
            {progress.etaMs !== null ? formatDuration(progress.etaMs) : 'Unavailable'}
          </div>
          {progress.etaUnavailableReason && (
            <div className="mt-0.5 text-[10.5px] leading-snug text-subtle">
              {progress.etaUnavailableReason}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3">
        {progress.measuredProgress !== null ? (
          <div>
            <div className="flex items-center justify-between text-[11.5px] text-muted">
              <span>Measured progress (backend-reported)</span>
              <span className="tabular-nums text-fg">{progress.measuredProgress}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-hover">
              <div
                className="h-full rounded-full bg-link transition-all"
                style={{ width: `${progress.measuredProgress}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-dashed border-line-strong bg-bg px-3 py-2 text-[11.5px] text-muted">
            <Info size={13} className="mt-0.5 shrink-0 text-subtle" />
            <span>{progress.progressUnavailableReason}</span>
          </div>
        )}
      </div>

      {progress.reportedSteps.length > 0 && (
        <div className="mt-3 border-t border-line pt-2.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-subtle">
            <span>Agent-Reported Plan Steps</span>
            <span className="rounded border border-line bg-hover px-1 py-0.5 text-[10px]">Unverified</span>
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
