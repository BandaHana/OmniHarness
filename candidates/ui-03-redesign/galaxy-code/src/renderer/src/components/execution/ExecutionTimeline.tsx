import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronRight,
  FileDiff,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type {
  EventSourceFilter,
  TimelineDisplayRow,
  TimelineEventView
} from '../../execution/viewModels'
import { useT } from '../../lib/i18n'
import { cn } from '../../lib/utils'
import { Button, Segmented } from '../ui'
import { formatUtcShort, toneBadgeClass, toneTextClass } from './statusStyles'

function SourceIcon({ event }: { event: TimelineEventView }): ReactNode {
  if (event.sourceCategory === 'host') {
    if (event.statusTone === 'danger' || event.statusTone === 'warn') {
      return <ShieldAlert size={13.5} className={cn('shrink-0', toneTextClass(event.statusTone))} />
    }
    return <ShieldCheck size={13.5} className="shrink-0 text-ok" />
  }
  if (event.sourceCategory === 'workspace') {
    return <FileDiff size={13.5} className="shrink-0 text-link" />
  }
  return <Bot size={13.5} className="shrink-0 text-subtle" />
}

function railClass(event: TimelineEventView): string {
  if (event.sourceCategory === 'host') {
    if (event.statusTone === 'danger') return 'bg-elev/40 omni-tl-host-error'
    if (event.statusTone === 'warn') return 'bg-elev/40 omni-tl-host-warn'
    return 'bg-elev/40 omni-tl-host'
  }
  if (event.sourceCategory === 'workspace') {
    return 'bg-elev/40 omni-tl-workspace'
  }
  return 'bg-bg/40 omni-tl-agent'
}

