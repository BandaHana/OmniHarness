import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Maximize2, Minus } from 'lucide-react'
import type { Item } from '@shared/types'
import type { ProposalReview, ProposalDecisionInput, TaskPermission } from '@shared/proposals'
import { PLAN_ARTIFACT, artifactName } from '@shared/artifacts'
import { buildPlan, planInfo } from '../lib/plan'
import { useT } from '../lib/i18n'
import { useStore } from '../store'
import { useRequestLifetime } from '../lib/requestLifetime'
import { cn } from '../lib/utils'
import { Popover } from './ui'
import { ChatMenuRow } from './ChatMenu'
import { TaskPermissionInfo, TaskPermissionRevision } from './TaskPermissionControl'

/** Build as an orange split button: the main part builds, the arrow offers the other actions on the plan. */
interface BuildButtonProps { path: string; root: string | null; size?: 'sm' | 'md'; openable?: boolean; square?: boolean }
export function BuildButton(props: BuildButtonProps): ReactNode {
  const chatId = useStore((s) => s.activeChatId)
  return <BuildButtonContent key={String(chatId) + ':' + props.path} {...props} />
}
function BuildButtonContent({ path, size = 'md', openable = true, square = false }: BuildButtonProps): ReactNode {
  const t = useT()
  const lifetime = useRequestLifetime(path)
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<ProposalReview | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [showDiff, setShowDiff] = useState(false)
  const [diff, setDiff] = useState<{ type: 'added' | 'removed' | 'unchanged'; text: string }[]>([])
  const notify = useStore((s) => s.notify)
  const chatId = useStore((s) => s.activeChatId)
  const chat = useStore((s) => s.activeChatId ? s.chats[s.activeChatId] : undefined)
  const running = chat?.status === 'running' || chat?.status === 'awaiting'
  const load = async (): Promise<void> => {
    if (!chatId) throw new Error('Select the chat that owns this plan.')
    const current = lifetime.capture()
    const result = await window.galaxy.proposals.review(chatId, path)
    if (!current()) return
    if (!result) throw new Error('Save a complete plan before reviewing it.')
    setReview(result)
    setSelected(result.document.proposal.latestVersion)
    setShowDiff(false)
    setError('')
  }
  useEffect(() => {
    let current = true
    setReview(null)
    if (!chatId) return
    void window.galaxy.proposals.review(chatId, path).then((result) => {
      if (current) {
        setReview(result)
        setSelected(result?.document.proposal.latestVersion ?? null)
        setError(result ? '' : 'Save a complete plan before reviewing it.')
      }
    }).catch((err: unknown) => { if (current) setError(String(err)) })
    return () => { current = false }
  }, [chatId, path, chat?.status, chat?.modelKey, chat?.worktree?.path, open])
  const version = review?.document.versions.find((entry) => entry.version === selected)
  const latest = selected === review?.document.proposal.latestVersion
  const record = version && review?.document.approvals.findLast((entry) => entry.proposalVersion === version.version)
  const status = version && !latest ? 'superseded' : record?.status ?? 'awaiting-approval'
  useEffect(() => {
    setDiff([])
    if (!showDiff || !chatId || !version?.parentVersion) return
    let current = true
    void window.galaxy.proposals.compare(chatId, version.parentVersion, version.version).then((parts) => {
      if (current) setDiff(parts)
    }).catch((err: unknown) => { if (current) setError(String(err)) })
    return () => { current = false }
  }, [chatId, showDiff, version?.version, version?.parentVersion])
  const action = (run: () => Promise<void>): void => {
    if (busy) return
    const current = lifetime.capture()
    setBusy(true)
    setError('')
    void run().catch((err: unknown) => { if (current()) setError(String(err)) }).finally(() => { if (current()) setBusy(false) })
  }
  const decide = (decision: ProposalDecisionInput['decision']): void => {
    if (!chatId || !version || !review || !latest || (decision === 'approve' && version.permissionUnconfirmed)) return
    const scope = decision === 'revoke' ? record?.approvalScope : review.scope
    if (!scope) return
    action(async () => {
      const current = lifetime.capture()
      await window.galaxy.proposals.decide(chatId, {
        proposal: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash },
        decision, scope, expectedApprovalId: record?.approvalId ?? null
      })
      if (current()) await load()
    })
  }
  const revisePermission = (permission: TaskPermission): void => {
    if (!chatId || !version || !latest || running) return
    action(async () => {
      const current = lifetime.capture()
      await window.galaxy.proposals.revisePermission(chatId, version, permission)
      if (current()) await load()
    })
  }
  const height = size === 'sm' ? 'h-[26px] text-[12.5px]' : 'h-7 text-[13px]'
  return (
    <>
      <div className={cn('plan-build flex shrink-0 items-stretch overflow-hidden', square ? 'rounded-md' : 'rounded-full', height, busy && 'opacity-70')}>
        <button type="button" disabled={busy} onClick={() => setOpen(!open)} title={t('Review and build an approved proposal version', '审阅并基于已批准的方案版本执行')} className={cn('flex items-center font-medium transition-colors hover:bg-black/10', size === 'sm' ? 'px-2.5' : 'px-3')}>
          {review ? (review.canBuild ? t(`Review v${review.document.proposal.latestVersion} · Approved`, `审阅 v${review.document.proposal.latestVersion} · 已批准`) : t(`Review v${review.document.proposal.latestVersion}`, `审阅 v${review.document.proposal.latestVersion}`)) : t('Review & Build', '审阅并执行')}
        </button>
        <span className="w-px bg-black/15" />
        <button ref={anchor} type="button" aria-label={t('More build options', '更多执行选项')} onClick={() => setOpen(!open)} className={cn('flex items-center px-1.5 transition-colors hover:bg-black/10', open && 'bg-black/10')}>
          <ChevronDown size={12} />
        </button>
      </div>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} placement="bottom-end" className="max-h-[80vh] w-[min(480px,90vw)] overflow-auto p-3">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="font-medium text-fg">{t('Proposal versions', '方案版本')}</span>
          <button type="button" disabled={busy} className="ml-auto text-subtle hover:text-fg" onClick={() => action(load)}>{t('Refresh', '刷新')}</button>
        </div>
        {error && <div role="alert" className="my-2 whitespace-pre-wrap text-[12px] text-danger">{error}</div>}
        {review && version && <>
          <div className="mt-2 flex items-center gap-2">
            <select aria-label={t('Proposal version', '选择方案版本')} value={selected ?? ''} onChange={(event) => { setSelected(Number(event.target.value)); setShowDiff(false) }} className="min-w-0 flex-1 rounded-md border border-line bg-elev px-2 py-1 text-[13px] text-fg">
              {review.document.versions.map((entry) => <option key={entry.version} value={entry.version}>v{entry.version}{entry.version === review.document.proposal.latestVersion ? t(' · Current', ' · 当前') : t(' · Superseded', ' · 历史')}{review.document.approvals.some((approval) => approval.proposalVersion === entry.version && approval.status === 'approved') ? t(' · Reviewed', ' · 曾审阅') : ''}</option>)}
            </select>
            <span className="text-[12px] text-muted">{t(status.replace('-', ' '), { 'awaiting-approval': '待批准', approved: '已批准', rejected: '已拒绝', revoked: '已撤销', superseded: '已被替代' }[status])}</span>
          </div>
          <div className="mt-1 break-all font-mono text-[10px] text-subtle" title={version.contentHash}>SHA-256 {version.contentHash}</div>
          {record?.status === 'approved' && <div className="mt-1 text-[12px] text-muted">{t(`Approved v${record.version}`, `已批准 v${record.version}`)} · {record.approvalScope.runtimeId} · {record.approvalScope.workspace}</div>}
          {latest && record?.status === 'revoked' && record.reason === 'runtime_changed' && (
            <div role="status" className="mt-2 rounded-md border border-warn/35 bg-warn/10 px-2.5 py-2 text-[12px] text-warn">
              <div>{t('The previous approval was revoked because the runtime changed. Please approve again.', '原批准已因运行环境变化而撤销，请重新批准。')}</div>
              {openable && (
                <button type="button" className="mt-1 underline hover:opacity-80" onClick={() => { setOpen(false); useStore.getState().openFile(path) }}>
                  {t('View original proposal', '查看原方案')}
                </button>
              )}
            </div>
          )}
          {latest && !review.scope && (
            <div role="alert" className="mt-2 rounded-md border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-[12px] text-danger">
              {t('The current runtime or workspace is unavailable for this proposal. Switch to a compatible runtime before approving.', '当前运行环境或工作区不支持该方案的审批与执行，请切换至兼容的运行环境后再批准。')}
            </div>
          )}
          {latest && !review.draftMatches && <div className="mt-2 text-[12px] text-danger">{review.draftError ?? t('Saved draft changed or is missing. Refresh to review the current content.', '草稿已变更或丢失，请刷新核对当前内容。')}</div>}
          {latest && record?.status === 'approved' && !review.canBuild && review.draftMatches && <div className="mt-2 text-[12px] text-muted">{t('This approval was used or the runtime or workspace changed. Review and approve again.', '该审批已使用，或运行环境、工作区已变化。请重新审阅并批准。')}</div>}
          {version.parentVersion && <button className="mt-2 text-[12px] text-subtle hover:text-fg" type="button" onClick={() => setShowDiff(!showDiff)}>{showDiff ? t('Show full proposal', '查看完整方案') : t(`Compare v${version.parentVersion} → v${version.version}`, `比较 v${version.parentVersion} → v${version.version}`)}</button>}
          <pre className="mt-2 max-h-[38vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-elev p-2 text-[12px] leading-relaxed text-fg">{showDiff ? diff.map((part, i) => <span key={i} className={part.type === 'added' ? 'omni-diff-add' : part.type === 'removed' ? 'omni-diff-del line-through' : undefined}>{part.text}</span>) : version.content}</pre>
          <div className="mt-2 space-y-2 rounded-md border border-line p-2">
            <TaskPermissionInfo permission={version.permission} unconfirmed={version.permissionUnconfirmed} />
            {latest && <TaskPermissionRevision key={version.contentHash + ':' + version.version}
              permission={version.permission} unconfirmed={version.permissionUnconfirmed}
              disabled={busy || running} onRevise={revisePermission} />}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            {latest && record?.status === 'approved' && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('revoke')}>{t('Revoke approval', '撤销审批')}</button>}
            {latest && !running && !version.permissionUnconfirmed && review.scope && review.draftMatches && status !== 'rejected' && !review.canBuild && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('approve')}>{record?.status === 'revoked' ? t(`Approve v${version.version} again`, `重新批准 v${version.version}`) : t(`Approve v${version.version}`, `批准 v${version.version}`)}</button>}
            {latest && !running && review.scope && review.draftMatches && status !== 'rejected' && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('reject')}>{t(`Reject v${version.version}`, `拒绝 v${version.version}`)}</button>}
            {latest && <button type="button" disabled={busy || !review.canBuild || !!version.permissionUnconfirmed || !chatId} className="plan-build ml-auto rounded-md px-3 py-1 font-medium disabled:opacity-40" onClick={() => action(async () => { const current = lifetime.capture(); await buildPlan(chatId!, path, review); if (current()) setOpen(false) })}>{running ? t('Queue', '排队') : t('Build', '执行')} v{version.version}</button>}
          </div>
          {latest && status === 'rejected' && <div className="mt-1 text-[12px] text-muted">{t('Revise in Plan mode to create a new version.', '请在方案对齐模式下修订以生成新版本。')}</div>}
          <ChatMenuRow label={t(`Copy v${version.version}`, `复制 v${version.version}`)} onClick={() => { void navigator.clipboard.writeText(version.content).then(() => notify(t('Copied the proposal.', '已复制方案内容。'))) }} />
        </>}
        {openable && <ChatMenuRow label={t('Open Plan Draft', '打开方案草稿')} onClick={() => { setOpen(false); useStore.getState().openFile(path) }} />}
      </Popover>
    </>
  )
}

