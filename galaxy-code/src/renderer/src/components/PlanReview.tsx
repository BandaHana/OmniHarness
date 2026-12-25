import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Maximize2, Minus } from 'lucide-react'
import type { Item, ToolItem } from '@shared/types'
import type { ProposalReview, ProposalDecisionInput } from '@shared/proposals'
import { PLAN_ARTIFACT, artifactName } from '@shared/artifacts'
import { buildPlan, planInfo } from '../lib/plan'
import { useStore } from '../store'
import { cn } from '../lib/utils'
import { Popover } from './ui'
import { ChatMenuRow } from './ChatMenu'

/** Build as an orange split button: the main part builds, the arrow offers the other actions on the plan. */
export function BuildButton({ path, size = 'md', openable = true, square = false }: { path: string; root: string | null; size?: 'sm' | 'md'; openable?: boolean; /** A plain rounded button, as in the plan tab, instead of a pill. */ square?: boolean }): ReactNode {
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
    const result = await window.galaxy.proposals.review(chatId, path)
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
    setBusy(true)
    setError('')
    void run().catch((err: unknown) => setError(String(err))).finally(() => setBusy(false))
  }
  const decide = (decision: ProposalDecisionInput['decision']): void => {
    if (!chatId || !version || !review || !latest) return
    const scope = decision === 'revoke' ? record?.approvalScope : review.scope
    if (!scope) return
    action(async () => {
      await window.galaxy.proposals.decide(chatId, {
        proposal: { proposalId: version.proposalId, version: version.version, contentHash: version.contentHash },
        decision, scope, expectedApprovalId: record?.approvalId ?? null
      })
      await load()
    })
  }
  const height = size === 'sm' ? 'h-[26px] text-[12.5px]' : 'h-7 text-[13px]'
  return (
    <>
      <div className={cn('plan-build flex shrink-0 items-stretch overflow-hidden', square ? 'rounded-md' : 'rounded-full', height, busy && 'opacity-70')}>
        <button type="button" disabled={busy} onClick={() => setOpen(!open)} title="Review and build an approved proposal version" className={cn('flex items-center font-medium transition-colors hover:bg-black/10', size === 'sm' ? 'px-2.5' : 'px-3')}>
          {review ? `Review v${review.document.proposal.latestVersion}${review.canBuild ? ' · Approved' : ''}` : 'Review & Build'}
        </button>
        <span className="w-px bg-black/15" />
        <button ref={anchor} type="button" aria-label="More build options" onClick={() => setOpen(!open)} className={cn('flex items-center px-1.5 transition-colors hover:bg-black/10', open && 'bg-black/10')}>
          <ChevronDown size={12} />
        </button>
      </div>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} placement="bottom-end" className="max-h-[80vh] w-[min(480px,90vw)] overflow-auto p-3">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="font-medium text-fg">Proposal versions</span>
          <button type="button" disabled={busy} className="ml-auto text-subtle hover:text-fg" onClick={() => action(load)}>Refresh</button>
        </div>
        {error && <div role="alert" className="my-2 whitespace-pre-wrap text-[12px] text-error">{error}</div>}
        {review && version && <>
          <div className="mt-2 flex items-center gap-2">
            <select aria-label="Proposal version" value={selected ?? ''} onChange={(event) => { setSelected(Number(event.target.value)); setShowDiff(false) }} className="min-w-0 flex-1 rounded-md border border-line bg-elev px-2 py-1 text-[13px] text-fg">
              {review.document.versions.map((entry) => <option key={entry.version} value={entry.version}>v{entry.version}{entry.version === review.document.proposal.latestVersion ? ' · Current' : ' · Superseded'}{review.document.approvals.some((approval) => approval.proposalVersion === entry.version && approval.status === 'approved') ? ' · Reviewed' : ''}</option>)}
            </select>
            <span className="text-[12px] text-muted">{status.replace('-', ' ')}</span>
          </div>
          <div className="mt-1 break-all font-mono text-[10px] text-subtle" title={version.contentHash}>SHA-256 {version.contentHash}</div>
          {record?.status === 'approved' && <div className="mt-1 text-[12px] text-muted">Approved v{record.version} · {record.approvalScope.runtimeId} · {record.approvalScope.workspace}</div>}
          {latest && !review.draftMatches && <div className="mt-2 text-[12px] text-error">{review.draftError ?? 'Saved draft changed or is missing. Refresh to review the current content.'}</div>}
          {latest && record?.status === 'approved' && !review.canBuild && review.draftMatches && <div className="mt-2 text-[12px] text-muted">Runtime or workspace changed. Review and approve for the selected runtime.</div>}
          {version.parentVersion && <button className="mt-2 text-[12px] text-subtle hover:text-fg" type="button" onClick={() => setShowDiff(!showDiff)}>{showDiff ? 'Show full proposal' : `Compare v${version.parentVersion} → v${version.version}`}</button>}
          <pre className="mt-2 max-h-[38vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-elev p-2 text-[12px] leading-relaxed text-fg">{showDiff ? diff.map((part, i) => <span key={i} className={part.type === 'added' ? 'text-green-500' : part.type === 'removed' ? 'text-red-500 line-through' : undefined}>{part.text}</span>) : version.content}</pre>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            {latest && record?.status === 'approved' && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('revoke')}>Revoke approval</button>}
            {latest && !running && review.scope && review.draftMatches && status !== 'rejected' && !review.canBuild && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('approve')}>Approve v{version.version}</button>}
            {latest && !running && review.scope && review.draftMatches && status !== 'rejected' && <button type="button" disabled={busy} className="rounded-md border border-line px-2 py-1 hover:bg-hover disabled:opacity-50" onClick={() => decide('reject')}>Reject v{version.version}</button>}
            {latest && <button type="button" disabled={busy || !review.canBuild || !chatId} className="plan-build ml-auto rounded-md px-3 py-1 font-medium disabled:opacity-40" onClick={() => action(async () => { await buildPlan(chatId!, path, review); setOpen(false) })}>{running ? 'Queue' : 'Build'} v{version.version}</button>}
          </div>
          {latest && status === 'rejected' && <div className="mt-1 text-[12px] text-muted">Revise in Plan mode to create a new version.</div>}
          <ChatMenuRow label={`Copy v${version.version}`} onClick={() => { void navigator.clipboard.writeText(version.content).then(() => notify('Copied the proposal.')) }} />
        </>}
        {openable && <ChatMenuRow label="Open Plan Draft" onClick={() => { setOpen(false); useStore.getState().openFile(path) }} />}
      </Popover>
    </>
  )
}

