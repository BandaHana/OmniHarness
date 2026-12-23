import { useEffect, useState } from 'react'
import type { CoreStatus } from '@shared/pythonCore'

/** Read-only status. Process controls and the RPC transport stay in Main. */
export function PythonCoreNotice() {
  const [status, setStatus] = useState<CoreStatus | null>(null)
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = async () => {
      try {
        const current = await window.galaxy.pythonCore.status()
        if (mounted) setStatus(current)
      } catch {
        if (mounted) setStatus({ state: 'failed', error: 'Could not read Python Core status.' })
      } finally {
        if (mounted) timer = setTimeout(() => void refresh(), 2000)
      }
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [])
  if (status?.state !== 'failed') return null
  return <div role="status" className="shrink-0 border-b border-line px-3 py-2 text-xs text-danger">
    Python Core unavailable. {status.error}
  </div>
}
