import { AlertTriangle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLocale } from '../lib/i18n'
import { runtimeDisplayName } from '../lib/runtimeValidation'
import { useStore } from '../store'
import { Button, Modal } from './ui'

export function RuntimeSwitchConfirmModal(): ReactNode {
  const modal = useStore((s) => s.runtimeSwitchConfirmModal)
  const cancel = useStore((s) => s.cancelRuntimeSwitchModal)
  const confirm = useStore((s) => s.confirmRuntimeSwitchModal)
  const locale = useLocale()
  const zh = locale === 'zh-CN'

  if (!modal) return null

  const fromName = runtimeDisplayName(modal.fromRuntime)
  const toName = runtimeDisplayName(modal.toRuntime)

  return (
    <Modal
      onClose={cancel}
      className="w-[min(460px,calc(100vw-32px))] p-5 text-[13px] text-fg"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="runtime-switch-title"
        aria-describedby="runtime-switch-body"
        data-runtime-switch-confirm-modal="true"
        className="space-y-3.5"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-warn/35 bg-warn/12 text-warn">
            <AlertTriangle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="runtime-switch-title" className="text-[15px] font-semibold leading-snug text-fg">
              {zh ? '确认切换运行环境' : 'Confirm runtime switch'}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {fromName} → {toName}
            </p>
          </div>
          <button
            type="button"
            aria-label={zh ? '关闭' : 'Close'}
            onClick={cancel}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg"
          >
            <X size={15} />
          </button>
        </div>

        <div id="runtime-switch-body" className="space-y-2 text-[12.5px] leading-relaxed text-fg">
          <p className="rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 text-warn">
            {zh
              ? '切换运行环境将使当前尚未执行的批准失效。方案内容和审批历史将保留，继续执行前需要重新批准。'
              : 'Switching runtimes will revoke the current unused approval. Your proposal and approval history will be preserved. Approval will be required again before execution.'}
          </p>
          <p className="text-muted">
            {zh
              ? '即使稍后切回同一运行环境、模型和工作区，旧批准也不会自动恢复。'
              : 'Even if you switch back to the exact same runtime, model, and workspace later, the old approval will not be restored automatically.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3.5">
          <Button
            variant="primary"
            autoFocus
            data-runtime-switch-cancel="true"
            onClick={cancel}
          >
            {zh ? '取消切换' : 'Cancel'}
          </Button>
          <Button
            variant="secondary"
            data-runtime-switch-accept="true"
            onClick={confirm}
            className="border-warn/45 text-warn hover:bg-warn/12"
          >
            {zh ? '确认切换并撤销旧批准' : 'Switch and revoke approval'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