export function planWritePath(item: Item): string | null {
  if (item.kind !== 'tool' || item.status !== 'done') return null
  if (item.tool === 'edit' || item.tool === 'create') {
    return item.meta?.diffs?.find((diff) => artifactName(diff.path)?.toLowerCase() === PLAN_ARTIFACT)?.path ?? null
  }
  if (item.tool === 'present') {
    return item.meta?.files?.find((file) => artifactName(file.path)?.toLowerCase() === PLAN_ARTIFACT)?.path ?? null
  }
  return null
}

/** Above the message box once a plan is written and not yet built: its name, its overview, and Build. */
export function ReviewPlanCard({ items, root }: { items: Item[]; root: string | null }): ReactNode {
  const t = useT()
  const managed = useStore((s) => !!(s.activeChatId && s.chats[s.activeChatId]?.proposalId))
  // The latest plan write, unless a later message already built it.
  const latest = useMemo(() => {
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index]
      if (item.kind === 'user' && item.plan && !managed) return null
      const path = planWritePath(item)
      if (path) return { item, path }
    }
    return null
  }, [items, managed])
  const [info, setInfo] = useState<{ name: string; overview: string } | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    setInfo(null)
    if (!latest) return
    let current = true
    void window.galaxy.files.read(latest.path).then((view) => {
      if (current && view.kind === 'text' && view.content?.trim()) setInfo(planInfo(view.content))
    })
    return () => { current = false }
  }, [latest?.path, latest?.item.id])
  useEffect(() => setCollapsed(false), [latest?.item.id])
  if (!latest || (!info && !managed)) return null
  const summary = info ?? { name: t('Saved Proposal', '已保存方案'), overview: '' }
  if (collapsed) {
    return (
      <div className="plan-review pop-in mb-2 flex items-center gap-3 rounded-2xl border border-accent/40 bg-elev py-2 pl-5 pr-2.5 text-[15px]">
        <button type="button" onClick={() => useStore.getState().openFile(latest.path)} className="min-w-0 flex-1 truncate text-left">
          <span className="font-medium text-accent">{t('Pre-work Alignment · Review Plan', '工作前对齐 · 待审阅方案')}</span>
          <span className="ml-2 text-fg">{summary.name === 'Plan' ? t('Plan', '实施方案') : summary.name}</span>
        </button>
        <BuildButton path={latest.path} root={root} size="sm" />
        <button type="button" aria-label={t('Expand plan', '展开方案')} title={t('Expand', '展开')} onClick={() => setCollapsed(false)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg">
          <Maximize2 size={13} />
        </button>
      </div>
    )
  }
  return (
    <div className="plan-review pop-in mb-2 rounded-xl border border-accent/40 bg-elev px-4 pb-3 pt-3 text-[13.5px] text-fg">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
        <span className="shrink-0 text-[11.5px] font-semibold text-accent">{t('Pre-work Alignment · Review Plan', '工作前对齐 · 待审阅方案')}</span>
        <span className="text-subtle">·</span>
        <span className="min-w-0 flex-1 truncate font-medium text-fg">{summary.name === 'Plan' ? t('Plan', '实施方案') : summary.name}</span>
        <button type="button" aria-label={t('Minimize plan', '收起方案')} title={t('Minimize', '收起')} onClick={() => setCollapsed(true)} className="ml-auto flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg">
          <Minus size={14} />
        </button>
      </div>
      <div className="mt-1.5 text-[12px] text-muted">
        {t('Review the goal, scope, and assumptions, then approve before Build.', '核对目标、修改范围与假设，审阅批准后再执行。')}
      </div>
      {summary.overview && (
        <button type="button" onClick={() => useStore.getState().openFile(latest.path)} title={t('Open the plan', '打开方案')} className="mt-1.5 block w-full cursor-pointer text-left">
          <span className="line-clamp-2 block text-[12.5px] leading-[1.55] text-muted">{summary.overview}</span>
        </button>
      )}
      <div className="mt-2.5 flex items-center justify-end gap-2">
        <button type="button" onClick={() => useStore.getState().openFile(latest.path)} className="cursor-pointer rounded-lg border border-line-strong bg-bg px-3 py-1 text-[12px] font-medium text-fg transition-colors hover:bg-hover">
          {t('Review & correct', '审阅与纠错')}
        </button>
        <BuildButton path={latest.path} root={root} size="sm" />
      </div>
    </div>
  )
}
