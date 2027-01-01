import { AlertTriangle, MessageSquare, RotateCw, Search, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import type {
  RuntimeFilter,
  TaskStatusFilter,
  TaskSummaryView
} from '../../execution/viewModels'
import { useT } from '../../lib/i18n'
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

function taskStatusLabelZh(status: string, fallback: string): string {
  switch (status) {
    case 'created': return '已创建'
    case 'validating': return '校验中'
    case 'queued': return '排队中'
    case 'starting': return '启动中'
    case 'running': return '运行中'
    case 'cancelling': return '取消中'
    case 'cancelled': return '已取消'
    case 'completed': return '已完成'
    case 'failed': return '已失败'
    case 'interrupted': return '已中断'
    case 'recovery_required': return '需恢复核查'
    default: return fallback
  }
}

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
  const t = useT()
  const filtered = statusFilter !== 'all' || runtimeFilter !== 'all' || searchQuery.trim() !== ''
  const localizedStatusOptions = STATUS_FILTER_OPTIONS.map((opt) => ({
    ...opt,
    label:
      opt.value === 'all' ? t('All statuses', '全部状态')
        : opt.value === 'active' ? t('Active', '活跃')
          : opt.value === 'completed' ? t('Completed', '已完成')
            : opt.value === 'failed' ? t('Failed', '已失败')
              : opt.value === 'recovery' ? t('Needs recovery', '需恢复')
                : t('Cancelled', '已取消')
  }))
  const localizedRuntimeOptions = RUNTIME_FILTER_OPTIONS.map((opt) => ({
    ...opt,
    label: opt.value === 'all' ? t('All runtimes', '全部 Runtime') : opt.label
  }))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line p-2.5">
        <div className="flex items-center gap-1.5 rounded-md border border-line bg-inset px-2 py-1">
          <Search size={13} className="shrink-0 text-subtle" />
          <input
            type="text"
            aria-label={t('Filter tasks', '筛选任务')}
            placeholder={t('Filter tasks…', '筛选任务…')}
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[12px] text-fg placeholder:text-subtle"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Dropdown<TaskStatusFilter>
            label={t('Filter by status', '按状态筛选')}
            value={statusFilter}
            options={localizedStatusOptions}
            onChange={onStatusFilterChange}
            className="h-6.5 border border-line text-[11.5px]"
          />
          <Dropdown<RuntimeFilter>
            label={t('Filter by runtime', '按 Runtime 筛选')}
            value={runtimeFilter}
            options={localizedRuntimeOptions}
            onChange={onRuntimeFilterChange}
            className="h-6.5 border border-line text-[11.5px]"
          />
          <button
            type="button"
            onClick={() => onToggleTaskIds(!showTaskIds)}
            className={cn(
              'ml-auto cursor-pointer rounded-md px-2 py-0.5 text-[11px] transition-colors',
              showTaskIds ? 'bg-active font-medium text-fg' : 'text-subtle hover:bg-hover hover:text-fg'
            )}
          >
            IDs
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error ? (
          <div role="alert" className="rounded-xl border border-danger/30 bg-danger/8 p-3 text-[12px] text-fg">
            <div className="font-medium text-danger">{t('Failed to load tasks', '加载任务列表失败')}</div>
            <div className="selectable mt-1 break-words text-muted">{error}</div>
            {onRetry && (
              <Button size="sm" variant="secondary" className="mt-2.5" onClick={onRetry}>
                <RotateCw size={12} />
                {t('Retry', '重试')}
              </Button>
            )}
          </div>
        ) : loading && tasks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted">
            <Spinner size={14} />
            {t('Loading tasks…', '正在加载任务…')}
          </div>
        ) : tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <div className="text-[12.5px] font-medium text-fg">
              {filtered ? t('No tasks match your filters', '没有符合筛选条件的任务') : t('No execution tasks yet', '暂无执行任务')}
            </div>
            <div className="mt-1 text-[11.5px] text-muted">
              {filtered
                ? t('Try clearing the status, runtime, or search filter.', '尝试清除状态、Runtime 或关键词筛选。')
                : t('Approved Builds appear here as independent execution tasks.', '经独立批准后启动的 Build 会作为独立执行任务出现在这里。')}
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
                    'group rounded-lg border p-2.5 transition-colors',
                    selected
                      ? 'border-accent/40 bg-active'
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
                          {t(task.statusLabel, taskStatusLabelZh(task.status, task.statusLabel))}
                        </span>
                        {task.needsRecovery && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-warn/30 bg-warn/8 px-1 py-0 text-[10.5px] text-warn">
                            <Wrench size={10} />
                            {t('Recovery', '需恢复')}
                          </span>
                        )}
                        {task.isFailed && (
                          <span className="inline-flex items-center gap-0.5 text-danger" title={task.failureReason ?? t('Task failed', '任务失败')}>
                            <AlertTriangle size={11} />
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[10.5px] text-subtle">
                        <span>
                          {t('Started', '开始')} {Number.isFinite(startedMs) ? relativeTime(startedMs, now) : t('not yet', '未开始')}
                        </span>
                        <span>·</span>
                        <span>
                          {t('Updated', '更新')} {Number.isFinite(updatedMs) ? relativeTime(updatedMs, now) : task.updatedAt}
                        </span>
                      </div>
                    </button>
                    {onOpenChat && (
                      <IconButton
                        label={t('Open associated chat', '打开关联会话')}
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
                  {loading ? t('Loading…', '加载中…') : t('Load more', '加载更多')}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
