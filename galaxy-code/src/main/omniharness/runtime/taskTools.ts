import type { ToolDef } from '../../tools'
import { readTool, listTool, editTool } from '../../tools/fs'
import { captureReadBoundary, readRestrictedText, verifyReadBoundary } from './restrictedRead'
import { listDirectory, safePath } from './restrictedTaskFiles'
import type { TaskPermission } from '@shared/proposals'
import { str } from '../../tools/types'

/** The governed catalog contains only host-owned, workspace-bound file operations. */
export async function governedNativeTools(cwd: string, permission: TaskPermission): Promise<ToolDef[]> {
  const boundary = await captureReadBoundary(cwd)
  const read: ToolDef = {
    ...readTool, prepare: undefined, approval: undefined,
    async execute(input) {
      const path = str(input, 'path', true)
      safePath(boundary.root, path)
      const text = await readRestrictedText(boundary, path)
      const offset = typeof input.offset === 'number' && Number.isSafeInteger(input.offset) ? Math.max(1, input.offset) : 1
      const limit = typeof input.limit === 'number' && Number.isSafeInteger(input.limit) ? Math.max(0, input.limit) : undefined
      const lines = text.split('\n').slice(offset - 1, limit === undefined ? undefined : offset - 1 + limit)
      return { text: lines.map((line, index) => `${offset + index}\t${line}`).join('\n') }
    }
  }
  const list: ToolDef = {
    ...listTool, prepare: undefined, approval: undefined,
    async execute(input) {
      await verifyReadBoundary(boundary)
      const text = await listDirectory(boundary.root, str(input, 'path') ?? '.')
      await verifyReadBoundary(boundary)
      return { text }
    }
  }
  return [read, list, ...(permission === 'controlled-edit' ? [editTool] : [])]
}
