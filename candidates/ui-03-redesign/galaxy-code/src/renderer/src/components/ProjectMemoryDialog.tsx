import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, X } from 'lucide-react'
import type { MemoryEdit, MemoryRef, MemoryView } from '@shared/projectMemory'
import { useT } from '../lib/i18n'
import { useRequestLifetime } from '../lib/requestLifetime'
import type { RuntimeId } from '@shared/omniharness'
import { useStore } from '../store'
import { Button, Spinner } from './ui'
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
  const [runtime, setRuntime] = useState<RuntimeId>('galaxy-native')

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
    catch (e) { if (current()) setError(e instanceof Error ? e.message : String(e)) }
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

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-6 pt-4 pb-2">
            <p className="rounded-lg bg-inset/70 px-3.5 py-2 text-[12px] leading-relaxed text-muted">
              {t(
                'Legacy ~/.galaxy/MEMORY.md stays untouched and is never auto-migrated or injected. Copy and confirm manually if needed. Suggestions last only for this app run.',
                '旧 ~/.galaxy/MEMORY.md 保持原样，不自动迁移或注入。需要时请手动复制并确认。建议条目仅在本次应用运行期间保留。'
              )}
            </p>
          </div>

          {!view && !error && (
            <div className="flex items-center gap-2 px-6 py-4 text-[12.5px] text-muted">
              <Spinner size={14} />
              <span>{t('Loading project memory…', '正在加载项目记忆…')}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="mx-6 mt-2 rounded-lg bg-danger/10 p-3 text-[12.5px] text-danger">
              {error}
            </div>
          )}

          {!view && error && (
            <div className="px-6 pt-2">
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
            </div>
          )}

          {pending && (
            <div className="mx-6 mt-3 space-y-2.5 rounded-xl border border-line-strong bg-elev p-4">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px] text-fg">{t('Review change', '审核即将写入的变更')}</strong>
                <span className="rounded-md bg-active px-2 py-0.5 text-[11px] font-medium text-fg">
                  {memoryActionLabel(pending.edit.action, t)}
                </span>
              </div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-inset/80 p-2.5 font-mono text-[11px] text-fg">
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
                  {t('Confirm change', '确认写入变更')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
                  {t('Cancel', '取消')}
                </Button>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 border-t border-line md:grid-cols-[minmax(0,1.4fr)_minmax(270px,0.9fr)] md:divide-x md:divide-line">
            {/* Left column: Suggestions & Confirmed memory */}
            <div className="divide-y divide-line px-6 py-4">
              {/* Zone 1: Pending suggestions */}
              <div className="space-y-2.5 pb-5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[12.5px] font-semibold text-fg">{t('Pending suggestions', '待审核记忆建议')}</strong>
                  <span className="text-[11px] text-warn">
                    {t('Unapproved · Session only', '未审批 · 仅本次运行保留')}
                  </span>
                </div>
                {view?.suggestions && view.suggestions.length > 0 ? (
                  <div className="space-y-2">
                    {view.suggestions.map((s) => (
                      <div key={s.id} className="space-y-2 rounded-r-lg border-l-2 border-warn bg-warn/8 px-3 py-2.5">
                        <div className="text-[11px] text-warn">
                          {memorySourceLabel(s.source.kind, t)} · <span className="tabular-nums">{s.createdAt}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[12.5px] text-fg">{s.content}</p>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void prepare({ action: 'add', content: s.content, suggestionId: s.id })}>
                          {t('Review suggestion', '审核建议')}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-1 text-[12px] text-subtle">
                    {t('No pending suggestions in this session.', '本次运行暂无待审核建议。')}
                  </div>
                )}
              </div>

              {/* Zone 2: Confirmed project memory */}
              <div className="space-y-2 pt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[12.5px] font-semibold text-fg">{t('Confirmed memory', '正式项目记忆')}</strong>
                  <span className="text-[11.5px] tabular-nums text-ok">
                    {view?.entries.filter((e) => e.status === 'current').length ?? 0} {t('current', '条有效')}
                  </span>
                </div>
                {view?.entries && view.entries.length > 0 ? (
                  <div className="divide-y divide-line">
                    {view.entries.map((e) => (
                      <div
                        key={e.id}
                        className={cn(
                          'space-y-2 py-3.5',
                          e.status !== 'current' && 'opacity-65'
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          <span className={cn(
                            'rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                            e.status === 'current' ? 'bg-ok/12 text-ok' : 'bg-hover text-subtle'
                          )}>
                            {memoryStatusLabel(e.status, t)}
                          </span>
                          <span className="font-mono text-[10.5px] tabular-nums text-subtle">r{e.revision}</span>
                          <span>{memorySourceLabel(e.source.kind, t)}</span>
                          <span className="ml-auto tabular-nums text-subtle">{e.updatedAt}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg">{e.content || t('(deleted)', '（已删除）')}</p>
                        {e.status !== 'deleted' && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <label className="mr-auto inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-muted hover:text-fg">
                              <input
                                type="checkbox"
                                disabled={e.status !== 'current'}
                                checked={selected.some((r) => r.id === e.id && r.revision === e.revision)}
                                onChange={(event) => setSelected((old) => event.target.checked ? [...old, { id: e.id, revision: e.revision }] : old.filter((r) => r.id !== e.id))}
                              />
                              {t('Select for sharing', '选入下次共享')}
                            </label>
                            <Button size="sm" variant="ghost" disabled={busy || !view || !text.trim()} onClick={() => void prepare({ action: 'update', id: e.id, expectedRevision: e.revision, content: text, status: 'current' })}>
                              {t('Review correction', '修订')}
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void prepare({ action: 'update', id: e.id, expectedRevision: e.revision, content: e.content, status: 'stale' })}>
                              {t('Mark stale', '标为过期')}
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void prepare({ action: 'delete', id: e.id, expectedRevision: e.revision })}>
                              {t('Review deletion', '删除')}
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-3 text-[12px] text-subtle">
                    {t('No confirmed project memories yet.', '尚无已确认的正式项目记忆。')}
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Add + Sharing + Dispatch history */}
            <div className="divide-y divide-line px-6 py-4">
              <div className="space-y-2.5 pb-5">
                <strong className="text-[12.5px] font-semibold text-fg">{t('Add or revise memory', '新增或修订记忆')}</strong>
                <textarea
                  aria-label={t('Memory text', '记忆内容')}
                  className="w-full rounded-lg border border-line-strong bg-elev px-3 py-2 text-[12.5px] leading-relaxed text-fg placeholder:text-subtle focus:border-fg/40"
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('New project memory or correction', '输入经验证的项目约定、架构决策或修订内容…')}
                />
                <Button size="sm" variant="secondary" disabled={busy || !view || !text.trim()} onClick={() => void prepare({ action: 'add', content: text })}>
                  {t('Review new memory', '审核新记忆')}
                </Button>
              </div>

              <div className="space-y-2.5 py-5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[12.5px] font-semibold text-fg">{t('Share with runtime', '跨 Runtime 共享')}</strong>
                  <span className={cn(
                    'rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                    runtimeAllowed ? 'bg-ok/12 text-ok' : 'bg-hover text-subtle'
                  )}>
                    {runtimeAllowed ? t('Allowed', '白名单已允许') : t('Blocked', '未加入白名单')}
                  </span>
                </div>
                <select
                  aria-label={t('Target Runtime', '目标 Runtime')}
                  className="h-8 w-full rounded-lg border border-line-strong bg-elev px-2.5 text-[12px] text-fg"
                  value={runtime}
                  onChange={(e) => setRuntime(e.target.value as RuntimeId)}
                >
                  <option value="galaxy-native">Galaxy Native</option>
                  <option value="opencode-acp">OpenCode ACP</option>
                </select>
                <p className="text-[11.5px] leading-snug text-muted">
                  {t(
                    "Allowlist is project-wide. Sharing applies to selected revisions in this chat's next turn, for its current runtime and workspace.",
                    '白名单在当前项目范围生效；共享仅作用于本会话下一轮所选版本，且限定当前 Runtime 与工作区。'
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" disabled={busy || !view} onClick={() => void run(() => window.galaxy.memory.setSharing(chatId, runtime, !runtimeAllowed))}>
                    {runtimeAllowed ? t('Remove runtime from allowlist', '移出白名单') : t('Allow runtime', '允许此 Runtime')}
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
                    {t('Share selected next turn', '共享已选（下轮）')}
                  </Button>
                  <Button size="sm" variant="danger" disabled={busy || !view} onClick={() => void run(() => window.galaxy.memory.revoke(chatId, runtime))}>
                    {t('Revoke chat sharing', '撤销共享')}
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5 pt-5">
                <strong className="text-[12.5px] font-semibold text-fg">{t('Dispatch history', '分发历史')}</strong>
                <p className="text-[11.5px] text-muted">
                  {t(
                    'Attached means handed to the transport, with no evidence of model use.',
                    'Attached 仅表示已交给传输层，不代表模型已实际读取或使用。'
                  )}
                </p>
                {view?.audits && view.audits.length > 0 ? (
                  <div className="max-h-36 divide-y divide-line overflow-y-auto pt-1">
                    {view.audits.map((a) => (
                      <div key={a.id} className="break-all py-1.5 font-mono text-[10.5px] text-muted">
                        {a.at} · {a.recipient.runtimeId} · {a.state} · turn {a.turnId}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11.5px] text-subtle">{t('No dispatch records yet.', '暂无分发记录。')}</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialogContent, document.body) : dialogContent
}
