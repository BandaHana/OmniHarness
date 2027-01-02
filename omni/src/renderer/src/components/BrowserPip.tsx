import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useStore } from '../store'
import { IconButton } from './ui'

interface BrowserPipTab {
  id: string
  title: string
}

const PIP_WIDTH = 320
/** The picture area is a fixed size, and a tab of any shape fits inside it. */
const PIP_HEIGHT = 200
const FIRST_FRAME_TIMEOUT_MS = 5000
/** Below the chat header, when there is no overview card to sit under. */
const PIP_TOP = 56
/** The space between the overview card and the live view. */
const PIP_GAP = 10
/** How much of the live view stays in the window however far it is dragged. */
const PIP_GRAB = 48
/** How many other tabs show as cards behind the picture, the most recent nearest. */
const MAX_BEHIND = 4
/** How often a browser tab's picture refreshes. */
const BROWSER_FRAME_MS = 600
const SWITCH_MS = 220

/** The tab's picture scaled to fit the fixed picture area, keeping its shape. */
function fitted(width: number, height: number): { width: number; height: number } {
  const ratio = width > 0 && height > 0 ? width / height : PIP_WIDTH / PIP_HEIGHT
  return ratio >= PIP_WIDTH / PIP_HEIGHT
    ? { width: PIP_WIDTH, height: PIP_WIDTH / ratio }
    : { width: PIP_HEIGHT * ratio, height: PIP_HEIGHT }
}

function tabTitle(entry: BrowserPipTab): string {
  return entry.title ? `Browser: ${entry.title}` : 'Browser'
}

/** The picture of one background browser tab. It comes up out of the stack each time the tab it shows changes. */
function LiveBrowserTab({ target, frame, onClose, onDrag }: {
  target: BrowserPipTab
  frame: string | undefined
  onClose: () => void
  onDrag: (event: ReactPointerEvent<HTMLDivElement>) => void
}): ReactNode {
  const card = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const size = fitted(natural?.width ?? 16, natural?.height ?? 10)
  const waiting = frame === undefined

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    card.current?.animate(
      [{ opacity: 0.4, transform: 'translateY(-14px) scale(.96)' }, { opacity: 1, transform: 'none' }],
      { duration: SWITCH_MS, easing: 'cubic-bezier(.22,1,.36,1)' }
    )
  }, [])

  useEffect(() => {
    setFailed(false)
    if (!waiting) return
    const timeout = setTimeout(() => setFailed(true), FIRST_FRAME_TIMEOUT_MS)
    return () => clearTimeout(timeout)
  }, [waiting])

  const title = tabTitle(target)
  return (
    <div ref={card} className="group/pip relative overflow-hidden rounded-lg bg-elev shadow-pop" style={{ width: Math.round(size.width) }}>
      {/* Only the picture shows: it drags the card, and the close button comes up on hover. */}
      <div onPointerDown={onDrag} title={title} className="absolute inset-0 z-10 cursor-move select-none" />
      <div className="absolute right-1 top-1 z-20 rounded-md bg-elev/90 opacity-0 transition-opacity group-hover/pip:opacity-100">
        <IconButton label="Close live view" size="sm" onClick={onClose}><X size={13} /></IconButton>
      </div>
      {failed
        ? <div className="px-3 py-3 text-[12px] text-muted">The live view is not available for this tab.</div>
        : (
          <div className="relative overflow-hidden" style={size}>
            {frame && (
              <img
                src={frame}
                alt=""
                className="block h-full w-full"
                onLoad={(event) => {
                  const { naturalWidth: width, naturalHeight: height } = event.currentTarget
                  if (width && height && (width !== natural?.width || height !== natural?.height)) {
                    setNatural({ width, height })
                  }
                }}
              />
            )}
          </div>
        )}
    </div>
  )
}

