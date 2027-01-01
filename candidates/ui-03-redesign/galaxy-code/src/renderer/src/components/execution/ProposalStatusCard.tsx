import { FileCheck2, MessageSquare } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ProposalStatusView } from '../../execution/viewModels'
import { useT } from '../../lib/i18n'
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
  const t = useT()
  const statusZh = proposal.status === 'awaiting-approval'
    ? '待审批'
    : proposal.status === 'approved'
      ? '已批准'
      : proposal.status === 'rejected'
        ? '已拒绝'
        : proposal.status === 'revoked'
          ? '已撤销'
          : proposal.status === 'superseded'
            ? '已被替代'
            : proposal.status === 'bound'
              ? '已绑定审批'
              : proposal.statusLabel
  return (
    <section className="py-4" aria-label={t('Proposal status', '方案状态')}>
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck2 size={14} className="shrink-0 text-muted" />
        <span className="text-[12.5px] font-medium text-fg">
          Proposal v{proposal.version}
        </span>
        <span className={cn('rounded-md border px-2 py-0.5 text-[11px] font-medium', toneBadgeClass(proposal.statusTone))}>
          {t(proposal.statusLabel, statusZh)}
        </span>
        {!proposal.requiresApproval && (
          <span className="rounded-md bg-hover px-1.5 py-0.5 text-[10.5px] text-muted">
            {t('Simple task (no approval gate required)', '简单任务（无需审批门禁）')}
          </span>
        )}
        {proposal.isFixture && (
          <span className="rounded-md bg-hover px-1.5 py-0.5 text-[10.5px] text-subtle">
            Fixture
          </span>
        )}
        {onOpenChat && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={onOpenChat}>
            <MessageSquare size={12.5} />
            {t('Open Chat', '打开会话')}
          </Button>
        )}
      </div>

      {proposal.userGoal && (
        <p className="mt-2 text-[12.5px] text-fg">{proposal.userGoal}</p>
      )}

      <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 text-[11.5px] @md:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">{t('Proposal ID', '方案 ID')}</dt>
          <dd className="min-w-0 truncate font-mono text-muted" title={proposal.proposalId}>{proposal.proposalId}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">{t('Approval', '批准 ID')}</dt>
          <dd className="min-w-0 truncate font-mono text-muted" title={proposal.approvalId ?? undefined}>
            {proposal.approvalId ?? '—'}
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">SHA-256</dt>
          <dd className="flex min-w-0 items-center gap-1 font-mono text-muted" title={proposal.contentHash}>
            <span>{proposal.shortContentHash}</span>
            <CopyButton text={proposal.contentHash} label={t('Copy proposal hash', '复制方案哈希')} size={11} />
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="shrink-0 text-subtle">{t('Bound Scope', '绑定范围')}</dt>
          <dd className="min-w-0 truncate text-muted">
            {proposal.approvedRuntimeLabel ?? '—'}
            {proposal.approvedWorkspace ? ` · ${proposal.approvedWorkspace}` : ''}
          </dd>
        </div>
        {proposal.updatedAt && (
          <div className="flex items-center gap-1.5">
            <dt className="shrink-0 text-subtle">{t('Updated', '更新时间')}</dt>
            <dd className="text-muted">{formatUtcShort(proposal.updatedAt)}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
