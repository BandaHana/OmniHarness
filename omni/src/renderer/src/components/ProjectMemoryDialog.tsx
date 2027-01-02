import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, BookOpen, X } from 'lucide-react'
import { isUnverifiedExperimentalRuntime } from '@shared/omniharness'
import type { MemoryEdit, MemoryRef, MemoryView } from '@shared/projectMemory'
import { useLocale, useT } from '../lib/i18n'
import { getClaudeUnverifiedCopy } from '../lib/runtimeValidation'
import { useRequestLifetime } from '../lib/requestLifetime'
import type { MemoryRuntimeId } from '@shared/projectMemory'
import { useStore } from '../store'
import { Button, Skeleton } from './ui'
import { cn } from '../lib/utils'

function memoryStatusLabel(status: string, t: (en: string, zh: string) => string): string {
  switch (status) {
    case 'current': return t('current', '有效')
    case 'stale': return t('stale', '已过期')
    case 'deleted': return t('deleted', '已删除')
    default: return status
  }
}

function memoryActionLabel(action: MemoryEdit['action'], t: (en: string, zh: string) => string): string {
  switch (action) {
    case 'add': return t('add', '新增')
    case 'update': return t('update', '修订')
    case 'delete': return t('delete', '删除')
    default: return action
  }
}

function memorySourceLabel(kind: string, t: (en: string, zh: string) => string): string {
  switch (kind) {
    case 'user': return t('user', '用户')
    case 'agent': return t('agent', 'Agent')
    case 'task': return t('task', '任务')
    case 'suggestion': return t('suggestion', '建议')
    default: return kind
  }
}

