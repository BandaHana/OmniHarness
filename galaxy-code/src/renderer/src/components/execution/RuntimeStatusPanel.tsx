import { AlertTriangle, CheckCircle2, HelpCircle, Lock, ShieldAlert, Square } from 'lucide-react'
import { isUnverifiedExperimentalRuntime } from '@shared/omniharness'
import type { ReactNode } from 'react'
import type { RuntimeStatusView } from '../../execution/viewModels'
import { useLocale, useT } from '../../lib/i18n'
import { getClaudeUnverifiedCopy } from '../../lib/runtimeValidation'
import { cn } from '../../lib/utils'
import { Spinner } from '../ui'
import { formatUtcShort, toneBadgeClass, toneDotClass, toneTextClass } from './statusStyles'

function isAbnormalRuntimeStatus(status: string): boolean {
  return status === 'failed' || status === 'restricted' || status === 'unverified'
}

function RuntimeIcon({ runtime }: { runtime: RuntimeStatusView }): ReactNode {
  if (runtime.status === 'starting' || runtime.status === 'running' || runtime.status === 'stopping') {
    return <Spinner size={12} className={toneTextClass(runtime.statusTone)} />
  }
  if (isUnverifiedExperimentalRuntime(runtime.runtimeId)) return <AlertTriangle size={12.5} className="shrink-0 text-warn" />
  if (runtime.isRestricted) return <Lock size={12.5} className="shrink-0 text-warn" />
  if (runtime.isFailed) return <ShieldAlert size={12.5} className="shrink-0 text-danger" />
  if (runtime.isAvailable) return <CheckCircle2 size={12.5} className="shrink-0 text-ok" />
  if (runtime.status === 'stopped') return <Square size={11} className="shrink-0 text-subtle" />
  return <HelpCircle size={12.5} className="shrink-0 text-subtle" />
}

function runtimeStatusZh(status: string, fallback: string): string {
  switch (status) {
    case 'available': return '可用'
    case 'starting': return '启动中'
    case 'running': return '运行中'
    case 'stopping': return '停止中'
    case 'stopped': return '已停止'
    case 'failed': return '失败'
    case 'restricted': return '受限（Restricted）'
    case 'unverified': return '能力未验证'
    default: return fallback
  }
}

function RuntimeLabel({ runtime, completed }: { runtime: RuntimeStatusView; completed?: boolean }): ReactNode {
  const t = useT()
  const locale = useLocale()
  const label = isUnverifiedExperimentalRuntime(runtime.runtimeId)
    ? getClaudeUnverifiedCopy(locale).tagFull
    : runtime.isUnverified ? t('Unverified capabilities', '能力未验证')
      : t(runtime.statusLabel, runtimeStatusZh(runtime.status, runtime.statusLabel))
  return completed ? t('Completed task · ', '有已完成任务 · ') + label : label
}

function runtimeBadgeClass(runtime: RuntimeStatusView): string {
  if (isUnverifiedExperimentalRuntime(runtime.runtimeId)) return 'border-warn/35 bg-warn/12 text-warn'
  return toneBadgeClass(runtime.statusTone)
}

export function RuntimeStatusStrip({ runtimes, completedRuntimes }: { completedRuntimes?: ReadonlySet<string>; runtimes: readonly RuntimeStatusView[] }): ReactNode {
  const t = useT()
  if (runtimes.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px]" aria-label={t('Runtime status summary', 'Runtime 状态摘要')}>
      {runtimes.map((runtime, index) => {
        const abnormal = isAbnormalRuntimeStatus(runtime.status)
        return (
          <span
            key={`${runtime.runtimeId}-${runtime.status}-${index}`}
            className="inline-flex items-center gap-1.5 text-fg"
            title={runtime.policySummary}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', toneDotClass(runtime.statusTone))} />
            <span className="font-medium">{runtime.displayName}</span>
            {abnormal ? (
              <span className={cn('rounded border px-1 py-0 text-[10.5px] font-medium', runtimeBadgeClass(runtime))}>
                <RuntimeLabel runtime={runtime} completed={completedRuntimes?.has(runtime.runtimeId)} />
              </span>
            ) : (
              <span className="text-subtle"><RuntimeLabel runtime={runtime} completed={completedRuntimes?.has(runtime.runtimeId)} /></span>
            )}
            {runtime.isFixture && <span className="text-subtle">(fixture)</span>}
          </span>
        )
      })}
    </div>
  )
}

