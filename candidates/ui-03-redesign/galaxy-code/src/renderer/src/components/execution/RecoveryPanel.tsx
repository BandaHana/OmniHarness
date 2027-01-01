import { useEffect, useRef, useState } from 'react'
import { Wrench } from 'lucide-react'
import type { ExecutionTaskDetailView, IntentPreview } from '@shared/b7C01'
import { useT } from '../../lib/i18n'
import { Button } from '../ui'

/** Read-only recovery navigation. No action restarts a task or grants approval. */
export function RecoveryPanel({ task, onInspect, onOpenChat }: {
  task: ExecutionTaskDetailView
  onInspect: () => void
  onOpenChat: () => void
}) {
  const t = useT()
  const [preview, setPreview] = useState<IntentPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])
  const recovery = task.recovery ?? { termination: 'unknown' as const, actions: [] }
  if (!['interrupted', 'recovery_required'].includes(task.status)) return null
  const review = async () => {
    const token = ++request.current
    setBusy(true); setError(null); setPreview(null)
    try {
      const ref = { proposalId: task.proposalId, version: task.proposalVersion, contentHash: task.proposalContentHash }
      const result = await window.galaxy.proposals.getPreview(task.chatId, ref)
      if (token !== request.current) return
      if (!result.ok) throw new Error(result.error.message)
      const version = result.data.version
      if (version.proposalId !== ref.proposalId || version.version !== ref.version || version.contentHash !== ref.contentHash) {
        throw new Error('The returned proposal does not match this task.')
      }
      setPreview(result.data)
    } catch (err) {
      if (token === request.current) setError(err instanceof Error ? err.message : String(err))
    } finally { if (token === request.current) setBusy(false) }
  }
  return (
    <section aria-label={t('Recovery review', '恢复核查')} className="mb-3 space-y-2.5 rounded-r-lg border-l-2 border-warn bg-warn/8 px-3.5 py-3 text-[12px]">
      <div className="flex items-center gap-2 font-medium text-fg">
        <Wrench size={14} className="shrink-0 text-warn" />
        <span>{t('Recovery review', '恢复核查（不会自动续跑）')}</span>
      </div>
      <p className="leading-relaxed text-fg">
        {recovery.termination === 'confirmed'
          ? t('The persisted lifecycle shows execution never started.', '持久化状态显示任务尚未进入实际执行。')
          : t(
              `Runtime termination is ${recovery.termination}. Inspect external processes and workspace before considering another Build.`,
              `上一运行终止状态为 ${recovery.termination}。请先检查外部进程与工作区变更，再决定是否重新 Build。`
            )}
      </p>
      <div className="flex flex-wrap gap-2">
        {recovery.actions.includes('inspect-workspace') && <Button size="sm" variant="secondary" onClick={onInspect}>{t('Inspect workspace', '检查工作区')}</Button>}
        {recovery.actions.includes('review-proposal') && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void review()}>{t('Review bound proposal', '查看绑定方案')}</Button>}
        {recovery.actions.includes('revise-proposal') && <Button size="sm" variant="secondary" onClick={onOpenChat}>{t('Open original chat for manual correction', '打开原会话手动修订')}</Button>}
      </div>
      {!recovery.actions.includes('inspect-workspace') && <p className="text-muted">{t('Bound workspace unavailable or unverified.', '绑定的工作区不可用或未验证。')}</p>}
      {!recovery.actions.includes('review-proposal') && <p className="text-muted">{t('Bound proposal unavailable or unverified.', '绑定的方案不可用或未验证。')}</p>}
      <p className="text-[11.5px] text-muted">
        {t(
          'In the original chat, open Plan and select the current proposal for correction. The latest version may differ from this task. A complete new proposal and independent approval are required. This task cannot resume.',
          '请在原会话打开 Plan 并选择当前方案进行修订。最新版本可能与本任务不同。需生成完整新方案并独立批准，此任务不可自动续跑。'
        )}
      </p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {preview && (
        <div className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
          <p className="break-all font-mono text-[10.5px] text-subtle">Read-only frozen proposal v{preview.version.version} · {preview.version.contentHash}</p>
          <pre className="selectable max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[11.5px] text-fg">{preview.version.content}</pre>
        </div>
      )}
    </section>
  )
}
