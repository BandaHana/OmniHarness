import {
  Activity,
  Blocks,
  BookOpen,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  FolderPlus,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings as SettingsIcon,
  SquarePen,
  Trash2,
  X
} from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Chat, Project } from '@shared/types'
import { useT } from '../lib/i18n'
import { cn, relativeTime } from '../lib/utils'
import { useExecutionStore } from '../execution/executionStore'
import { useStore } from '../store'
import { Button, IconButton, MenuItem, MenuSeparator, Modal, Popover, Spinner } from './ui'
import { ChatMenu } from './ChatMenu'
import { openExecutionMonitorTab } from './SidePanel'

const PAGE = 6

function StatusDot({ chat }: { chat: Chat }): ReactNode {
  const t = useT()
  if (chat.status === 'running') return <Spinner size={11} className="text-muted" />
  if (chat.status === 'awaiting') return <span className="h-[7px] w-[7px] rounded-full bg-warn" title={t('Waiting for you', '等待你的确认')} />
  if (chat.unread) return <span className="h-[7px] w-[7px] rounded-full bg-link" title={t('Unread', '未读')} />
  if (chat.status === 'error') return <span className="h-[7px] w-[7px] rounded-full bg-danger/80" title={t('Ended with an error', '运行出错')} />
  return <span className="h-[5px] w-[5px] rounded-full bg-subtle/50" />
}

const ChatRow = memo(function ChatRow({ chat, active, now }: { chat: Chat; active: boolean; now: number }): ReactNode {
  const t = useT()
  const selectChat = useStore((s) => s.selectChat)
  const anchor = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState(false)
  // Right click opens the same menu, from the pointer's spot.
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const pointerAnchor = useRef<HTMLDivElement>(null)
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(chat.title)
  const renameAt = useRef(0)

  const commit = (): void => {
    setRenaming(false)
    if (title.trim() && title.trim() !== chat.title) void window.galaxy.chats.update(chat.id, { title: title.trim() })
    else setTitle(chat.title)
  }

  return (
    <div
      onContextMenu={(event) => {
        event.preventDefault()
        setPointer({ x: event.clientX, y: event.clientY })
        setMenu(true)
      }}
      className={cn(
        'group/chat relative flex h-[30px] items-center rounded-lg text-[13px] transition-colors',
        active ? 'bg-active text-fg' : 'text-fg hover:bg-hover'
      )}
    >
      {renaming ? (
        <div className="flex h-full w-full items-center pl-1.5 pr-1">
          <span className="mr-1.5 flex h-4 w-4 shrink-0 items-center justify-center">
            <StatusDot chat={chat} />
          </span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={(event) => {
              // The closing menu can take the focus just after the box opens, which is not the user leaving it.
              if (Date.now() - renameAt.current < 300) event.currentTarget.focus()
              else commit()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commit()
              if (event.key === 'Escape') {
                setTitle(chat.title)
                setRenaming(false)
              }
            }}
            className="h-6 min-w-0 flex-1 rounded border border-line-strong bg-inset px-1.5 text-[12.5px] text-fg"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => selectChat(chat.id)}
          onDoubleClick={() => setRenaming(true)}
          className="flex h-full w-full cursor-pointer items-center gap-1.5 rounded-lg pl-1.5 pr-2 text-left"
        >
          <span className="flex h-4 w-4 shrink-0 items-center justify-center">
            <StatusDot chat={chat} />
          </span>
          <span className={cn('min-w-0 flex-1 truncate', chat.unread && !active && 'font-medium text-fg')}>{chat.title}</span>
          <span className={cn('shrink-0 text-[11.5px] tabular-nums text-subtle', menu && 'hidden', 'group-hover/chat:hidden')}>
            {relativeTime(chat.updatedAt, now)}
          </span>
          <span className={cn('w-5 shrink-0', menu ? 'block' : 'hidden group-hover/chat:block')} aria-hidden="true" />
        </button>
      )}
      {!renaming && (
        <button
          ref={anchor}
          type="button"
          title={t('More', '更多')}
          onClick={(event) => {
            event.stopPropagation()
            setMenu(!menu)
          }}
          className={cn(
            'absolute right-1 top-1/2 h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted hover:bg-active hover:text-fg',
            menu ? 'flex' : 'hidden group-hover/chat:flex'
          )}
        >
          <Ellipsis size={14} />
        </button>
      )}
      {/* The pointer spot for a right click; otherwise the menu hangs from the ... button. */}
      <div ref={pointerAnchor} aria-hidden="true" className="pointer-events-none fixed h-px w-px" style={{ left: pointer?.x ?? 0, top: pointer?.y ?? 0 }} />
      <ChatMenu chat={chat} anchor={pointer ? pointerAnchor : anchor} open={menu} onClose={() => { setMenu(false); setPointer(null) }} onRename={() => { setTitle(chat.title); renameAt.current = Date.now(); setRenaming(true) }} placement={pointer ? 'bottom-start' : 'bottom-end'} />
    </div>
  )
})

