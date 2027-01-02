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
import { useT, useZhFirstT } from '../../lib/i18n'
import { permissionName } from '../TaskPermissionControl'
import { cn } from '../../lib/utils'
import { Button, Segmented, Skeleton } from '../ui'
import { formatUtcShort, isAbnormalTone, toneBadgeClass, toneTextClass } from './statusStyles'

function SourceIcon({ event }: { event: TimelineEventView }): ReactNode {
  if (event.sourceCategory === 'host') {
    if (isAbnormalTone(event.statusTone)) {
      return <ShieldAlert size={13.5} className={cn('shrink-0', toneTextClass(event.statusTone))} />
    }
    return <ShieldCheck size={13.5} className="shrink-0 text-ok" />
  }
  if (event.sourceCategory === 'workspace') {
    return <FileDiff size={13.5} className="shrink-0 text-link" />
  }
  return <Bot size={13.5} className="shrink-0 text-subtle" />
}

function EventRow({ event }: { event: TimelineEventView }): ReactNode {
  const t = useT()
  const tz = useZhFirstT()
  const [detailsOpen, setDetailsOpen] = useState(Boolean(event.errorDetail))
  const metadataEntries = Object.entries(event.metadata).filter(([, value]) => value !== null && value !== undefined)
  const hasRawOp = event.operationLabel !== event.operation
  const hasDetails = Boolean(event.errorDetail) || metadataEntries.length > 0 || hasRawOp
  const abnormal = isAbnormalTone(event.statusTone)
  const showEvidenceLine = Boolean(event.filePath) || (event.evidenceLabel && event.evidenceLabel !== 'Host-recorded' && event.evidenceLabel !== 'Unverified self-report')
  const sourceLabel = event.sourceCategory === 'host'
    ? t(event.sourceLabel, '宿主记录')
    : event.sourceCategory === 'workspace'
      ? t(event.sourceLabel, 'Workspace 观测')
      : t(event.sourceLabel, 'Agent 自报')
  const evidenceLabel = event.evidenceLabel === 'Checkpoint observed'
    ? t(event.evidenceLabel, '检查点观测')
    : event.evidenceLabel

  const rowHeader = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-mono text-[10.5px] tabular-nums text-subtle">#{event.sequence}</span>
      <SourceIcon event={event} />
      <span className={cn('font-medium', event.sourceCategory === 'agent' ? 'text-muted' : 'text-fg')}>
        {event.operationLabel}
      </span>
      {abnormal ? (
        <span className={cn('rounded border px-1.5 py-0 text-[10.5px] font-medium', toneBadgeClass(event.statusTone))}>
          {event.status}
        </span>
      ) : (
        <span className="text-[11px] text-subtle">{event.status}</span>
      )}
      <span
        className="text-[10.5px] text-subtle"
        title={`eventType=${event.eventType}, source=${event.source}, evidence=${event.evidence}`}
      >
        {sourceLabel}
      </span>
      <span className="ml-auto flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-subtle">
        <span>{formatUtcShort(event.timestamp)}</span>
        {hasDetails && (detailsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
      </span>
    </div>
  )

  const denialLabels = {
    host: tz('宿主实际拒绝', 'Host enforced denial'),
    runtime: tz('Runtime 自身拒绝', 'Runtime enforced denial'),
    os: tz('操作系统沙箱拒绝', 'OS sandbox denial'),
    observed: tz('事后观测', 'Retrospective observation'),
    reported: tz('自报拒绝，未验证', 'Reported denial, unverified')
  }
  const permission = event.metadata.permission ?? event.metadata.permissionScope
  const scope = permission === 'read-only' || permission === 'controlled-edit'
    ? tz(permissionName(permission, true), permissionName(permission, false)) : permission
  const generation = event.metadata.generation ?? event.metadata.executionGeneration
  const reason = event.metadata.reason
  const reasonLabels: Record<string, string> = {
    'bridge-authorization': tz('交接授权无效或已失效', 'Bridge authorization invalid or expired'),
    'task-permission': tz('任务权限不允许此操作', 'Operation outside task permission'),
    'task-authorization': tz('任务授权无效或已失效', 'Task authorization invalid or expired'),
    'native-operation-denied': tz('原生操作被拒绝', 'Native operation denied'),
    gate: tz('执行权限校验未通过', 'Execution permission gate rejected the operation')
  }

  const rowBody = (
    <>
      {event.denialAuthority && <div className="mt-1 space-y-0.5 rounded border border-warn/30 bg-warn/8 p-2 text-[11.5px] text-fg">
        <div className="font-medium text-warn">{denialLabels[event.denialAuthority]}</div>
        <div>{tz('任务', 'Task')} · {event.taskId} · {event.runtimeId}</div>
        <div>{tz('操作', 'Operation')} · {event.operation}</div>
        {generation != null && <div>{tz('执行代际', 'Generation')} · {String(generation)}</div>}
        {scope != null && <div>{tz('权限范围', 'Permission scope')} · {String(scope)}</div>}
        {reason != null && <div>{tz('拒绝原因', 'Denial reason')} · {reasonLabels[String(reason)] ?? String(reason)}</div>}
      </div>}
      {showEvidenceLine && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
          {event.evidenceLabel && event.evidenceLabel !== 'Host-recorded' && event.evidenceLabel !== 'Unverified self-report' && <span>{evidenceLabel}</span>}
          {event.filePath && (
            <span className="font-mono text-fg" title={event.filePath}>{event.filePath}</span>
          )}
        </div>
      )}
      {event.result && (
        <p className="mt-1 text-[12px] leading-snug text-muted">{event.result}</p>
      )}
    </>
  )

  return (
    <div
      className={cn(
        'text-[12px]',
        event.sourceCategory === 'agent' && 'bg-bg/40'
      )}
      data-event-id={event.eventId}
      data-event-type={event.eventType}
      data-event-source={event.source}
    >
      {hasDetails ? (
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
          className="block w-full cursor-pointer px-3 py-2 text-left transition-colors hover:bg-hover"
        >
          {rowHeader}
          {rowBody}
        </button>
      ) : (
        <div className="px-3 py-2">
          {rowHeader}
          {rowBody}
        </div>
      )}

      {hasDetails && detailsOpen && (
        <div className="px-3 pb-2.5" onClick={(event) => event.stopPropagation()}>
          <div className="space-y-1.5 rounded-md border border-line bg-inset p-2 text-[11.5px]">
            {hasRawOp && (
              <div className="font-mono text-[11px] text-subtle">{event.operation}</div>
            )}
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
            { value: 'host', label: t('Host', '宿主记录') },
            { value: 'workspace', label: t('Workspace', 'Workspace 观测') },
            { value: 'agent', label: t('Agent', 'Agent 自报') }
          ]}
        />
        <button
          type="button"
          onClick={() => onToggleFoldLowValue(!foldLowValue)}
          className={cn(
            'ml-auto cursor-pointer rounded-md border px-2 py-0.5 text-[11.5px] transition-colors',
            foldLowValue
              ? 'border-accent/40 bg-active text-accent'
              : 'border-line bg-elev text-muted hover:bg-hover hover:text-fg'
          )}
        >
          {foldLowValue ? t('Folding low-value events', '已折叠常规步骤') : t('Show all events', '显示全部事件')}
        </button>
      </div>

      {loading && rows.length === 0 ? (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg" aria-busy="true">
          <span className="sr-only">{t('Loading events…', '正在加载事件…')}</span>
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-center gap-2 px-3 py-2.5">
              <Skeleton className="h-3 w-5 shrink-0" />
              <Skeleton className="h-3.5 w-3.5 shrink-0 rounded-full" />
              <Skeleton className={cn('h-3.5', index % 2 === 0 ? 'w-32' : 'w-44')} />
              <Skeleton className="ml-auto h-3 w-28 shrink-0" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-line bg-elev px-4 py-6 text-center text-[12px] text-muted">
          {t('No execution events recorded for the current filter.', '当前筛选下没有执行事件。')}
        </div>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg">
          {rows.map((row) => {
            if (row.kind === 'event') {
              return <EventRow key={row.event.eventId} event={row.event} />
            }
            const expanded = Boolean(expandedGroupIds[row.groupId])
            return (
              <div key={row.groupId} className="bg-bg/40" data-folded-group={row.groupId}>
                <button
                  type="button"
                  onClick={() => onToggleGroup(row.groupId)}
                  aria-expanded={expanded}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[11.5px] text-muted transition-colors hover:bg-hover hover:text-fg"
                >
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Bot size={12.5} className="shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1 truncate">{row.summary}</span>
                  <span className="shrink-0 text-[11px] text-subtle">{expanded ? t('Hide', '收起') : t('Show', '展开')}</span>
                </button>
                {expanded && (
                  <div className="divide-y divide-line border-t border-line pl-4">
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