export function RuntimeStatusPanel({
  runtimes,
  completedRuntimes,
  showAllFixtureStates = false,
  onToggleAllFixtureStates,
  canToggleFixtureStates = false
}: {
  runtimes: readonly RuntimeStatusView[]
  completedRuntimes?: ReadonlySet<string>
  showAllFixtureStates?: boolean
  onToggleAllFixtureStates?: () => void
  canToggleFixtureStates?: boolean
}): ReactNode {
  const t = useT()
  const locale = useLocale()
  const claudeCopy = getClaudeUnverifiedCopy(locale)
  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[13.5px] font-semibold text-fg">{t('Runtime Status', '运行环境状态')}</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            {t('Capabilities are rendered strictly from backend snapshots and are never inferred from a runtime name.', '能力仅依据后端快照客观展示，绝不按 Runtime 名称臆测。')}
          </p>
        </div>
        {canToggleFixtureStates && onToggleAllFixtureStates && (
          <button
            type="button"
            onClick={onToggleAllFixtureStates}
            className="rounded-md border border-line bg-elev px-2.5 py-1 text-[11.5px] text-muted hover:bg-hover hover:text-fg"
          >
            {showAllFixtureStates ? 'Show primary runtimes' : 'Inspect all 8 status fixtures'}
          </button>
        )}
      </div>

      {runtimes.length === 0 ? (
        <div className="rounded-xl border border-line bg-elev px-4 py-8 text-center text-[12.5px] text-muted">
          {t('No runtime status records available.', '暂无 Runtime 状态记录。')}
        </div>
      ) : (
        <div className="space-y-3">
          {runtimes.map((runtime, index) => (
            <section
              key={`${runtime.runtimeId}-${runtime.status}-${runtime.displayName}-${index}`}
              className="rounded-xl border border-line bg-elev p-3.5"
              data-runtime-id={runtime.runtimeId}
              data-runtime-status={runtime.status}
            >
              <div className="flex flex-wrap items-start gap-2.5">
                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-hover">
                  <RuntimeIcon runtime={runtime} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-fg">{runtime.displayName}</span>
                    {isAbnormalRuntimeStatus(runtime.status) ? (
                      <span className={cn('rounded border px-1.5 py-0.5 text-[11px] font-medium', runtimeBadgeClass(runtime))}>
                        <RuntimeLabel runtime={runtime} completed={completedRuntimes?.has(runtime.runtimeId)} />
                      </span>
                    ) : (
                      <span className={cn('text-[11.5px]', toneTextClass(runtime.statusTone))}>
                        <RuntimeLabel runtime={runtime} completed={completedRuntimes?.has(runtime.runtimeId)} />
                      </span>
                    )}
                    {runtime.isFixture && (
                      <span className="rounded border border-line bg-hover px-1.5 py-0.5 text-[10.5px] text-subtle">
                        Fixture
                      </span>
                    )}
                    <span className="ml-auto text-[11.5px] tabular-nums text-subtle">
                      {runtime.activeTaskCount} {t(runtime.activeTaskCount === 1 ? 'active task' : 'active tasks', '个活跃任务')}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-muted">{runtime.isFixture ? runtime.policySummary : t(runtime.policySummary, runtime.isRestricted ? '宿主操作受限于 ACP 策略。' : '尚无完整的能力验证结果。')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-subtle">
                    <span>ID: <span className="font-mono text-muted">{runtime.runtimeId}</span></span>
                    <span>{t('Snapshot:', '快照：')} <span className="font-mono text-muted">{runtime.snapshotId ?? t('none', '无')}</span></span>
                    <span>{t('Checked:', '检查时间：')} {formatUtcShort(runtime.lastCheckedAt)}</span>
                  </div>
                </div>
              </div>

              {isUnverifiedExperimentalRuntime(runtime.runtimeId) && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-warn/35 bg-warn/10 px-2.5 py-2 text-[11.5px] text-fg">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warn" />
                  <span>{claudeCopy.runtimeStatusNotice}</span>
                </div>
              )}

              {runtime.isRestricted && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-warn/25 bg-warn/6 px-2.5 py-2 text-[11.5px] text-muted">
                  <Lock size={13} className="mt-0.5 shrink-0 text-warn" />
                  <span>
                    {t(
                      'Restricted is an intentional policy boundary, not a runtime failure. Direct host writes are disabled and external runtime tools operate under runtime control.',
                      'Restricted 是预期策略边界，并非运行故障。宿主直接写入已禁用，外部工具由 Runtime 自行控制（非 OS 沙箱）。'
                    )}
                  </span>
                </div>
              )}

              {runtime.isFailed && runtime.errorDetail && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/8 px-2.5 py-2 text-[11.5px] text-fg">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0 text-danger" />
                  <span className="selectable whitespace-pre-wrap break-words">{runtime.errorDetail}</span>
                </div>
              )}

              {runtime.capabilityNotice ? (
                <div className="mt-3 rounded-lg bg-bg px-3 py-2 text-[12px] text-muted">
                  {t(runtime.capabilityNotice, '暂无能力快照。任务完成仅代表该次执行结果，不能据此确认全部能力。')}
                </div>
              ) : (
                <details className="mt-3 border-t border-line pt-2.5 text-[11.5px]">
                  <summary className="cursor-pointer select-none font-medium text-subtle hover:text-fg">
                    {t('Capability snapshot routes', '查看能力路由详情')}
                  </summary>
                  <div className="mt-2.5 grid gap-2 @lg:grid-cols-2">
                    {runtime.capabilityGroups.map((group) => (
                      <div key={group.key} className="rounded-lg border border-line bg-bg p-2.5">
                        <div className="text-[11.5px] font-medium text-fg">{group.label}</div>
                        <div className="mt-1.5 space-y-1.5">
                          {group.routes.map((route) => (
                            <div key={route.route} className="text-[11.5px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-fg">{route.route}</span>
                                <span className="text-[10.5px] text-muted">
                                  {route.classification}
                                </span>
                                <span className="text-[10.5px] text-subtle">
                                  · {route.verification}
                                </span>
                                <span className="ml-auto text-[10.5px] text-subtle">
                                  {route.availability}
                                </span>
                              </div>
                              {route.limitations.length > 0 && (
                                <div className="mt-0.5 text-[11px] leading-snug text-subtle">
                                  {route.limitations.join(' ')}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