const isPlanWrite = (item: Item): item is ToolItem => item.kind === 'tool' && (item.tool === 'edit' || item.tool === 'create') && item.status === 'done' && !!item.meta?.diffs?.some((diff) => artifactName(diff.path)?.toLowerCase() === PLAN_ARTIFACT)

/** Above the message box once a plan is written and not yet built: its name, its overview, and Build. */
export function ReviewPlanCard({ items, root }: { items: Item[]; root: string | null }): ReactNode {
  const managed = useStore((s) => !!(s.activeChatId && s.chats[s.activeChatId]?.proposalId))
  // The latest plan write, unless a later message already built it.
  const latest = useMemo(() => {
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index]
      if (item.kind === 'user' && item.plan && !managed) return null
      if (isPlanWrite(item)) return { item, path: item.meta!.diffs!.find((diff) => artifactName(diff.path)?.toLowerCase() === PLAN_ARTIFACT)!.path }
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
  const summary = info ?? { name: 'Saved Proposal', overview: '' }
  if (collapsed) {
    return (
      <div className="plan-review pop-in mb-2 flex items-center gap-3 rounded-2xl border border-line bg-elev py-2 pl-5 pr-2.5 text-[15px]">
        <button type="button" onClick={() => useStore.getState().openFile(latest.path)} className="min-w-0 flex-1 truncate text-left">
          <span className="text-muted">Review Plan</span>
          <span className="ml-2 text-fg">{summary.name}</span>
        </button>
        <BuildButton path={latest.path} root={root} size="sm" />
        <button type="button" aria-label="Expand plan" title="Expand" onClick={() => setCollapsed(false)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg">
          <Maximize2 size={13} />
        </button>
      </div>
    )
  }
  return (
    <div className="plan-review pop-in mb-2 rounded-2xl border border-line bg-elev px-5 pb-3 pt-3.5 text-[15px] text-fg">
      <div className="flex items-center gap-2.5">
        <span className="min-w-0 flex-1 text-muted">Review Plan</span>
        <button type="button" aria-label="Minimize plan" title="Minimize" onClick={() => setCollapsed(true)} className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg">
          <Minus size={16} />
        </button>
      </div>
      <button type="button" onClick={() => useStore.getState().openFile(latest.path)} title="Open the plan" className="mt-1 block w-full text-left">
        <span className="block truncate text-fg">{summary.name}</span>
        {summary.overview && <span className="mt-1 line-clamp-3 block text-[14px] leading-[1.6] text-muted">{summary.overview}</span>}
      </button>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" onClick={() => useStore.getState().openFile(latest.path)} className="rounded-md border border-line bg-bg px-3 py-1 text-[13px] text-fg transition-colors hover:bg-hover">
          审阅与纠错
        </button>
        <BuildButton path={latest.path} root={root} />
      </div>
    </div>
  )
}
