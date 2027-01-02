import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { PLAN_ARTIFACT } from '@shared/artifacts'
import { commitEditChanges, inspectEditTarget, readEditTarget } from '../../tools/editPaths'
import { normalizeProposalContent } from './proposalModel'

export function planDraftPath(chatId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(chatId)) throw new Error('Invalid plan chat identity.')
  return join(homedir(), '.galaxy', chatId, 'artifacts', PLAN_ARTIFACT)
}

export function assertPlanPath(chatId: string, path: string): void {
  if (typeof path !== 'string' || resolve(path) !== resolve(planDraftPath(chatId))) {
    throw new Error('The plan must belong to this chat.')
  }
}

/** The draft is mutable. Only the complete, valid UTF-8 text is captured in the immutable record. */
export async function readPlanDraft(chatId: string): Promise<string | null> {
  const path = planDraftPath(chatId)
  let stat
  try {
    stat = await lstat(path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  const expected = join(await realpath(homedir()), '.galaxy', chatId, 'artifacts', PLAN_ARTIFACT)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 5 * 1024 * 1024 ||
      await realpath(path) !== expected || dirname(expected) !== await realpath(dirname(path))) {
    throw new Error('Plan draft must be a regular text file no larger than 5 MiB.')
  }
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size) {
      throw new Error('Plan draft changed while being opened.')
    }
    const bytes = Buffer.alloc(opened.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    const after = await handle.stat()
    const current = await lstat(path)
    if (offset !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs ||
        after.ctimeMs !== opened.ctimeMs || current.ino !== opened.ino || current.dev !== opened.dev) {
      throw new Error('Plan draft changed during review.')
    }
    return normalizeProposalContent(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, offset)))
  } finally {
    await handle.close()
  }
}

export async function saveExternalPlanDraft(chatId: string, content: string, signal: AbortSignal): Promise<void> {
  if (!content.trim() || Buffer.byteLength(content) > 256 * 1024) throw new Error('The plan must be nonempty Markdown up to 256 KiB.')
  const path = planDraftPath(chatId)
  const target = await inspectEditTarget(path, dirname(path))
  await commitEditChanges([{ target, content: normalizeProposalContent(content) }], () => signal.throwIfAborted())
}

/** Create a new draft only in a fresh chat. Existing drafts and links are never replaced. */
export async function createHandoffDraft(chatId: string, content: string): Promise<() => Promise<void>> {
  const { mkdir, unlink } = await import('node:fs/promises')
  const path = planDraftPath(chatId)
  const home = await realpath(homedir())
  let parent = home
  for (const part of ['.galaxy', chatId, 'artifacts']) {
    parent = join(parent, part)
    await mkdir(parent).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error })
    const info = await lstat(parent)
    if (!info.isDirectory() || info.isSymbolicLink() || await realpath(parent) !== parent) throw new Error('交接草稿目录不可用。')
  }
  const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)
  try { await handle.writeFile(content, 'utf8') } finally { await handle.close() }
  const identity = await lstat(path)
  return async () => {
    const current = await lstat(path).catch(() => null)
    if (current?.isFile() && current.ino === identity.ino && current.dev === identity.dev) await unlink(path)
  }
}

/** Replace only the exact reviewed draft when changing a handoff's permission. */
export async function replaceReviewedDraft(chatId: string, expected: string, content: string): Promise<void> {
  const path = planDraftPath(chatId)
  const target = await inspectEditTarget(path, dirname(path))
  const before = await readEditTarget(target)
  if (before === null || normalizeProposalContent(before) !== expected) throw new Error('Plan draft changed. Review the new version first.')
  await commitEditChanges([{ target, content }], () => {})
}
