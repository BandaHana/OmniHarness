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

function EventRow({ event }: { event: TimelineEventView }): ReactNode {
  const [detailsOpen, setDetailsOpen] = useState(Boolean(event.errorDetail))
  const metadataEntries = Object.entries(event.metadata).filter(([, value]) => value !== null && value !== undefined)
  const hasDetails = Boolean(event.errorDetail) || metadataEntries.length > 0

  return (
    <div
      className={cn(
        'rounded-lg border px-3 py-2 text-[12px]',
        event.sourceCategory === 'host'
          ? 'border-line-strong bg-elev'
          : event.sourceCategory === 'workspace'
            ? 'border-link/25 bg-link/5'
            : 'border-line bg-bg'
      )}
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
        <span className={cn('rounded border px-1.5 py-0.5 text-[10.5px]', toneBadgeClass(event.statusTone))}>
          {event.status}
        </span>
        <span
          className={cn(
            'rounded border px-1.5 py-0.5 text-[10.5px]',
            event.sourceCategory === 'host'
              ? 'border-line-strong bg-hover text-fg'
              : event.sourceCategory === 'workspace'
                ? 'border-link/30 bg-link/8 text-link'
                : 'border-dashed border-line bg-transparent text-subtle'
          )}
          title={`eventType=${event.eventType}, source=${event.source}, evidence=${event.evidence}`}
        >
          {event.sourceLabel}
        </span>
        <span className="ml-auto font-mono text-[10.5px] text-subtle">{formatUtcShort(event.timestamp)}</span>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
        <span>{event.evidenceLabel}</span>
        {event.filePath && (
          <span className="font-mono text-fg" title={event.filePath}>{event.filePath}</span>
        )}
      </div>

      {event.result && (
        <p className="selectable mt-1 text-[12px] leading-snug text-muted">{event.result}</p>
      )}

      {hasDetails && (
        <div className="mt-1.5">
          <button
            type="button"
            onClick={() => setDetailsOpen((open) => !open)}
            className="inline-flex items-center gap-1 text-[11px] text-subtle hover:text-fg"
          >
            {detailsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {event.errorDetail ? 'Error details' : 'Metadata'}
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
  return (
    <div className="space-y-2.5" aria-label="Execution timeline">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<EventSourceFilter>
          size="sm"
          value={sourceFilter}
          onChange={onSourceFilterChange}
          options={[
            { value: 'all', label: 'All sources' },
            { value: 'host', label: 'Host' },
            { value: 'workspace', label: 'Workspace' },
            { value: 'agent', label: 'Agent' }
          ]}
        />
        <button
          type="button"
          onClick={() => onToggleFoldLowValue(!foldLowValue)}
          className={cn(
            'ml-auto rounded-md border px-2 py-0.5 text-[11.5px] transition-colors',
            foldLowValue
              ? 'border-line-strong bg-active text-fg'
              : 'border-line bg-elev text-muted hover:bg-hover hover:text-fg'
          )}
        >
          {foldLowValue ? 'Folding low-value events' : 'Show all events'}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-line bg-elev px-4 py-6 text-center text-[12px] text-muted">
          No execution events recorded for the current filter.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => {
            if (row.kind === 'event') {
              return <EventRow key={row.event.eventId} event={row.event} />
            }
            const expanded = Boolean(expandedGroupIds[row.groupId])
            return (
              <div key={row.groupId} className="rounded-lg border border-dashed border-line-strong bg-bg" data-folded-group={row.groupId}>
                <button
                  type="button"
                  onClick={() => onToggleGroup(row.groupId)}
                  aria-expanded={expanded}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11.5px] text-muted hover:bg-hover hover:text-fg"
                >
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Bot size={12.5} className="shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1 truncate">{row.summary}</span>
                  <span className="shrink-0 text-[11px] text-subtle">{expanded ? 'Hide' : 'Show'}</span>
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
            {loading ? 'Loading events…' : 'Load more events'}
          </Button>
        </div>
      )}
    </div>
  )
}
