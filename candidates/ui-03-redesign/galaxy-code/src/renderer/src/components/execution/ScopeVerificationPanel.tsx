import { useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import type { ScopeClass, ScopeVerification } from '@shared/scopeVerification'
import { useT, useZhFirstT } from '../../lib/i18n'
import { cn } from '../../lib/utils'

function scopeLabel(cls: ScopeClass, tz: (zh: string, en: string) => string): string {
  switch (cls) {
    case 'expected': return tz('在方案预计范围内', 'Expected in plan')
    case 'unexpected': return tz('方案未明确提到', 'Not listed in plan')
    case 'uncertain': return tz('暂时无法判断', 'Uncertain')
    default: return tz('未观察到变化', 'Unchanged')
  }
}

function badgeClass(cls: ScopeClass): string {
  switch (cls) {
    case 'expected': return 'bg-ok/12 text-ok'
    case 'unexpected': return 'bg-warn/12 text-warn'
    case 'uncertain': return 'bg-hover text-muted'
    default: return 'bg-inset text-subtle'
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
    <section className="space-y-2.5 py-4" aria-label={tz('范围核对', 'Scope verification')}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <strong className="text-[12.5px] font-medium text-fg">{t('Scope verification', '范围核对')}</strong>
          <div className="text-[11px] text-subtle">
            {t('Post-hoc read-only · not preventive', '事后只读核对 · 非事前写入拦截')}
          </div>
        </div>
        <button
          type="button"
          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-muted hover:bg-hover hover:text-fg"
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RotateCw size={11} />
          {t('Refresh', '刷新')}
        </button>
      </div>
      {error && <p role="alert" className="rounded-md bg-danger/10 p-2 text-[12px] text-danger">{error}</p>}
      {!data && !error && <p className="text-[12px] text-subtle">{tz('正在读取证据…', 'Reading evidence…')}</p>}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'expected', 'unexpected', 'uncertain', 'unchanged'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  'cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] tabular-nums transition-colors',
                  filter === key
                    ? 'bg-active font-medium text-accent'
                    : 'text-muted hover:bg-hover hover:text-fg'
                )}
              >
                {key === 'all' ? tz('全部', 'All') : scopeLabel(key, tz)} ({counts[key]})
              </button>
            ))}
          </div>
          <div className="divide-y divide-line border-t border-b border-line">
            {data.rows.filter((row) => filter === 'all' || row.classification === filter).map((row, index) => (
              <div key={row.path ?? index} className="space-y-1 py-2.5 text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('rounded-md px-1.5 py-0.5 text-[10.5px] font-medium', badgeClass(row.classification))}>
                    {scopeLabel(row.classification, tz)}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-fg" title={row.path ?? undefined}>
                    {row.path ?? tz('未知路径', 'Unknown path')}
                  </span>
                </div>
                <div className="text-[11.5px] text-muted">{row.reason}</div>
                {row.evidence && (
                  <details className="text-[11px] text-subtle">
                    <summary className="cursor-pointer select-none hover:text-fg">{t('Checkpoint evidence', '查看检查点证据')}</summary>
                    <div className="mt-1 break-all font-mono text-[10.5px] text-muted">
                      {row.evidence.observedAt} · Event {row.evidence.eventId} · {row.evidence.beforeSnapshotId} → {row.evidence.afterSnapshotId}
                    </div>
                  </details>
                )}
              </div>
            ))}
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