function EventRow({ event }: { event: TimelineEventView }): ReactNode {
  const t = useT()
  const [detailsOpen, setDetailsOpen] = useState(Boolean(event.errorDetail))
  const metadataEntries = Object.entries(event.metadata).filter(([, value]) => value !== null && value !== undefined)
  const hasDetails = Boolean(event.errorDetail) || metadataEntries.length > 0
  const showEvidenceLine = Boolean(event.filePath) || (event.evidenceLabel && event.evidenceLabel !== 'Host-recorded')
  const sourceBadge = event.sourceCategory === 'host'
    ? t(event.sourceLabel, 'Host 已验证')
    : event.sourceCategory === 'workspace'
      ? t(event.sourceLabel, 'Workspace 观测')
      : t(event.sourceLabel, 'Agent 自报')
  const evidenceBadge = event.evidenceLabel === 'Checkpoint observed'
    ? t(event.evidenceLabel, '检查点观测')
    : event.evidenceLabel === 'Unverified self-report'
      ? t(event.evidenceLabel, '未验证自报')
      : event.evidenceLabel

  return (
    <div
      className={cn('px-3 py-2.5 text-[12px]', railClass(event))}
      data-event-id={event.eventId}
      data-event-type={event.eventType}
      data-event-source={event.source}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-[10.5px] tabular-nums text-subtle">#{event.sequence}</span>
        <SourceIcon event={event} />
        <span className="font-medium text-fg">{event.operationLabel}</span>
        {event.operationLabel !== event.operation && (
          <span className="font-mono text-[10.5px] text-subtle">{event.operation}</span>
        )}
        <span className={cn('rounded-md border px-1.5 py-0 text-[10.5px] font-medium', toneBadgeClass(event.statusTone))}>
          {event.status}
        </span>
        <span
          className={cn(
            'rounded-md px-1.5 py-0 text-[10.5px]',
            event.sourceCategory === 'host'
              ? 'bg-ok/10 text-ok'
              : event.sourceCategory === 'workspace'
                ? 'bg-link/10 text-link'
                : 'bg-hover text-subtle'
          )}
          title={`eventType=${event.eventType}, source=${event.source}, evidence=${event.evidence}`}
        >
          {sourceBadge}
        </span>
        <span className="ml-auto font-mono text-[10.5px] tabular-nums text-subtle">{formatUtcShort(event.timestamp)}</span>
      </div>

      {showEvidenceLine && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
          {event.evidenceLabel && event.evidenceLabel !== 'Host-recorded' && <span>{evidenceBadge}</span>}
          {event.filePath && (
            <span className="font-mono text-fg" title={event.filePath}>{event.filePath}</span>
          )}
        </div>
      )}

      {event.result && (
        <p className="selectable mt-1 text-[12px] leading-snug text-muted">{event.result}</p>
      )}

      {hasDetails && (
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setDetailsOpen((open) => !open)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-subtle hover:text-fg"
          >
            {detailsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {event.errorDetail ? t('Error details', '错误详情') : t('Metadata', '元数据')}
          </button>
          {detailsOpen && (
            <div className="mt-1.5 space-y-1.5 rounded-md border border-line bg-inset p-2 text-[11.5px]">
              {event.errorDetail && (
                <div className="flex items-start gap-1.5 text-danger">
                  <AlertCircle size={12.5} className="mt-0.5 shrink-0" />
                  <span className="selectable whitespace-pre-wrap break-words font-mono">{event.errorDetail}</span>
                </div>
              )}
              {metadataEntries.length > 0 && (
                <dl className="grid grid-cols-1 gap-1 @sm:grid-cols-2">
                  {metadataEntries.map(([key, value]) => (
                    <div key={key} className="flex items-center gap-1.5 font-mono text-[11px]">
                      <dt className="text-subtle">{key}:</dt>
                      <dd className="selectable min-w-0 truncate text-muted">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function ExecutionTimeline({
  rows,
  expandedGroupIds,
  foldLowValue,
  sourceFilter,
  hasMore = false,
  loading = false,
  onToggleFoldLowValue,
  onToggleGroup,
  onSourceFilterChange,
  onLoadMore
}: {
  rows: readonly TimelineDisplayRow[]
  expandedGroupIds: Readonly<Record<string, boolean>>
  foldLowValue: boolean
  sourceFilter: EventSourceFilter
  hasMore?: boolean
  loading?: boolean
  onToggleFoldLowValue(next: boolean): void
  onToggleGroup(groupId: string): void
  onSourceFilterChange(filter: EventSourceFilter): void
  onLoadMore?: () => void
}): ReactNode {
  const t = useT()
  return (
    <div className="space-y-2.5" aria-label={t('Execution timeline', '执行时间线')}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<EventSourceFilter>
          size="sm"
          value={sourceFilter}
          onChange={onSourceFilterChange}
          options={[
            { value: 'all', label: t('All sources', '全部来源') },
            { value: 'host', label: t('Host', 'Host 已验证') },
            { value: 'workspace', label: t('Workspace', 'Workspace 观测') },
            { value: 'agent', label: t('Agent', 'Agent 自报') }
          ]}
        />
        <button
          type="button"
          onClick={() => onToggleFoldLowValue(!foldLowValue)}
          className={cn(
            'ml-auto cursor-pointer rounded-md px-2 py-1 text-[11.5px] transition-colors',
            foldLowValue
              ? 'bg-active font-medium text-accent'
              : 'text-muted hover:bg-hover hover:text-fg'
          )}
        >
          {foldLowValue ? t('Folding low-value events', '已折叠低价值事件') : t('Show all events', '显示全部事件')}
        </button>
      </div>
      <div className="text-[11px] text-subtle">
        {t('Solid rail = host/observed · Dashed = unverified', '实线左轨 = 宿主验证/工作区观测 · 虚线左轨 = 未验证自报')}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-inset/50 px-4 py-6 text-center text-[12px] text-muted">
          {t('No execution events recorded for the current filter.', '当前筛选下没有执行事件。')}
        </div>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {rows.map((row) => {
            if (row.kind === 'event') {
              return <EventRow key={row.event.eventId} event={row.event} />
            }
            const expanded = Boolean(expandedGroupIds[row.groupId])
            return (
              <div key={row.groupId} className="bg-bg/40 omni-tl-agent" data-folded-group={row.groupId}>
                <button
                  type="button"
                  onClick={() => onToggleGroup(row.groupId)}
                  aria-expanded={expanded}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[11.5px] text-muted hover:bg-hover hover:text-fg"
                >
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Bot size={12.5} className="shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1 truncate">{row.summary}</span>
                  <span className="shrink-0 text-[11px] text-subtle">{expanded ? t('Hide', '收起') : t('Show', '展开')}</span>
                </button>
                {expanded && (
                  <div className="space-y-1.5 border-t border-line p-2">
                    {row.events.map((event) => (
                      <EventRow key={event.eventId} event={event} />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="flex justify-center pt-1">
          <Button size="sm" variant="secondary" disabled={loading} onClick={onLoadMore}>
            {loading ? t('Loading events…', '正在加载事件…') : t('Load more events', '加载更多事件')}
          </Button>
        </div>
      )}
    </div>
  )
}
