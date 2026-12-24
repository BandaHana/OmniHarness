import { AlertTriangle, MessageSquare, RotateCw, Search, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import type {
  RuntimeFilter,
  TaskStatusFilter,
  TaskSummaryView
} from '../../execution/viewModels'
import { cn, relativeTime } from '../../lib/utils'
import { Button, Dropdown, IconButton, Spinner } from '../ui'
import { toneBadgeClass, toneDotClass, toneTextClass } from './statusStyles'

const STATUS_FILTER_OPTIONS: { value: TaskStatusFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'recovery', label: 'Needs recovery' },
  { value: 'cancelled', label: 'Cancelled' }
]

const RUNTIME_FILTER_OPTIONS: { value: RuntimeFilter; label: string }[] = [
  { value: 'all', label: 'All runtimes' },
  { value: 'galaxy-native', label: 'Galaxy Native' },
  { value: 'opencode-acp', label: 'OpenCode ACP' }
]

export function TaskList({
  tasks,
  selectedTaskId,
  statusFilter,
  runtimeFilter,
  searchQuery,
  showTaskIds,
  loading = false,
  error = null,
  hasMore = false,
  onSelectTask,
  onOpenChat,
  onStatusFilterChange,
  onRuntimeFilterChange,
  onSearchQueryChange,
  onToggleTaskIds,
  onRetry,
  onLoadMore
}: {
  tasks: readonly TaskSummaryView[]
  selectedTaskId: string | null
  statusFilter: TaskStatusFilter
  runtimeFilter: RuntimeFilter
  searchQuery: string
  showTaskIds: boolean
  loading?: boolean
  error?: string | null
  hasMore?: boolean
  onSelectTask(taskId: string): void
  onOpenChat?: (chatId: string) => void
  onStatusFilterChange(filter: TaskStatusFilter): void
  onRuntimeFilterChange(filter: RuntimeFilter): void
  onSearchQueryChange(query: string): void
  onToggleTaskIds(show: boolean): void
  onRetry?: () => void
  onLoadMore?: () => void
}): ReactNode {
  const now = Date.now()
  const filtered = statusFilter !== 'all' || runtimeFilter !== 'all' || searchQuery.trim() !== ''

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line p-2.5">
        <div className="flex items-center gap-1.5 rounded-md border border-line bg-inset px-2 py-1">
          <Search size={13} className="shrink-0 text-subtle" />
          <input
            type="text"
            aria-label="Filter tasks"
            placeholder="Filter tasks…"
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[12px] text-fg placeholder:text-subtle"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Dropdown<TaskStatusFilter>
            label="Filter by status"
            value={statusFilter}
            options={STATUS_FILTER_OPTIONS}
            onChange={onStatusFilterChange}
            className="h-6.5 border border-line text-[11.5px]"
          />
          <Dropdown<RuntimeFilter>
            label="Filter by runtime"
            value={runtimeFilter}
            options={RUNTIME_FILTER_OPTIONS}
            onChange={onRuntimeFilterChange}
            className="h-6.5 border border-line text-[11.5px]"
          />
          <button
            type="button"
            onClick={() => onToggleTaskIds(!showTaskIds)}
            className={cn(
              'ml-auto rounded-md border px-1.5 py-0.5 text-[11px] transition-colors',
              showTaskIds ? 'border-line-strong bg-active text-fg' : 'border-line text-subtle hover:bg-hover hover:text-fg'
            )}
          >
            IDs
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error ? (
          <div role="alert" className="rounded-xl border border-danger/30 bg-danger/8 p-3 text-[12px] text-fg">
            <div className="font-medium text-danger">Failed to load tasks</div>
            <div className="selectable mt-1 break-words text-muted">{error}</div>
            {onRetry && (
              <Button size="sm" variant="secondary" className="mt-2.5" onClick={onRetry}>
                <RotateCw size={12} />
                Retry
              </Button>
            )}
          </div>
        ) : loading && tasks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted">
            <Spinner size={14} />
            Loading tasks…
          </div>
        ) : tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <div className="text-[12.5px] font-medium text-fg">
              {filtered ? 'No tasks match your filters' : 'No execution tasks yet'}
            </div>
            <div className="mt-1 text-[11.5px] text-muted">
              {filtered
                ? 'Try clearing the status, runtime, or search filter.'
                : 'Approved Builds appear here as independent execution tasks.'}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5" role="list" aria-label="Execution tasks">
            {tasks.map((task) => {
              const selected = task.taskId === selectedTaskId
              const startedMs = task.startedAt ? Date.parse(task.startedAt) : NaN
              const updatedMs = Date.parse(task.updatedAt)
              return (
                <div
                  key={task.taskId}
                  role="listitem"
                  data-task-id={task.taskId}
                  data-task-status={task.status}
                  className={cn(
                    'group rounded-xl border p-2.5 transition-colors',
                    selected
                      ? 'border-line-strong bg-active'
                      : 'border-line bg-elev hover:bg-hover'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {task.status === 'running' || task.status === 'starting' || task.status === 'validating' ? (
                        <Spinner size={11} className={toneTextClass(task.statusTone)} />
                      ) : (
                        <span className={cn('h-2 w-2 rounded-full', toneDotClass(task.statusTone))} />
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTask(task.taskId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-[12.5px] font-medium text-fg">{task.title}</div>
                      {showTaskIds && (
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-subtle" title={task.taskId}>
                          {task.taskId}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        <span>{task.runtimeLabel}</span>
                        <span className="text-subtle">·</span>
                        <span>v{task.proposalVersion}</span>
                        <span className={cn('rounded border px-1 py-0 text-[10.5px]', toneBadgeClass(task.statusTone))}>
                          {task.statusLabel}
                        </span>
                        {task.needsRecovery && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-warn/30 bg-warn/8 px-1 py-0 text-[10.5px] text-warn">
                            <Wrench size={10} />
                            Recovery
                          </span>
                        )}
                        {task.isFailed && (
                          <span className="inline-flex items-center gap-0.5 text-danger" title={task.failureReason ?? 'Task failed'}>
                            <AlertTriangle size={11} />
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[10.5px] text-subtle">
                        <span>
                          Started {Number.isFinite(startedMs) ? relativeTime(startedMs, now) : 'not yet'}
                        </span>
                        <span>·</span>
                        <span>
                          Updated {Number.isFinite(updatedMs) ? relativeTime(updatedMs, now) : task.updatedAt}
                        </span>
                      </div>
                    </button>
                    {onOpenChat && (
                      <IconButton
                        label="Open associated chat"
                        size="sm"
                        onClick={() => onOpenChat(task.chatId)}
                        className="shrink-0 opacity-70 hover:opacity-100"
                      >
                        <MessageSquare size={13} />
                      </IconButton>
                    )}
                  </div>
                </div>
              )
            })}

            {hasMore && onLoadMore && (
              <div className="flex justify-center pt-1.5">
                <Button size="sm" variant="secondary" disabled={loading} onClick={onLoadMore}>
                  {loading ? 'Loading…' : 'Load more'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