function ChatList({ chats, activeId, now }: { chats: Chat[]; activeId: string | null; now: number }): ReactNode {
  const [limit, setLimit] = useState(PAGE)
  // Never hide the open chat behind "Show more".
  const activeIndex = chats.findIndex((c) => c.id === activeId)
  const count = Math.max(limit, activeIndex + 1)
  const shown = chats.slice(0, count)
  return (
    <>
      {shown.map((chat) => (
        <ChatRow key={chat.id} chat={chat} active={chat.id === activeId} now={now} />
      ))}
      {chats.length > count && (
        <button type="button" onClick={() => setLimit(limit + 12)} className="flex h-[30px] w-full items-center rounded-lg pl-[30px] text-[13px] text-muted hover:bg-hover hover:text-fg">
          More
        </button>
      )}
    </>
  )
}

function ProjectGroup({ project, chats, activeId, now }: { project: Project; chats: Chat[]; activeId: string | null; now: number }): ReactNode {
  const t = useT()
  const collapsed = useStore((s) => s.settings.collapsedProjects.includes(project.id))
  const updateSettings = useStore((s) => s.updateSettings)
  const newChat = useStore((s) => s.newChat)
  const draftProject = useStore((s) => (s.activeChatId === null ? s.draft.projectId : null))
  const anchor = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(project.name)
  const [confirming, setConfirming] = useState(false)

  const toggle = (): void => {
    const current = useStore.getState().settings.collapsedProjects
    void updateSettings({ collapsedProjects: collapsed ? current.filter((id) => id !== project.id) : [...current, project.id] })
  }
  const commit = (): void => {
    setRenaming(false)
    if (name.trim() && name.trim() !== project.name) void window.galaxy.projects.rename(project.id, name.trim())
    else setName(project.name)
  }
  const Icon = collapsed || chats.length === 0 ? Folder : FolderOpen
  // A collapsed project still has to show that something inside needs attention.
  const attention = collapsed ? (chats.find((c) => c.status === 'awaiting') ?? chats.find((c) => c.status === 'running') ?? chats.find((c) => c.unread)) : undefined

  return (
    <div className={chats.length > 0 && !collapsed ? 'mb-3' : 'mb-0.5'}>
      <div className={cn('group/proj relative flex h-[30px] items-center rounded-lg text-[13px] text-fg hover:bg-hover', draftProject === project.id && 'bg-hover')}>
        {renaming ? (
          <div className="flex h-full w-full items-center pl-1.5 pr-1">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commit()
                if (event.key === 'Escape') {
                  setName(project.name)
                  setRenaming(false)
                }
              }}
              className="ml-5 h-6 min-w-0 flex-1 rounded border border-line-strong bg-inset px-1.5 text-[12.5px]"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={toggle}
            className="flex h-full w-full cursor-pointer items-center gap-1.5 rounded-lg pl-1.5 pr-2 text-left"
            title={project.path}
          >
            <span className="relative flex h-4 w-4 shrink-0 items-center justify-center text-muted">
              <Icon size={13.5} className="group-hover/proj:opacity-0" />
              <ChevronRight size={13} className={cn('absolute opacity-0 transition-transform group-hover/proj:opacity-100', !collapsed && 'rotate-90')} />
            </span>
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            {attention && !menu && (
              <span className="flex shrink-0 items-center group-hover/proj:hidden">
                <StatusDot chat={attention} />
              </span>
            )}
            <span className={cn('w-10 shrink-0', menu ? 'block' : 'hidden group-hover/proj:block')} aria-hidden="true" />
          </button>
        )}
        {!renaming && (
          <div className={cn('absolute right-1 top-1/2 -translate-y-1/2 shrink-0 items-center', menu ? 'flex' : 'hidden group-hover/proj:flex')}>
            <button
              ref={anchor}
              type="button"
              title={t('Project options', '项目选项')}
              onClick={(event) => {
                event.stopPropagation()
                setMenu(!menu)
              }}
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:bg-active hover:text-fg"
            >
              <Ellipsis size={14} />
            </button>
            <button
              type="button"
              title={t(`New chat in ${project.name}`, `在 ${project.name} 中新建对话`)}
              onClick={(event) => {
                event.stopPropagation()
                newChat(project.id)
              }}
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:bg-active hover:text-fg"
            >
              <Plus size={14} />
            </button>
          </div>
        )}
        <Popover
          open={menu}
          onClose={() => {
            setMenu(false)
            setConfirming(false)
          }}
          anchor={anchor}
          placement="bottom-start"
          className="w-[210px] p-1"
        >
          <MenuItem
            icon={<Pencil size={13} />}
            label={t('Rename', '重命名')}
            onClick={() => {
              setMenu(false)
              setRenaming(true)
            }}
          />
          <MenuItem
            icon={<FolderOpen size={13} />}
            label={t('Show in folder', '在文件夹中显示')}
            onClick={() => {
              setMenu(false)
              void window.galaxy.projects.reveal(project.id)
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={<Trash2 size={13} />}
            label={t('Remove project', '移除项目')}
            danger
            onClick={() => {
              setMenu(false)
              setConfirming(true)
            }}
          />
        </Popover>
      </div>
      {confirming && (
        <Modal onClose={() => setConfirming(false)} className="w-[400px] max-w-full p-5">
          <div className="text-[14px] font-semibold text-fg">{t('Remove project?', '移除项目？')}</div>
          <div className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            {t(
              `"${project.name}"${chats.length > 0 ? ` and its ${chats.length} chat${chats.length === 1 ? '' : 's'}` : ''} will be removed from OmniHarness. Files on disk are kept.`,
              `“${project.name}”${chats.length > 0 ? `及其 ${chats.length} 个会话` : ''}将从 OmniHarness 中移除，磁盘文件不会被删除。`
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>{t('Cancel', '取消')}</Button>
            <Button variant="danger" size="sm" autoFocus onClick={() => { setConfirming(false); void window.galaxy.projects.remove(project.id) }}>{t('Remove', '移除')}</Button>
          </div>
        </Modal>
      )}
      {!collapsed && chats.length > 0 && <ChatList chats={chats} activeId={activeId} now={now} />}
    </div>
  )
}

export function Sidebar(): ReactNode {
  const projects = useStore((s) => s.projects)
  const chatMap = useStore((s) => s.chats)
  const activeId = useStore((s) => s.activeChatId)
  const activeChat = activeId ? chatMap[activeId] : undefined
  const newChat = useStore((s) => s.newChat)
  const setMemoryChatId = useStore((s) => s.setMemoryChatId)
  const platform = useStore((s) => s.platform)
  const userName = useStore((s) => s.homeDir.split(/[\\/]/).filter(Boolean).pop() ?? '')
  const notify = useStore((s) => s.notify)
  const t = useT()
  const executionAttention = useExecutionStore((s) =>
    s.isFixture ? 0 : s.tasks.filter((task) => task.status === 'running' || task.status === 'failed' || task.status === 'recovery_required' || task.status === 'interrupted').length
  )
  const [query, setQuery] = useState('')

  const addProject = async (): Promise<void> => {
    const path = await window.galaxy.projects.pickFolder()
    if (!path) return
    try {
      const project = await window.galaxy.projects.create({ path })
      newChat(project.id)
    } catch (err) {
      notify(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'Could not add the project', 'error')
    }
  }
  const [searching, setSearching] = useState(false)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const { byProject, recents } = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const all = Object.values(chatMap)
      // Archived chats stay out of the lists; search still finds them. Pinned chats come first.
      .filter((chat) => !chat.side && (needle ? chat.title.toLowerCase().includes(needle) : !chat.archived))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt)
    const known = new Set(projects.map((p) => p.id))
    const byProject = new Map<string, Chat[]>()
    const recents: Chat[] = []
    for (const chat of all) {
      if (chat.projectId && known.has(chat.projectId)) {
        const list = byProject.get(chat.projectId)
        if (list) list.push(chat)
        else byProject.set(chat.projectId, [chat])
      } else {
        recents.push(chat)
      }
    }
    return { byProject, recents }
  }, [chatMap, projects, query])

  const filtering = query.trim() !== ''
  const visibleProjects = filtering ? projects.filter((p) => byProject.has(p.id)) : projects

  return (
    <div className="flex h-full flex-col">
      <div className={cn('relative flex h-[46px] shrink-0 items-center gap-1 pr-2', platform === 'darwin' ? 'pl-[76px]' : 'pl-3')}>
        <div className="drag flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md bg-accent text-on-accent" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
              <rect x="2" y="2" width="5" height="5" rx="1.2" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.6" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.6" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" fill="currentColor" />
            </svg>
          </span>
          <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-fg">OmniHarness</span>
        </div>
        <IconButton
          label={t('Search chats', '搜索对话')}
          active={searching}
          onClick={() => {
            setSearching(!searching)
            setQuery('')
          }}
        >
          <Search size={14.5} />
        </IconButton>
        <IconButton label={t('Hide sidebar', '收起侧边栏')} onClick={() => useStore.setState({ sidebarOpen: false })}>
          <PanelLeft size={14.5} />
        </IconButton>
      </div>

      <div className="shrink-0 space-y-0.5 px-2 pb-3">
        {searching ? (
          <div className="flex h-8 items-center gap-2 rounded-lg border border-line-strong bg-inset px-2.5">
            <Search size={13} className="shrink-0 text-subtle" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setSearching(false)
                  setQuery('')
                }
              }}
              placeholder={t('Search chats', '搜索对话标题')}
              className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] placeholder:text-subtle"
            />
            {query && <X size={12} className="shrink-0 cursor-pointer text-subtle hover:text-fg" onClick={() => setQuery('')} />}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => newChat()}
            className={cn(
              'group/new flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] transition-colors hover:bg-hover',
              activeId === null ? 'bg-active font-medium text-accent' : 'text-fg'
            )}
          >
            <SquarePen size={14} className={activeId === null ? 'text-accent' : 'text-muted'} />
            <span className="flex-1 text-left">{t('New chat', '新建对话')}</span>
            <kbd className="font-sans text-[11px] text-subtle opacity-0 transition-opacity group-hover/new:opacity-100">{platform === 'darwin' ? '⌘N' : 'Ctrl N'}</kbd>
          </button>
        )}
        <button
          type="button"
          onClick={() => openExecutionMonitorTab()}
          className="flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] text-fg transition-colors hover:bg-hover"
        >
          <Activity size={14} className="text-muted" />
          <span className="flex-1 text-left">{t('Execution Monitor', '智能体监控')}</span>
          {executionAttention > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-warn">
              <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
              {executionAttention}
            </span>
          )}
        </button>
        <button
          type="button"
          disabled={!activeChat?.projectId}
          title={activeChat?.projectId ? t('Open project memory for current project', '打开当前工作区项目记忆') : t('Open a project chat to manage project memory', '请先打开某个工作区的对话')}
          onClick={() => {
            if (activeChat?.projectId) {
              useStore.setState({ settingsOpen: null })
              setMemoryChatId(activeChat.id)
            }
          }}
          className="flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] text-fg transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
        >
          <BookOpen size={14} className="text-muted" />
          <span className="flex-1 text-left">{t('Project Memory', '项目记忆')}</span>
        </button>
        <button
          type="button"
          onClick={() => useStore.setState({ settingsOpen: 'customize' })}
          className="flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] text-fg transition-colors hover:bg-hover"
        >
          <Blocks size={14} className="text-muted" />
          <span className="flex-1 text-left">{t('Customize', '自定义与扩展')}</span>
        </button>
      </div>

      <div className="flex h-8 shrink-0 items-center pl-4 pr-2">
        <span className="flex-1 text-[12px] text-subtle">{t('Projects', '工作区')}</span>
        <IconButton label={t('Add project', '添加工作区')} onClick={() => void addProject()}>
          <FolderPlus size={14} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {visibleProjects.map((project) => (
          <ProjectGroup key={project.id} project={project} chats={byProject.get(project.id) ?? []} activeId={activeId} now={now} />
        ))}

        {recents.length > 0 && (
          <div className="mb-3">
            <div className="flex h-[30px] items-center gap-1.5 pl-1.5 text-[13px] text-fg">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted">
                <FolderOpen size={13.5} />
              </span>
              <span className="min-w-0 flex-1 truncate">{t('No project', '未关联工作区')}</span>
            </div>
            <ChatList chats={recents} activeId={activeId} now={now} />
          </div>
        )}

        {filtering && visibleProjects.length === 0 && recents.length === 0 && (
          <div className="px-2 py-6 text-center text-[12px] text-subtle">{t('No chats match.', '没有匹配的对话。')}</div>
        )}
        {!filtering && projects.length === 0 && recents.length === 0 && (
          <div className="px-2 py-6 text-center text-[12px] leading-relaxed text-subtle">
            {t('Chats will appear here, grouped by project.', '对话将按工作区归类显示在这里。')}
          </div>
        )}
      </div>

      <div className="flex h-12 shrink-0 items-center gap-2.5 border-t border-line pl-3 pr-2">
        <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-elev text-[11.5px] font-semibold uppercase text-accent">
          {userName === 'home' ? 'O' : userName.slice(0, 1) || 'O'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-medium text-fg">
            {userName === 'home' ? t('Local workspace', '本地工作区') : userName || 'OmniHarness'}
          </div>
          <div className="truncate text-[10.5px] text-subtle">OmniHarness</div>
        </div>
        <IconButton label={t('Settings', '设置')} onClick={() => useStore.setState({ settingsOpen: 'general' })}>
          <SettingsIcon size={15} />
        </IconButton>
      </div>
    </div>
  )
}
