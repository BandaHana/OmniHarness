import { permissionName } from '../TaskPermissionControl'
import { MessageSquare, RotateCw, Search, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import type {
  RuntimeFilter,
  TaskStatusFilter,
  TaskSummaryView
} from '../../execution/viewModels'
import { useT, useZhFirstT } from '../../lib/i18n'
import { cn, relativeTime } from '../../lib/utils'
import { Button, Dropdown, IconButton, Skeleton, Spinner } from '../ui'
import { isAbnormalTone, toneBadgeClass, toneDotClass, toneTextClass } from './statusStyles'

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
  { value: 'opencode-acp', label: 'OpenCode ACP' },
  { value: 'codex-app-server', label: 'Codex App Server' },
  { value: 'claude-agent-sdk', label: 'Claude Agent SDK' }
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
  const tz = useZhFirstT()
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

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div role="alert" className="m-2.5 rounded-lg border border-danger/30 bg-danger/8 p-3 text-[12px] text-fg">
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
          <div className="divide-y divide-line" aria-busy="true">
            <span className="sr-only">{t('Loading tasks…', '正在加载任务…')}</span>
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="flex items-start gap-2.5 px-3 py-2.5">
                <Skeleton className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Skeleton className={cn('h-3.5', index % 2 === 0 ? 'w-3/4' : 'w-2/3')} />
                    <Skeleton className="ml-auto h-3 w-8 shrink-0" />
                  </div>
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <div className="text-[12.5px] font-medium text-fg">
              {filtered ? t('No tasks match your filters', '没有符合筛选条件的任务') : t('No execution tasks yet', '暂无执行任务')}
            </div>
            <div className="mt-1 text-[11.5px] text-muted">
              {filtered
                ? t('Try clearing the status, runtime, or search filter.', '清除筛选条件后再试。')
                : t('Approved Builds appear here as independent execution tasks.', '批准方案并运行后，任务会出现在这里。')}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-line" role="list" aria-label="Execution tasks">
            {tasks.map((task) => {
              const selected = task.taskId === selectedTaskId
              const updatedMs = Date.parse(task.updatedAt)
              const abnormal = isAbnormalTone(task.statusTone)
              return (
                <div
                  key={task.taskId}
                  role="listitem"
                  data-task-id={task.taskId}
                  data-task-status={task.status}
                  className={cn(
                    'group relative transition-colors',
                    selected ? 'bg-active' : 'hover:bg-hover'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTask(task.taskId)}
                    className={cn(
                      'flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left',
                      onOpenChat && 'pr-9'
                    )}
                  >
                    <span className="mt-[3px] flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {task.status === 'running' || task.status === 'starting' || task.status === 'validating' ? (
                        <Spinner size={11} className={toneTextClass(task.statusTone)} />
                      ) : (
                        <span className={cn('h-2 w-2 rounded-full', toneDotClass(task.statusTone))} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{task.title}</span>
                        <span className="shrink-0 text-[10.5px] tabular-nums text-subtle">
                          {Number.isFinite(updatedMs) ? relativeTime(updatedMs, now) : task.updatedAt}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                        <span className="truncate">{task.runtimeLabel} · v{task.proposalVersion} · {tz(permissionName(task.permission, true), permissionName(task.permission, false))}</span>
                        {task.needsRecovery ? (
                          <span className="inline-flex items-center gap-0.5 rounded border border-warn/30 bg-warn/8 px-1 py-0 text-[10.5px] font-medium text-warn">
                            <Wrench size={10} />
                            {t('Recovery', '需恢复')}
                          </span>
                        ) : abnormal ? (
                          <span className={cn('rounded border px-1 py-0 text-[10.5px] font-medium', toneBadgeClass(task.statusTone))}>
                            {t(task.statusLabel, taskStatusLabelZh(task.status, task.statusLabel))}
                          </span>
                        ) : null}
                      </div>
                      {showTaskIds && (
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-subtle" title={task.taskId}>
                          {task.taskId}
                        </div>
                      )}
                    </div>
                  </button>
                  {onOpenChat && (
                    <IconButton
                      label={t('Open associated chat', '打开关联会话')}
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation()
                        onOpenChat(task.chatId)
                      }}
                      className="absolute right-2 top-2.5 shrink-0 opacity-0 transition-opacity hover:opacity-100 group-hover:opacity-80 focus-visible:opacity-100"
                    >
                      <MessageSquare size={13} />
                    </IconButton>
                  )}
                </div>
              )
            })}

            {hasMore && onLoadMore && (
              <div className="flex justify-center py-2.5">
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
