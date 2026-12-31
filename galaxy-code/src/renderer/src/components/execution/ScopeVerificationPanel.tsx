import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, RotateCw } from 'lucide-react'
import type { ScopeClass, ScopeVerification } from '@shared/scopeVerification'
import { useT, useZhFirstT } from '../../lib/i18n'
import { cn } from '../../lib/utils'
import { Skeleton } from '../ui'

function scopeLabel(cls: ScopeClass, tz: (zh: string, en: string) => string): string {
  switch (cls) {
    case 'expected': return tz('在方案预计范围内', 'Expected in plan')
    case 'unexpected': return tz('方案未明确提到', 'Not listed in plan')
    case 'uncertain': return tz('暂时无法判断', 'Uncertain')
    default: return tz('未观察到变化', 'Unchanged')
  }
}

function isAbnormalScope(cls: ScopeClass): boolean {
  return cls === 'unexpected' || cls === 'uncertain'
}

function badgeClass(cls: ScopeClass): string {
  switch (cls) {
    case 'unexpected': return 'border-warn/30 bg-warn/10 text-warn'
    case 'uncertain': return 'border-line-strong bg-inset text-muted'
    default: return ''
  }
}

/** Read-only comparison of the approved version and recorded host checkpoints. */
export function ScopeVerificationPanel({ chatId, taskId }: { chatId: string; taskId: string }) {
  const t = useT()
  const tz = useZhFirstT()
  const [data, setData] = useState<ScopeVerification | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [filter, setFilter] = useState<ScopeClass | 'all'>('all')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  useEffect(() => {
    let current = true
    setData(null)
    setError(null)
    window.galaxy.scopeVerification.inspect(chatId, taskId).then(
      (value) => { if (current) setData(value) },
      () => { if (current) setError(t('Unable to read scope evidence.', '无法读取任务范围证据。')) }
    )
    return () => { current = false }
  }, [chatId, taskId, refresh])
  const counts = {
    all: data?.rows.length ?? 0,
    expected: data?.rows.filter((r) => r.classification === 'expected').length ?? 0,
    unexpected: data?.rows.filter((r) => r.classification === 'unexpected').length ?? 0,
    uncertain: data?.rows.filter((r) => r.classification === 'uncertain').length ?? 0,
    unchanged: data?.rows.filter((r) => r.classification === 'unchanged').length ?? 0
  }
  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-elev p-3.5" aria-label={tz('范围核对', 'Scope verification')}>
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-[12.5px] font-medium text-fg">{t('Scope verification', '范围核对')}</strong>
        <span className="text-[11px] text-subtle">
          {t('Post-hoc read-only · not preventive', '事后只读核对 · 非事前写入拦截')}
        </span>
        <button
          type="button"
          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-bg px-2 py-0.5 text-[11.5px] text-muted hover:bg-hover hover:text-fg"
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RotateCw size={11} />
          {t('Refresh', '刷新')}
        </button>
      </div>
      {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-2 text-[12px] text-danger">{error}</p>}
      {!data && !error && (
        <div className="space-y-2" aria-busy="true">
          <div className="flex flex-wrap items-center gap-1.5">
            <Skeleton className="h-5 w-14 rounded-full" />
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-1.5 px-3 py-2.5">
                <Skeleton className={cn('h-3.5', index === 1 ? 'w-3/5' : 'w-2/3')} />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-subtle">{tz('正在读取证据…', 'Reading evidence…')}</p>
        </div>
      )}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'expected', 'unexpected', 'uncertain', 'unchanged'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] tabular-nums transition-colors',
                  filter === key
                    ? 'border-accent/45 bg-active font-medium text-accent'
                    : 'border-line bg-bg text-muted hover:bg-hover hover:text-fg'
                )}
              >
                {key === 'all' ? tz('全部', 'All') : scopeLabel(key, tz)} ({counts[key]})
              </button>
            ))}
          </div>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg">
            {data.rows.filter((row) => filter === 'all' || row.classification === filter).map((row, index) => {
              const rowKey = row.path ?? `unknown-${index}`
              const isOpen = Boolean(expanded[rowKey])
              const abnormal = isAbnormalScope(row.classification)
              const content = (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {abnormal ? (
                      <span className={cn('rounded border px-1.5 py-0 text-[10.5px] font-medium', badgeClass(row.classification))}>
                        {scopeLabel(row.classification, tz)}
                      </span>
                    ) : (
                      <span className={cn('text-[11px]', row.classification === 'expected' ? 'text-ok' : 'text-subtle')}>
                        {scopeLabel(row.classification, tz)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate font-mono text-fg" title={row.path ?? undefined}>
                      {row.path ?? tz('未知路径', 'Unknown path')}
                    </span>
                    {row.evidence && (
                      <span className="shrink-0 text-subtle">
                        {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-muted">{row.reason}</div>
                </>
              )
              return (
                <div key={rowKey} className="text-[12px]">
                  {row.evidence ? (
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))}
                      className="block w-full cursor-pointer space-y-1 px-3 py-2 text-left transition-colors hover:bg-hover"
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="space-y-1 px-3 py-2">{content}</div>
                  )}
                  {row.evidence && isOpen && (
                    <div className="px-3 pb-2.5 text-[11px] text-subtle">
                      <div className="selectable break-all rounded-md border border-line bg-inset px-2 py-1.5 font-mono text-[10.5px] text-muted">
                        {row.evidence.observedAt} · Event {row.evidence.eventId} · {row.evidence.beforeSnapshotId} → {row.evidence.afterSnapshotId}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <details className="text-[11.5px] text-subtle">
            <summary className="cursor-pointer select-none hover:text-fg">
              {tz(
                `证据限制与校验引用（${data.coverage === 'checkpoint' ? '检查点覆盖' : data.coverage === 'partial' ? '部分覆盖' : '覆盖未知'}）`,
                `Evidence limitations & references (${data.coverage === 'checkpoint' ? 'checkpoint coverage' : data.coverage === 'partial' ? 'partial coverage' : 'coverage unknown'})`
              )}
            </summary>
            <div className="mt-1.5 space-y-1 rounded-md border border-line bg-bg p-2 text-[11px] text-muted">
              <div className="break-all font-mono text-[10.5px]">
                {data.proposal ? `Proposal v${data.proposal.version} · ${data.proposal.contentHash} · Approval ${data.approvalId}` : tz('未验证批准记录', 'Unverified approval record')}
              </div>
              {data.notes.map((note) => <p key={note}>{note}</p>)}
            </div>
          </details>
        </>
      )}
    </section>
  )
}
