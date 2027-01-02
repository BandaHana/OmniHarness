import { AlertTriangle, X } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useLocale } from '../lib/i18n'
import { getClaudeUnverifiedCopy } from '../lib/runtimeValidation'
import { cn } from '../lib/utils'
import { useStore } from '../store'
import { Button, Modal, Popover } from './ui'

export function ClaudeUnverifiedTag({
  short = false,
  className
}: {
  short?: boolean
  className?: string
}): ReactNode {
  const locale = useLocale()
  const copy = getClaudeUnverifiedCopy(locale)
  return (
    <span
      data-runtime-validation="unverified"
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded border border-warn/35 bg-warn/12 px-1.5 py-0 text-[10.5px] font-medium leading-[16px] text-warn',
        className
      )}
    >
      <AlertTriangle size={10.5} className="shrink-0" aria-hidden="true" />
      <span>{short ? copy.tagShort : copy.tagFull}</span>
    </span>
  )
}

export function ClaudePersistentStatus({ className }: { className?: string }): ReactNode {
  const locale = useLocale()
  const copy = getClaudeUnverifiedCopy(locale)
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])

  return (
    <>
      <button
        ref={anchor}
        type="button"
        data-claude-persistent-status="true"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={copy.viewDetailsLabel}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'inline-flex h-5.5 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-warn/35 bg-warn/12 px-1.5 text-[11px] font-medium text-warn transition-colors hover:bg-warn/20',
          className
        )}
      >
        <AlertTriangle size={11.5} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{copy.persistentBadge}</span>
      </button>
      <Popover
        open={open}
        onClose={close}
        anchor={anchor}
        placement="top-start"
        offset={8}
        className="w-[min(360px,calc(100vw-24px))] p-3.5 text-[12px] text-fg"
      >
        <div role="dialog" aria-label={copy.modalTitle} className="space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
            <div className="min-w-0 flex-1 font-semibold text-fg">{copy.modalTitle}</div>
            <button
              type="button"
              aria-label={copy.closeLabel}
              onClick={close}
              className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-subtle hover:bg-hover hover:text-fg"
            >
              <X size={13} />
            </button>
          </div>
          <p className="leading-relaxed text-muted">{copy.modalIntro}</p>
          <ul className="list-disc space-y-1 pl-4 leading-snug text-muted">
            {copy.modalRisks.map((risk) => (
              <li key={risk}>{risk}</li>
            ))}
          </ul>
          <p className="leading-relaxed text-muted">{copy.modalTempHint}</p>
          <p className="rounded-md border border-warn/30 bg-warn/8 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-fg">
            {copy.modalGovernanceNote}
          </p>
        </div>
      </Popover>
    </>
  )
}

export function ClaudeUnverifiedModal(): ReactNode {
  const modal = useStore((s) => s.claudeConfirmModal)
  const cancel = useStore((s) => s.cancelClaudeModal)
  const confirm = useStore((s) => s.confirmClaudeModal)
  const locale = useLocale()
  const copy = getClaudeUnverifiedCopy(locale)

  if (!modal) return null

  return (
    <Modal
      onClose={cancel}
      className="w-[min(500px,calc(100vw-32px))] p-5 text-[13px] text-fg"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="claude-unverified-title"
        aria-describedby="claude-unverified-body"
        data-claude-confirm-modal="true"
        data-confirm-reason={modal.reason}
        className="space-y-3.5"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-warn/35 bg-warn/12 text-warn">
            <AlertTriangle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="claude-unverified-title" className="text-[15px] font-semibold leading-snug text-fg">
              {copy.modalTitle}
            </h2>
            <div className="mt-1">
              <ClaudeUnverifiedTag />
            </div>
          </div>
          <button
            type="button"
            aria-label={copy.closeLabel}
            onClick={cancel}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg"
          >
            <X size={15} />
          </button>
        </div>

        <div id="claude-unverified-body" className="space-y-2.5 text-[12.5px] leading-relaxed text-fg">
          {modal.reason === 'session-resume' && (
            <p className="rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 font-medium text-warn">
              {copy.resumeNotice}
            </p>
          )}
          {modal.reason === 'handoff' && (
            <p className="rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 font-medium text-warn">
              {copy.handoffNotice}
            </p>
          )}
          <p>{copy.modalIntro}</p>
          <div>
            <p className="font-medium text-fg">{copy.modalRisksIntro}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
              {copy.modalRisks.map((risk) => (
                <li key={risk}>{risk}</li>
              ))}
            </ul>
          </div>
          <p className="text-muted">{copy.modalTempHint}</p>
          <p className="text-muted">{copy.modalAlternativeHint}</p>
          <p className="rounded-lg border border-line bg-inset px-3 py-2 text-[11.5px] leading-relaxed text-muted">
            {copy.modalGovernanceNote}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3.5">
          <Button
            variant="primary"
            autoFocus
            data-claude-confirm-cancel="true"
            onClick={cancel}
          >
            {copy.cancelLabel}
          </Button>
          <Button
            variant="secondary"
            data-claude-confirm-accept="true"
            onClick={confirm}
            className="border-warn/45 text-warn hover:bg-warn/12"
          >
            {copy.confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