/** Shows the background browser tabs the open chat's agent is driving as a picture-in-picture stack. */
export function BrowserPip({ right, overview }: { right: number; overview: boolean }): ReactNode {
  // It sits under the overview card in the top right corner, or under the header without one, until the user drags it.
  const [anchorTop, setAnchorTop] = useState(PIP_TOP)
  const [dragged, setDragged] = useState<{ right: number; top: number } | null>(null)
  useEffect(() => {
    const card = overview ? document.querySelector<HTMLElement>('[data-overview-card]') : null
    if (!card) { setAnchorTop(PIP_TOP); return }
    const measure = (): void => setAnchorTop(Math.round(card.getBoundingClientRect().bottom + PIP_GAP))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(card)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [overview])
  const place = dragged ?? { right, top: anchorTop }
  // The live view is for watching the agent work, so it goes away when the turn ends.
  const working = useStore((s) => {
    const status = s.activeChatId ? s.chats[s.activeChatId]?.status : undefined
    return status === 'running' || status === 'awaiting'
  })
  // Tabs the agent is browsing in, while the side panel does not show them.
  const browserKey = useStore((s) => Object.entries(s.browserStates)
    .filter(([tabId, state]) => tabId.startsWith('browser_') && state.agentActive && !(s.panelOpen && s.panelTab === tabId))
    .map(([tabId, state]) => `${tabId}\u0000${state.title || state.url || 'Browser'}`).join('\u0001'))
  const tabs = useMemo<BrowserPipTab[]>(() => {
    if (!browserKey) return []
    return browserKey.split('\u0001').map((entry) => {
      const [id, title] = entry.split('\u0000')
      return { id, title }
    })
  }, [browserKey])
  const [closed, setClosed] = useState<string[]>([])
  const [chosen, setChosen] = useState<{ id: string; latest: string } | null>(null)
  const frames = useRef(new Map<string, string>())
  const [, redraw] = useState(0)

  const open = !working ? [] : tabs.filter(({ id }) => !closed.includes(id))
  const latest = open[open.length - 1]
  const front = latest && ((chosen?.latest === latest.id && open.find(({ id }) => id === chosen.id)) || latest)
  const behind = front ? open.filter(({ id }) => id !== front.id).slice(-MAX_BEHIND) : []
  const shown = (front ? [...behind, front] : []).map(({ id }) => id).sort().join(',')

  useEffect(() => {
    if (tabs.length === 0) setClosed([])
  }, [tabs.length])

  // Poll the front background browser tab's viewport frame.
  const frontId = front?.id
  useEffect(() => {
    if (!frontId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async (): Promise<void> => {
      const frame = await window.galaxy.browser.frame(frontId).catch(() => null)
      if (stopped) return
      if (frame) {
        frames.current.set(frontId, frame)
        redraw((count) => count + 1)
      }
      timer = setTimeout(() => void tick(), BROWSER_FRAME_MS)
    }
    void tick()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
    }
  }, [frontId])

  useEffect(() => {
    const ids = new Set(shown ? shown.split(',') : [])
    for (const id of frames.current.keys()) {
      if (!ids.has(id)) frames.current.delete(id)
    }
  }, [shown])

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    const start = { x: event.clientX, y: event.clientY, ...place }
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    // Kept inside the window, so it can always be grabbed again.
    const move = (next: PointerEvent): void => setDragged({
      right: Math.min(Math.max(0, start.right + start.x - next.clientX), window.innerWidth - PIP_GRAB),
      top: Math.min(Math.max(0, start.top + next.clientY - start.y), window.innerHeight - PIP_GRAB)
    })
    const end = (): void => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  if (!working || !latest || !front) return null
  return (
    <div className="pop-in fixed z-[55] w-max" style={{ right: place.right, top: place.top }}>
      {behind.map((entry, index) => (
        <button
          key={entry.id}
          type="button"
          title={`Show ${tabTitle(entry)}`}
          onClick={() => setChosen({ id: entry.id, latest: latest.id })}
          className="relative -mb-2 block h-8 overflow-hidden rounded-t-lg bg-elev shadow-pop transition-opacity hover:opacity-90"
          style={{ width: `calc(100% - ${(behind.length - index) * 16}px)`, marginInline: 'auto' }}
        >
          {/* The top edge of the tab's latest picture. */}
          {frames.current.get(entry.id) && <img src={frames.current.get(entry.id)} alt="" className="block h-full w-full object-cover object-top" />}
        </button>
      ))}
      <LiveBrowserTab
        key={front.id}
        target={front}
        frame={frames.current.get(front.id)}
        onDrag={startDrag}
        onClose={() => setClosed([...closed, front.id])}
      />
    </div>
  )
}
