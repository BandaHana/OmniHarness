import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { ExperienceSearchItem } from '@shared/executionExperience'
import { useLocale, useT, useZhFirstT } from '../../lib/i18n'
import { formatSearchItemTitle } from '../../lib/textFormat'
import { useStore } from '../../store'
import { Button } from '../ui'
import { cn } from '../../lib/utils'

export function ExperienceHistorySearch({ chatId, onTask }: { chatId: string; onTask: (id: string) => void }) {
  const locale = useLocale()
  const t = useT()
  const tz = useZhFirstT()
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [items, setItems] = useState<ExperienceSearchItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef(0)
  useEffect(() => {
    request.current++
    setItems([]); setCursor(null); setSubmitted(''); setError(''); setLoading(false)
    return () => { request.current++ }
  }, [chatId])
  const search = async (text: string, next?: string) => {
    const id = ++request.current
    setLoading(true); setError('')
    if (!next) { setItems([]); setCursor(null); setSubmitted(text) }
    try {
      const page = await window.galaxy.experience.search(chatId, { query: text, ...(next ? { cursor: next } : {}) })
      if (id !== request.current) return
      setItems((old) => next ? [...old, ...page.items.filter((p) => !old.some((i) => i.kind === p.kind && i.id === p.id))] : page.items)
      setCursor(page.nextCursor)
    } catch (err) { if (id === request.current) setError(String(err)) }
    finally { if (id === request.current) setLoading(false) }
  }
  return (
    <div className="space-y-2 text-[12px]" aria-label={t('Project history search', '项目历史检索')}>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => { event.preventDefault(); if (query.trim()) void search(query.trim()) }}
      >
        <span className="shrink-0 rounded-full border border-accent/30 bg-active px-2 py-0.5 text-[10.5px] font-medium text-accent">
          {t('Current project only', '仅限当前项目')}
        </span>
        <div className="flex h-7.5 min-w-[160px] flex-1 items-center gap-1.5 rounded-md border border-line-strong bg-bg px-2.5">
          <Search size={12.5} className="shrink-0 text-subtle" />
          <input
            className="min-w-0 flex-1 bg-transparent text-[12px] text-fg placeholder:text-subtle"
            value={query}
            maxLength={200}
            placeholder={tz('搜索对话或任务目标', 'Search chats or task goals')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button size="sm" variant="secondary" disabled={loading || !query.trim()} type="submit">
          {loading ? t('Searching…', '检索中…') : tz('搜索', 'Search')}
        </Button>
      </form>
      {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">{error}</p>}
      {submitted && !loading && !error && !items.length && <p className="text-muted">{tz('没有匹配结果。', 'No matching results.')}</p>}
      {items.length > 0 && (
        <div className="space-y-1">
          {items.map((item) => {
            const cleanTitle = formatSearchItemTitle(item.title, item.kind, locale === 'zh-CN')
            return (
              <button
                key={item.kind + item.id}
                type="button"
                title={cleanTitle}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-bg px-2.5 py-1.5 text-left transition-colors hover:bg-hover"
                onClick={() => {
                  if (item.kind === 'task') onTask(item.id)
                  else useStore.getState().selectChat(item.chatId)
                }}
              >
                <span className={cn(
                  'shrink-0 rounded-full border px-1.5 py-0 text-[10.5px] font-medium',
                  item.kind === 'task' ? 'border-accent/30 bg-active text-accent' : 'border-link/30 bg-link/10 text-link'
                )}>
                  {item.kind === 'task' ? tz('任务', 'Task') : tz('对话', 'Chat')}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-fg">{cleanTitle}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-subtle">{new Date(item.updatedAt).toLocaleDateString()}</span>
              </button>
            )
          })}
        </div>
      )}
      {cursor && <Button size="sm" variant="ghost" disabled={loading} onClick={() => void search(submitted, cursor)}>{tz('更多', 'More')}</Button>}
    </div>
  )
}