export function ProjectMemoryDialog({ chatId, projectName, close }: { chatId: string; projectName?: string | null; close(): void }) {
  const t = useT()
  const locale = useLocale()
  const claudeCopy = getClaudeUnverifiedCopy(locale)
  const lifetime = useRequestLifetime(chatId)
  const storeProjectName = useStore((s) => {
    const owner = s.chats[chatId]
    if (!owner?.projectId) return null
    return s.projects.find((p) => p.id === owner.projectId)?.name ?? null
  })
  const resolvedProjectName = projectName ?? storeProjectName
  const [view, setView] = useState<MemoryView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [pending, setPending] = useState<{ token: string; edit: MemoryEdit } | null>(null)
  const [selected, setSelected] = useState<MemoryRef[]>([])
  const [runtime, setRuntime] = useState<MemoryRuntimeId>('galaxy-native')

  // Immediately clear stale local selection and pending edits whenever chatId changes.
  useEffect(() => {
    setView(null)
    setError('')
    setBusy(false)
    setText('')
    setPending(null)
    setSelected([])
  }, [chatId])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, close])

  const refresh = useCallback(async () => {
    const current = lifetime.capture()
    try {
      const result = await window.galaxy.memory.view(chatId)
      if (current()) setView(result)
    } catch (err) {
      if (current()) { setView(null); setPending(null); setSelected([]) }
      throw err
    }
  }, [chatId, lifetime])

  useEffect(() => {
    const current = lifetime.capture()
    void refresh().catch((e: unknown) => { if (current()) setError(String(e)) })
  }, [refresh, lifetime])

  const run = async (action: () => Promise<void>) => {
    if (busy || !view) return
    const current = lifetime.capture()
    setBusy(true); setError('')
    try { await action(); if (current()) await refresh() }
    catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method 'galaxy:invoke': Error: /, '')
      if (current() && message !== '操作已取消。' && message !== 'Action cancelled.') setError(message)
    }
    finally { if (current()) setBusy(false) }
  }
  const prepare = (edit: MemoryEdit) => run(async () => {
    const current = lifetime.capture()
    const result = await window.galaxy.memory.prepareEdit(chatId, edit)
    if (current()) setPending(result)
  })
  const runtimeAllowed = Boolean(view?.sharing.includes(runtime))

  const dialogContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t('Project memory', '项目记忆')}
        data-memory-chat-id={chatId}
        className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line-strong/80 bg-bg text-[13px] text-fg shadow-pop"
      >
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-6 py-3.5">
          <BookOpen size={15} className="shrink-0 text-muted" />
          <strong className="text-[14.5px] font-semibold tracking-[-0.01em] text-fg">{t('Project memory', '项目记忆')}</strong>
          {resolvedProjectName && (
            <span className="max-w-[260px] truncate text-[12px] text-muted" title={resolvedProjectName}>
              · {t('Project:', '当前项目：')}<span className="font-medium text-fg">{resolvedProjectName}</span>
            </span>
          )}
          <span className="rounded-md bg-hover px-2 py-0.5 text-[11px] text-muted">
            {t('Project-isolated', '项目隔离')}
          </span>
          <button
            type="button"
            onClick={close}
            aria-label={t('Close', '关闭')}
            className="ml-auto inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
          >
            <X size={15} />
          </button>
        </header>

        <div className="min-h-[380px] flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-[12.5px] text-danger">
              {error}
            </div>
          )}

          {!view && error && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const current = lifetime.capture()
                setError('')
                void refresh().catch((e: unknown) => { if (current()) setError(String(e)) })
              }}
            >
              {t('Retry loading', '重新加载')}
            </Button>
          )}

          {pending && (
            <div className="space-y-2.5 rounded-xl border border-accent/45 bg-active p-3.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px] text-fg">{t('Review change', '审核即将写入的变更')}</strong>
                <span className="text-[11.5px] text-accent">
                  {memoryActionLabel(pending.edit.action, t)}
                </span>
              </div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-bg p-2.5 font-mono text-[11px] text-fg">
                {JSON.stringify(pending.edit, null, 2)}
              </pre>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void run(async () => {
                    const current = lifetime.capture()
                    await window.galaxy.memory.confirmEdit(chatId, pending.token)
                    if (current()) { setPending(null); setText(''); setSelected([]) }
                  })}
                >
                  {t('Confirm change', '确认写入')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
                  {t('Cancel', '取消')}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(240px,0.9fr)]">
            <div className="space-y-4">
              {/* Zone 1: Pending suggestions */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[12.5px] text-fg">{t('Pending suggestions', '待审核建议')}</strong>
                  <span className="rounded border border-warn/30 bg-warn/10 px-1.5 py-0 text-[10.5px] font-medium text-warn">
                    {t('Unapproved', '未审批')}
                  </span>
                </div>
                {!view && !error ? (
                  <div className="space-y-2 rounded-lg border border-line bg-elev p-3" aria-busy="true">
                    <span className="sr-only">{t('Loading project memory…', '正在加载项目记忆…')}</span>
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-3.5 w-4/5" />
                    <Skeleton className="h-6 w-24 rounded-md" />
                  </div>
                ) : view?.suggestions && view.suggestions.length > 0 ? (
                  <div className="space-y-2">
                    {view.suggestions.map((s) => (
                      <div key={s.id} className="space-y-2 rounded-lg border border-warn/35 bg-warn/6 p-3">
                        <div className="text-[11px] text-warn">
                          {memorySourceLabel(s.source.kind, t)} · <span className="tabular-nums">{s.createdAt}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[12.5px] text-fg">{s.content}</p>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void prepare({ action: 'add', content: s.content, suggestionId: s.id })}>
                          {t('Review suggestion', '审核')}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-line px-3 py-2.5 text-[12px] text-subtle">
                    {t('No pending suggestions in this session.', '暂无待审核建议。')}
                  </div>
                )}
              </div>

              {/* Zone 2: Confirmed memory */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <strong className="text-[12.5px] text-fg">{t('Confirmed memory', '正式项目记忆')}</strong>
                  {view && (
                    <span className="text-[11.5px] tabular-nums text-subtle">
                      {view.entries.filter((e) => e.status === 'current').length}
                    </span>
                  )}
                </div>
                {!view && !error ? (
                  <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-elev" aria-busy="true">
                    {[0, 1, 2].map((index) => (
                      <div key={index} className="space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <Skeleton className="h-3 w-24" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                        <Skeleton className={cn('h-3.5', index === 1 ? 'w-3/4' : 'w-5/6')} />
                        <Skeleton className="h-3 w-1/3" />
                      </div>
                    ))}
                  </div>
                ) : view?.entries && view.entries.length > 0 ? (
                  <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-elev">
                    {view.entries.map((e) => {
                      const isCurrent = e.status === 'current'
                      const isChecked = selected.some((r) => r.id === e.id && r.revision === e.revision)
                      const toggleSelect = (): void => {
                        if (!isCurrent) return
                        setSelected((old) =>
                          isChecked ? old.filter((r) => r.id !== e.id) : [...old, { id: e.id, revision: e.revision }]
                        )
                      }
                      return (
                        <div
                          key={e.id}
                          onClick={isCurrent ? toggleSelect : undefined}
                          className={cn(
                            'space-y-2 p-3 transition-colors',
                            isCurrent && 'cursor-pointer hover:bg-hover',
                            isChecked && 'bg-active/60',
                            !isCurrent && 'opacity-65'
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
                            {!isCurrent && (
                              <span className={cn(
                                'rounded border px-1.5 py-0 text-[10.5px] font-medium',
                                e.status === 'stale' ? 'border-warn/30 bg-warn/10 text-warn' : 'border-line bg-inset text-subtle'
                              )}>
                                {memoryStatusLabel(e.status, t)}
                              </span>
                            )}
                            <span className="tabular-nums">r{e.revision}</span>
                            <span>· {memorySourceLabel(e.source.kind, t)}</span>
                            <span className="ml-auto tabular-nums">{e.updatedAt}</span>
                          </div>
                          <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg">{e.content || t('(deleted)', '（已删除）')}</p>
                          {e.status !== 'deleted' && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <label
                                className="mr-auto inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-muted"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!isCurrent}
                                  checked={isChecked}
                                  onChange={toggleSelect}
                                />
                                {t('Select for sharing', '选入共享')}
                              </label>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy || !view || !text.trim()}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void prepare({ action: 'update', id: e.id, expectedRevision: e.revision, content: text, status: 'current' })
                                }}
                              >
                                {t('Review correction', '修订')}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void prepare({ action: 'update', id: e.id, expectedRevision: e.revision, content: e.content, status: 'stale' })
                                }}
                              >
                                {t('Mark stale', '过期')}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void prepare({ action: 'delete', id: e.id, expectedRevision: e.revision })
                                }}
                              >
                                {t('Review deletion', '删除')}
                              </Button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-line px-3 py-3 text-[12px] text-subtle">
                    {t('No confirmed project memories yet.', '还没有项目记忆。')}
                  </div>
                )}
              </div>
            </div>

            {/* Zone 3: Add + Sharing + collapsible Dispatch history */}
            <div className="space-y-3">
              <div className="space-y-2 rounded-lg border border-line bg-elev p-3">
                <strong className="text-[12.5px] text-fg">{t('Add or revise memory', '新增或修订')}</strong>
                <textarea
                  aria-label={t('Memory text', '记忆内容')}
                  className="w-full rounded-md border border-line-strong bg-bg px-2.5 py-2 text-[12.5px] leading-relaxed text-fg placeholder:text-subtle"
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('New project memory or correction', '输入要记住的项目约定或修订内容…')}
                />
                <Button size="sm" variant="secondary" disabled={busy || !view || !text.trim()} onClick={() => void prepare({ action: 'add', content: text })}>
                  {t('Review new memory', '新增')}
                </Button>
              </div>

              <div className="space-y-2.5 rounded-lg border border-line bg-elev p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[12.5px] text-fg">{t('Share with runtime', '共享给其他 Runtime')}</strong>
                  {runtimeAllowed ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-ok">
                      <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                      {t('Allowed', '已允许')}
                    </span>
                  ) : (
                    <span className="rounded border border-line bg-inset px-1.5 py-0 text-[10.5px] text-muted">
                      {t('Blocked', '未允许')}
                    </span>
                  )}
                </div>
                <select
                  aria-label={t('Target Runtime', '目标 Runtime')}
                  className="h-7.5 w-full rounded-md border border-line-strong bg-bg px-2 text-[12px] text-fg"
                  value={runtime}
                  onChange={(e) => setRuntime(e.target.value as MemoryRuntimeId)}
                >
                  <option value="galaxy-native">Galaxy Native</option>
                  <option value="opencode-acp">OpenCode ACP</option>
                  <option value="codex-app-server">Codex App Server</option>
                  <option value="claude-agent-sdk">Claude Agent SDK · {claudeCopy.tagFull}</option>
                </select>
                {isUnverifiedExperimentalRuntime(runtime) && (
                  <div className="flex items-start gap-2 rounded-md border border-warn/35 bg-warn/10 px-2.5 py-2 text-[11.5px] leading-snug text-warn">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span className="text-fg">{claudeCopy.memoryNotice}</span>
                  </div>
                )}
                <p className="text-[11px] leading-snug text-muted">
                  {t(
                    "Allowlist is project-wide. Sharing applies to selected revisions in this chat's next turn, for its current runtime and workspace.",
                    '共享只作用于当前对话的下一轮。'
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" disabled={busy || !view} onClick={() => void run(() => window.galaxy.memory.setSharing(chatId, runtime, !runtimeAllowed))}>
                    {runtimeAllowed ? t('Remove runtime from allowlist', '移出白名单') : t('Allow runtime', '允许')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !view || !selected.length || !runtimeAllowed}
                    onClick={() => void run(async () => {
                      const current = lifetime.capture()
                      await window.galaxy.memory.grant(chatId, runtime, selected)
                      if (current()) setSelected([])
                    })}
                  >
                    {t('Share selected next turn', '共享所选')}
                  </Button>
                  <Button size="sm" variant="danger" disabled={busy || !view} onClick={() => void run(() => window.galaxy.memory.revoke(chatId, runtime))}>
                    {t('Revoke chat sharing', '撤销共享')}
                  </Button>
                </div>
              </div>

              <details className="rounded-lg border border-line bg-inset px-3 py-2 text-[11.5px]">
                <summary className="cursor-pointer select-none font-medium text-muted hover:text-fg">
                  {t('Dispatch history', '分发历史')} ({view?.audits.length ?? 0})
                </summary>
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-subtle">
                    {t(
                      'Attached means handed to the transport, with no evidence of model use.',
                      'Attached 仅表示已发给传输层，不代表模型已使用。'
                    )}
                  </p>
                  {view?.audits && view.audits.length > 0 ? (
                    <div className="max-h-36 space-y-1 overflow-y-auto pt-0.5">
                      {view.audits.map((a) => (
                        <div key={a.id} className="break-all rounded border border-line bg-elev px-2 py-1 font-mono text-[10.5px] text-muted">
                          {a.at} · {a.recipient.runtimeId} · {a.state} · turn {a.turnId}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-subtle">{t('No dispatch records yet.', '暂无分发记录。')}</div>
                  )}
                </div>
              </details>
            </div>
          </div>

          <p className="border-t border-line pt-3 text-[11px] text-subtle">
            {t(
              'Legacy ~/.galaxy/MEMORY.md stays untouched and is never auto-migrated or injected. Copy and confirm manually if needed. Suggestions last only for this app run.',
              '旧 ~/.galaxy/MEMORY.md 不会自动迁移；待审核建议仅在本次运行期间保留。'
            )}
          </p>
        </div>
      </section>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialogContent, document.body) : dialogContent
}
