import { FileCheck2, MessageSquare } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ProposalStatusView } from '../../execution/viewModels'
import { cn } from '../../lib/utils'
import { Button, CopyButton } from '../ui'
import { formatUtcShort, toneBadgeClass } from './statusStyles'

export function ProposalStatusCard({
  proposal,
  onOpenChat
}: {
  proposal: ProposalStatusView
  onOpenChat?: () => void
}): ReactNode {
  return (
    <section className="rounded-xl border border-line bg-elev p-3.5" aria-label="Proposal status">
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck2 size={14} className="shrink-0 text-muted" />
        <span className="text-[12.5px] font-medium text-fg">
          Proposal v{proposal.version}
        </span>
        <span className={cn('rounded border px-1.5 py-0.5 text-[11px] font-medium', toneBadgeClass(proposal.statusTone))}>
          {proposal.statusLabel}
        </span>
        {!proposal.requiresApproval && (
          <span className="rounded border border-line bg-hover px-1.5 py-0.5 text-[10.5px] text-muted">
            Simple task (no approval gate required)
          </span>
        )}
        {proposal.isFixture && (
          <span className="rounded border border-line bg-hover px-1.5 py-0.5 text-[10.5px] text-subtle">
            Fixture
          </span>
        )}
        {onOpenChat && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={onOpenChat}>
            <MessageSquare size={12.5} />
            Open Chat
          </Button>
        )}
      </div>

      {proposal.userGoal && (
        <p className="mt-2 text-[12.5px] text-fg">{proposal.userGoal}</p>
      )}

      <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 text-[11.5px] @md:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">Proposal ID</dt>
          <dd className="min-w-0 truncate font-mono text-muted" title={proposal.proposalId}>{proposal.proposalId}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">Approval</dt>
          <dd className="min-w-0 truncate font-mono text-muted" title={proposal.approvalId ?? undefined}>
            {proposal.approvalId ?? '—'}
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">SHA-256</dt>
          <dd className="flex min-w-0 items-center gap-1 font-mono text-muted" title={proposal.contentHash}>
            <span>{proposal.shortContentHash}</span>
            <CopyButton text={proposal.contentHash} label="Copy proposal hash" size={11} />
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">Bound Scope</dt>
          <dd className="min-w-0 truncate text-muted">
            {proposal.approvedRuntimeLabel ?? '—'}
            {proposal.approvedWorkspace ? ` · ${proposal.approvedWorkspace}` : ''}
          </dd>
        </div>
        {proposal.updatedAt && (
          <div className="flex items-center gap-1.5">
            <dt className="shrink-0 text-subtle">Updated</dt>
            <dd className="text-muted">{formatUtcShort(proposal.updatedAt)}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
