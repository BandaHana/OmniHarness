import { FileCheck2, MessageSquare } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ProposalStatusView } from '../../execution/viewModels'
import { useT } from '../../lib/i18n'
import { cn } from '../../lib/utils'
import { Button, CopyButton } from '../ui'
import { formatUtcShort, isAbnormalTone, toneBadgeClass, toneDotClass, toneTextClass } from './statusStyles'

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
  const abnormal = isAbnormalTone(proposal.statusTone)
  return (
    <section className="rounded-xl border border-line bg-elev p-3.5" aria-label={t('Proposal status', '方案状态')}>
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck2 size={14} className="shrink-0 text-muted" />
        <span className="text-[12.5px] font-medium text-fg">
          Proposal v{proposal.version}
        </span>
        {abnormal ? (
          <span className={cn('rounded border px-1.5 py-0.5 text-[11px] font-medium', toneBadgeClass(proposal.statusTone))}>
            {t(proposal.statusLabel, statusZh)}
          </span>
        ) : (
          <span className={cn('inline-flex items-center gap-1.5 text-[11.5px]', toneTextClass(proposal.statusTone))}>
            <span className={cn('h-1.5 w-1.5 rounded-full', toneDotClass(proposal.statusTone))} />
            {t(proposal.statusLabel, statusZh)}
          </span>
        )}
        {!proposal.requiresApproval && (
          <span className="text-[11px] text-subtle">
            {t('Simple task (no approval gate required)', '简单任务（无需审批门禁）')}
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
            {t('Open Chat', '打开会话')}
          </Button>
        )}
      </div>

      {proposal.userGoal && (
        <p className="mt-2 text-[12.5px] text-fg">{proposal.userGoal}</p>
      )}

      {(proposal.approvedRuntimeLabel || proposal.approvedWorkspace) && (
        <div className="mt-2 text-[11.5px] text-muted">
          {proposal.approvedRuntimeLabel ?? '—'}
          {proposal.approvedWorkspace ? ` · ${proposal.approvedWorkspace}` : ''}
        </div>
      )}

      <details className="mt-2.5 border-t border-line pt-2 text-[11.5px]">
        <summary className="cursor-pointer select-none text-subtle hover:text-fg">
          {t('Technical details', '技术详情')}
        </summary>
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 @md:grid-cols-2">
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
          {proposal.updatedAt && (
            <div className="flex items-center gap-1.5">
              <dt className="shrink-0 text-subtle">{t('Updated', '更新时间')}</dt>
              <dd className="text-muted">{formatUtcShort(proposal.updatedAt)}</dd>
            </div>
          )}
        </dl>
      </details>
    </section>
  )
}
