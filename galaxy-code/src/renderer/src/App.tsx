import { CircleAlert, Ellipsis, GitBranch, Laptop, PanelLeft, PanelRight, SquarePen, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { hasModelKey } from '@shared/catalog'
import type { Chat, ToolItem } from '@shared/types'
import { useT } from './lib/i18n'
import { cn } from './lib/utils'
import { useActiveChat, useStore } from './store'
import { PythonCoreNotice } from './components/PythonCoreNotice'
import { ProjectMemoryDialog } from './components/ProjectMemoryDialog'
import { ClaudeUnverifiedModal } from './components/ClaudeUnverifiedNotice'
import { RuntimeSwitchConfirmModal } from './components/RuntimeSwitchConfirmModal'
import { Composer } from './components/Composer'
import { ACCENTS, SettingsPage } from './components/Settings'
import { AttachmentPreview } from './components/AttachmentPreview'
import { Resizer, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from './components/Resizer'
import { CHAT_COLUMN_WIDTH, OverviewCard, OVERVIEW_WIDTH } from './components/SessionCard'
import { ComputerPip } from './components/ComputerPip'
import { ChatMenu } from './components/ChatMenu'
import { Sidebar } from './components/Sidebar'
import { SidePanel } from './components/SidePanel'
import { AgentTimeline, ErrorDialog, Timeline } from './components/timeline/Timeline'
import { IconButton, Skeleton } from './components/ui'

function useTheme(): void {
  const theme = useStore((s) => s.settings.theme)
  const accentId = useStore((s) => s.settings.accentColor)
  useEffect(() => {
    const accent = ACCENTS.find((entry) => entry.id === accentId)
    const root = document.documentElement
    if (!accent?.light) { root.style.removeProperty('--accent-light'); root.style.removeProperty('--accent-dark'); delete root.dataset.accent; return }
    root.style.setProperty('--accent-light', accent.light)
    root.style.setProperty('--accent-dark', accent.dark!)
    root.dataset.accent = accent.id
  }, [accentId])
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      const dark = theme === 'dark' || (theme !== 'light' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
}

function ChatHeader({ chat, sidebarOpen }: { chat: Chat | null; sidebarOpen: boolean }): ReactNode {
  // Shown as the leftmost panel tab while maximized, so the header does not repeat the title.
  const inTab = useStore((s) => s.panelOpen && s.panelMaximized && s.chatTabActive)
  const platform = useStore((s) => s.platform)
  const mainAgent = useStore((s) => s.mainAgent)
  const openAgents = useStore((s) => s.openAgents)
  const closeAgent = useStore((s) => s.closeAgent)
  const chatItems = useStore((s) => (chat ? s.items[chat.id] : undefined))
  const subagents = (chatItems ?? []).filter((item): item is ToolItem => item.kind === 'tool' && item.tool === 'agent' && !item.parentId)
  const panelOpen = useStore((s) => s.panelOpen)
  const setPanel = useStore((s) => s.setPanel)
  const newChat = useStore((s) => s.newChat)
  const project = useStore((s) => s.projects.find((p) => p.id === (chat ? chat.projectId : s.draft.projectId)))
  const newUi = useStore((s) => s.settings.newUi)
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const moreAnchor = useRef<HTMLButtonElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)

  const commit = (): void => {
    setEditing(false)
    if (chat && title.trim() && title.trim() !== chat.title) void window.galaxy.chats.update(chat.id, { title: title.trim() })
  }

  return (
    <div className={cn('relative flex h-[46px] shrink-0 items-center gap-1 pr-2', chat && 'border-b border-line/60', sidebarOpen ? 'pl-2' : platform === 'darwin' ? 'pl-[84px]' : 'pl-2')}>
      {!sidebarOpen && (
        <>
          <IconButton label={t('Show sidebar', '显示侧边栏')} onClick={() => useStore.setState({ sidebarOpen: true })}>
            <PanelLeft size={15} />
          </IconButton>
          <IconButton label={t('New chat', '新建协作对话')} onClick={() => newChat()}>
            <SquarePen size={14.5} />
          </IconButton>
        </>
      )}
      <div className="drag relative z-0 flex h-full min-w-0 flex-1 items-center gap-0.5 py-1.5">
        {chat &&
          (editing ? (
            <input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commit()
                if (event.key === 'Escape') setEditing(false)
              }}
              className="no-drag h-6 w-[320px] max-w-full rounded border border-line-strong bg-inset px-1.5 text-[13px] font-medium"
            />
          ) : (
            <button
              type="button"
              onClick={() => useStore.setState({ mainAgent: null })}
              className={cn('no-drag flex h-8 min-w-[72px] max-w-[260px] items-center gap-2 rounded-lg px-2.5 text-[13px] transition-colors', mainAgent ? 'text-muted hover:bg-hover/60 hover:text-fg' : 'bg-hover text-fg', inTab && 'hidden')}
              title={`${project ? `${project.name}${chat.worktree ? ` · ${chat.worktree.branch}` : ''}\n` : ''}${t('Double-click to rename', '双击重命名')}`}
              onDoubleClick={() => {
                setTitle(chat.title)
                setEditing(true)
              }}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-subtle" />
              <span className="min-w-0 truncate">{chat.title}</span>
              {chat.worktree ? <GitBranch size={13} className="shrink-0 text-muted" /> : project ? <Laptop size={13} className="shrink-0 text-muted" /> : null}
            </button>
          ))}
        {/* Opened subagent tabs stay until their X is pressed, whichever page is in front. */}
        {chat && !inTab && subagents.filter((agent) => openAgents.includes(agent.id)).map((agent) => (
          <div
            key={agent.id}
            className={cn('no-drag group/agenttab flex h-8 min-w-[72px] max-w-[260px] items-center gap-1 rounded-lg pl-2.5 pr-1 text-[13px] transition-colors', mainAgent === agent.id ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg')}
          >
            <button type="button" onClick={() => useStore.setState({ mainAgent: agent.id })} title={agent.title} className="flex h-full min-w-0 flex-1 items-center gap-2">
              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full bg-subtle', agent.status === 'running' && 'animate-pulse')} />
              <span className="min-w-0 truncate">{agent.title}</span>
            </button>
            <button type="button" aria-label="Close subagent tab" title="Close" onClick={() => closeAgent(agent.id)} className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"><X size={12} /></button>
          </div>
        ))}
      </div>
      {chat && (
        <>
          <IconButton ref={moreAnchor} label={t('More', '更多')} active={moreOpen} className="no-drag shrink-0" onClick={() => setMoreOpen(!moreOpen)}>
            <Ellipsis size={15} />
          </IconButton>
          <ChatMenu chat={chat} anchor={moreAnchor} open={moreOpen} onClose={() => setMoreOpen(false)} onRename={() => { setTitle(chat.title); setEditing(true) }} />
        </>
      )}
      {/* New UI: while the panel is open, its own tab strip holds this button at the same spot on the right edge. */}
      {!(newUi && panelOpen) && (
        <IconButton label={panelOpen ? t('Hide side panel', '收起右侧面板') : t('Show side panel', '展开右侧面板')} active={panelOpen} onClick={() => setPanel(!panelOpen)}>
          <PanelRight size={15} />
        </IconButton>
      )}
    </div>
  )
}

function Welcome(): ReactNode {
  const secrets = useStore((s) => s.secrets)
  const settings = useStore((s) => s.settings)
  const draft = useStore((s) => s.draft)
  const models = useStore((s) => s.models)
  const project = useStore((s) => s.projects.find((p) => p.id === s.draft.projectId))
  const t = useT()
  const model = models.find((m) => m.key === draft.modelKey)
  const needsKey = model?.subscription === 'Default' && !hasModelKey(secrets, settings, model.id)
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center pb-[8vh]">
      <div className="mx-auto mb-5 w-full max-w-[780px] px-6">
        {project && (
          <div className="mb-1 text-[12px] text-subtle">{project.name}</div>
        )}
        <h1 className="m-0 text-[22px] font-semibold tracking-[-0.025em] text-fg">
          {t('Start a task', '开始一个新任务')}
        </h1>
      </div>
      <Composer centered />
      <div className="mx-auto mt-3 h-8 w-full max-w-[780px] px-6">
        {needsKey && (
          <button
            type="button"
            onClick={() => useStore.setState({ settingsOpen: 'providers' })}
            className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg border border-warn/20 bg-warn/6 px-3 text-left text-[12.5px] text-fg transition-colors hover:bg-warn/10"
          >
            <CircleAlert size={13.5} className="shrink-0 text-warn" />
            <span className="min-w-0 flex-1 truncate">
              {t(
                `${model?.name} runs on OpenRouter. Add an API key, or pick a model from a connected AI account.`,
                `${model?.name} 通过 OpenRouter 运行。请添加 API Key，或选择已连接账号的模型。`
              )}
            </span>
            <span className="shrink-0 text-[12px] text-muted">{t('Open settings', '打开设置')}</span>
          </button>
        )}
      </div>
    </div>
  )
}

const EMPTY_ITEMS: never[] = []
const MIN_PANEL_WIDTH = 360

/** Closes the error dialog and hands the error to the agent in the current chat. */
function fixWithAgent(message: string, close: () => void): void {
  close()
  void useStore.getState().send(`I hit this error. Please investigate and fix it:\n\n${message}`, [])
}

export function App(): ReactNode {
  const ready = useStore((s) => s.ready)
  const init = useStore((s) => s.init)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const panelOpen = useStore((s) => s.panelOpen)
  const maximized = useStore((s) => s.panelOpen && s.panelMaximized)
  const chatTab = useStore((s) => s.chatTabActive) && maximized
  const settingsOpen = useStore((s) => s.settingsOpen)
  const attachmentPreview = useStore((s) => s.attachmentPreview)
  const toast = useStore((s) => s.toast)
  const gitError = useStore((s) => s.gitError)
  const appError = useStore((s) => s.appError)
  const updateSettings = useStore((s) => s.updateSettings)
  const newUi = useStore((s) => s.settings.newUi)
  const savedSidebar = useStore((s) => s.settings.sidebarWidth)
  const savedPanel = useStore((s) => s.settings.panelWidth)
  const chat = useActiveChat()
  const memoryChatId = useStore((s) => s.memoryChatId)
  const setMemoryChatId = useStore((s) => s.setMemoryChatId)
  const overviewOpen = useStore((s) => s.overviewOpen) && !!chat
  const items = useStore((s) => (s.activeChatId ? s.items[s.activeChatId] : undefined))
  const mainAgent = useStore((s) => s.mainAgent)
  const project = useStore((s) => s.projects.find((p) => p.id === (chat ? chat.projectId : s.draft.projectId)))
  const t = useT()
  const memoryProject = chat?.projectId && memoryChatId === chat.id ? project ?? null : null
  const [sidebarWidth, setSidebarWidth] = useState(272)
  const [panelWidth, setPanelWidth] = useState(560)
  const [resizing, setResizing] = useState<'sidebar' | 'panel' | null>(null)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  useTheme()

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    let frame = 0
    const resize = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setViewport({ width: window.innerWidth, height: window.innerHeight }))
    }
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize) }
  }, [])

  const availablePanelWidth = viewport.width - (sidebarOpen ? sidebarWidth : 0) - 420
  useEffect(() => {
    // Only a lack of width closes the panel; a short window keeps it open.
    if (panelOpen && availablePanelWidth < MIN_PANEL_WIDTH) useStore.getState().setPanel(false)
  }, [panelOpen, availablePanelWidth])

  useEffect(() => {
    if (savedSidebar) setSidebarWidth(savedSidebar)
    if (savedPanel) setPanelWidth(savedPanel)
  }, [savedSidebar, savedPanel])

  // Reading a chat clears its unread mark, including when the window regains focus.
  useEffect(() => {
    const onFocus = (): void => {
      const state = useStore.getState()
      void state.refreshAccounts()
      const id = state.activeChatId
      if (id && state.chats[id]?.unread) void window.galaxy.chats.markRead(id)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const maxPanel = useCallback(() => Math.max(MIN_PANEL_WIDTH, availablePanelWidth), [availablePanelWidth])
  const panelSpace = panelOpen ? Math.min(panelWidth, maxPanel()) : 0
  // The chat keeps its width and only slides left, so the card needs that much room beside the column.
  const besideColumn = viewport.width - (sidebarOpen ? sidebarWidth : 0) - panelSpace - CHAT_COLUMN_WIDTH
  const overviewDocked = overviewOpen && besideColumn >= OVERVIEW_WIDTH
  const roomForOverview = besideColumn >= OVERVIEW_WIDTH
  // The overview is always shown beside the chat, and only where there is room for it; otherwise it stays hidden.
  useEffect(() => {
    if (!chat) return
    useStore.setState({ overviewOpen: roomForOverview })
  }, [chat?.id, roomForOverview])
  const chatShift = overviewDocked ? Math.max(0, OVERVIEW_WIDTH - besideColumn / 2) : 0

  useEffect(() => {
    if (memoryChatId && (!chat?.projectId || memoryChatId !== chat.id || settingsOpen)) {
      setMemoryChatId(null)
    }
  }, [memoryChatId, chat?.id, chat?.projectId, settingsOpen, setMemoryChatId])

  if (!ready) {
    return (
      <div className="drag flex h-full bg-bg" aria-busy="true">
        <div className="hidden w-[272px] shrink-0 flex-col border-r border-line bg-sidebar p-3 sm:flex">
          <div className="mb-4 flex h-[30px] items-center justify-between gap-2 pl-[68px]">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-5 w-5 rounded-md" />
          </div>
          <div className="space-y-1.5 pb-4">
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-full rounded-lg" />
          </div>
          <Skeleton className="mb-2 h-3.5 w-14" />
          <div className="space-y-1.5">
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-[88%] rounded-lg" />
            <Skeleton className="h-7 w-[92%] rounded-lg" />
            <Skeleton className="h-7 w-[76%] rounded-lg" />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col bg-bg">
          <div className="flex h-[46px] shrink-0 items-center justify-between px-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-6 w-6 rounded-md" />
          </div>
          <div className="flex flex-1 flex-col justify-center pb-[8vh]">
            <div className="mx-auto w-full max-w-[780px] px-6">
              <Skeleton className="mb-5 h-7 w-44" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <div className="mt-3 h-8" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  const root = chat?.worktree?.path ?? project?.path ?? null

  return (
    <div className="app-shell relative flex h-full text-fg" data-new-ui={newUi || undefined}>
      <aside aria-hidden={!sidebarOpen} inert={!sidebarOpen} className={cn('sidebar-surface animated-pane relative shrink-0 overflow-hidden', resizing === 'sidebar' && 'pane-resizing', settingsOpen && 'invisible')} style={{ width: sidebarOpen ? sidebarWidth : 0, opacity: sidebarOpen ? 1 : 0, pointerEvents: sidebarOpen ? 'auto' : 'none' }}>
        <div className="animated-pane-content absolute inset-y-0 left-0" style={{ width: sidebarWidth, transform: sidebarOpen ? 'translateX(0)' : 'translateX(-16px)' }}>
          <Sidebar />
        </div>
      </aside>
      {sidebarOpen && !settingsOpen && <Resizer gutter={sidebarWidth} width={sidebarWidth} min={SIDEBAR_MIN_WIDTH} max={SIDEBAR_MAX_WIDTH} direction={1} onChange={setSidebarWidth} onStart={() => setResizing('sidebar')} onEnd={() => setResizing(null)} onCommit={(width) => void updateSettings({ sidebarWidth: Math.round(width) })} />}
      <div className={cn('workspace-surface flex min-w-0 flex-1 overflow-hidden', settingsOpen && 'invisible')}>
        <main style={chatTab ? { left: sidebarOpen ? sidebarWidth : 0 } : undefined} className={cn('chat-surface flex min-w-[380px] flex-1 flex-col overflow-hidden', maximized && !chatTab && 'hidden', chatTab && 'absolute bottom-0 right-0 top-[46px] z-10', !newUi && (sidebarOpen || panelOpen) && 'm-1.5 rounded-xl shadow-[0_0_0_1px_var(--border)]')}>
          <ChatHeader chat={chat} sidebarOpen={sidebarOpen} />
          <PythonCoreNotice />
          {chat ? (
            <div className="flex min-h-0 flex-1 flex-col" style={{ '--chat-shift': `${chatShift}px` } as CSSProperties}>
              {mainAgent ? <AgentTimeline chatId={chat.id} agentId={mainAgent} root={root} /> : <>
                <Timeline chat={chat} items={items ?? EMPTY_ITEMS} root={root} />
                <Composer />
              </>}
            </div>
          ) : (
            <Welcome />
          )}
        </main>
        <aside aria-hidden={!panelOpen} inert={!panelOpen} className={cn('animated-pane relative shrink-0 overflow-hidden', resizing === 'panel' && 'pane-resizing', maximized && 'flex-1')} style={{ width: maximized ? undefined : panelOpen ? Math.min(panelWidth, maxPanel()) : 0, opacity: panelOpen ? 1 : 0, pointerEvents: panelOpen ? 'auto' : 'none' }}>
          <Resizer width={Math.min(panelWidth, maxPanel())} min={MIN_PANEL_WIDTH} max={maxPanel()} direction={-1} onChange={setPanelWidth} onStart={() => setResizing('panel')} onEnd={() => setResizing(null)} onCollapse={() => { setResizing(null); useStore.getState().setPanel(false) }} onExpand={() => { setResizing(null); if (useStore.getState().panelTabs.length) useStore.setState({ panelOpen: true }) }} onCommit={(width) => void updateSettings({ panelWidth: Math.round(width) })} />
          <div className={cn('animated-pane-content absolute overflow-hidden', newUi ? 'inset-0 border-l border-line' : 'inset-y-1.5 left-px right-1.5 rounded-xl shadow-[inset_0_0_0_1px_var(--border)]')} style={{ transform: panelOpen ? 'translateX(0)' : 'translateX(16px)' }}>
            <SidePanel root={root} covered={settingsOpen !== null || attachmentPreview !== null || !panelOpen} />
          </div>
        </aside>
      </div>
      <SettingsPage />
      <ClaudeUnverifiedModal />
      <RuntimeSwitchConfirmModal />
      {memoryChatId && !settingsOpen && chat?.projectId && memoryChatId === chat.id && (
        <ProjectMemoryDialog
          key={`${chat.projectId}:${memoryChatId}`}
          chatId={memoryChatId}
          projectName={memoryProject?.name ?? null}
          close={() => setMemoryChatId(null)}
        />
      )}
      {gitError && <ErrorDialog title={t('Instant commit failed', '即时提交失败')} message={gitError} onClose={() => useStore.setState({ gitError: null })} onFix={() => fixWithAgent(gitError, () => useStore.setState({ gitError: null }))} />}
      {appError && <ErrorDialog title={t('Error', '错误')} message={appError} onClose={() => useStore.setState({ appError: null })} onFix={() => fixWithAgent(appError, () => useStore.setState({ appError: null }))} />}
      {attachmentPreview && <AttachmentPreview key={attachmentPreview.id} file={attachmentPreview} />}
      {chat && overviewOpen && !settingsOpen && <OverviewCard chat={chat} right={panelSpace + 14} docked={overviewDocked} />}
      {chat && !settingsOpen && <ComputerPip right={panelSpace + 14} overview={overviewOpen} />}
      {toast && (
        <div
          key={toast.id}
          className={cn(
            'pop-in pointer-events-none fixed bottom-5 left-5 z-[60] max-w-[420px] rounded-lg bg-elev px-3.5 py-2.5 text-[12.5px] shadow-pop',
            toast.tone === 'error' ? 'text-danger' : 'text-fg'
          )}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}
