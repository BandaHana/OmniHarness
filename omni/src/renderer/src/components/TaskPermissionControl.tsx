import { useState, type ReactNode } from 'react'
import type { TaskPermission } from '@shared/proposals'
import { useZhFirstT } from '../lib/i18n'

export function permissionName(permission: TaskPermission | null | undefined, zh: boolean): string {
  if (permission === 'read-only') return zh ? '只读' : 'Read only'
  if (permission === 'controlled-edit') return zh ? '受控编辑' : 'Controlled edit'
  return zh ? '未确认' : 'Unconfirmed'
}

export function TaskPermissionInfo({ permission, unconfirmed = false }: {
  permission: TaskPermission | null | undefined
  unconfirmed?: boolean
}): ReactNode {
  const tz = useZhFirstT()
  const confirmed = !unconfirmed && !!permission
  return (
    <div className="space-y-1.5 text-[12px] text-muted">
      <div className="font-medium text-fg">{tz('任务权限', 'Task permission')} · {confirmed ? tz(permissionName(permission, true), permissionName(permission, false)) : tz('未确认', 'Unconfirmed')}</div>
      {confirmed ? <>
        <div>{tz('允许', 'Allowed')} · {permission === 'read-only'
          ? tz('读取授权工作区内的文件', 'Read files in the authorized workspace')
          : tz('读取文件、按审批机制修改授权工作区内的文件', 'Read files and edit authorized workspace files subject to approval')}</div>
        <div>{tz('禁止', 'Prohibited')} · {permission === 'read-only'
          ? tz('编辑、创建、删除文件，执行 Shell 命令，访问工作区之外', 'Edit, create or delete files, run shell commands, or access outside the workspace')
          : tz('额外的 Shell 权限、访问工作区之外', 'Additional shell access or access outside the workspace')}</div>
      </> : <div className="text-warn">{tz('请修订并重新审阅权限后批准。', 'Revise and review the permission before approval.')}</div>}
    </div>
  )
}

export function TaskPermissionRevision({ permission, unconfirmed = false, disabled, onRevise }: {
  permission: TaskPermission
  unconfirmed?: boolean
  disabled: boolean
  onRevise: (permission: TaskPermission) => void
}): ReactNode {
  const tz = useZhFirstT()
  const [choice, setChoice] = useState<TaskPermission>(permission)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={tz('修订任务权限', 'Revise task permission')} value={choice} disabled={disabled}
        onChange={(event) => setChoice(event.target.value as TaskPermission)}
        className="rounded-md border border-line bg-elev px-2 py-1 text-[12px] text-fg">
        <option value="read-only">{tz('只读', 'Read only')}</option>
        <option value="controlled-edit">{tz('受控编辑', 'Controlled edit')}</option>
      </select>
      <button type="button" disabled={disabled || (!unconfirmed && choice === permission)}
        onClick={() => onRevise(choice)}
        className="rounded-md border border-line px-2 py-1 text-[12px] text-fg disabled:opacity-45">
        {tz('生成新版本并重新审阅', 'Create new version for review')}
      </button>
    </div>
  )
}
