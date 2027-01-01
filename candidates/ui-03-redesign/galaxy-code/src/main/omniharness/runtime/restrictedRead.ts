import { constants, type BigIntStats } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'

const MAX_BYTES = 5 * 1024 * 1024

export interface ReadBoundary {
  readonly root: string
  readonly device: string
  readonly inode: string
}

export const restrictedReadSupported = process.platform !== 'win32' &&
  typeof constants.O_NOFOLLOW === 'number' && constants.O_NOFOLLOW !== 0

function deny(): never {
  throw new Error('Restricted ACP read denied: file is not a verified regular file inside the bound worktree.')
}

function sameObject(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino
}

export async function captureReadBoundary(path: string): Promise<ReadBoundary> {
  const root = await realpath(path)
  const stat = await lstat(root, { bigint: true })
  if (!stat.isDirectory()) deny()
  return Object.freeze({ root, device: String(stat.dev), inode: String(stat.ino) })
}

export async function verifyReadBoundary(boundary: ReadBoundary): Promise<void> {
  const stat = await lstat(boundary.root, { bigint: true })
  if (!stat.isDirectory() || await realpath(boundary.root) !== boundary.root ||
      String(stat.dev) !== boundary.device || String(stat.ino) !== boundary.inode) deny()
}

function targetPath(boundary: ReadBoundary, input: unknown): string {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) deny()
  // POSIX only until Windows handle/reparse-point checks are verified. Reject foreign path syntax.
  if (input.includes('\\') || win32.isAbsolute(input) && !isAbsolute(input) || /^[a-z]:/i.test(input)) deny()
  if (input.split('/').some((part) => part === '..' || part.toLowerCase() === '.git')) deny()
  const target = resolve(boundary.root, input)
  const tail = relative(boundary.root, target)
  if (!tail || tail === '..' || tail.startsWith('..' + sep) || isAbsolute(tail)) deny()
  return target
}

/** Check each component and its identity. Symlinks, hard links, Git metadata and mounts are denied. */
async function inspect(boundary: ReadBoundary, target: string): Promise<BigIntStats[]> {
  await verifyReadBoundary(boundary)
  const parts = relative(boundary.root, target).split(sep)
  const chain: BigIntStats[] = []
  let path = boundary.root
  for (let i = 0; i < parts.length; i++) {
    path = join(path, parts[i])
    const stat = await lstat(path, { bigint: true })
    const last = i === parts.length - 1
    if (String(stat.dev) !== boundary.device || (last ? !stat.isFile() || stat.nlink !== 1n : !stat.isDirectory())) deny()
    chain.push(stat)
  }
  if (await realpath(target) !== target) deny()
  return chain
}

/**
 * Read through the verified open descriptor. Recheck identities before and after reading.
 * Node does not expose portable descriptor-relative openat traversal. This blocks observed
 * substitutions but is not a race-proof filesystem sandbox against a same-user process.
 */
export async function readRestrictedText(boundary: ReadBoundary, input: unknown): Promise<string> {
  if (!restrictedReadSupported) throw new Error('Restricted ACP file reading is unavailable on this platform.')
  const target = targetPath(boundary, input)
  const before = await inspect(boundary, target)
  const expected = before[before.length - 1]
  const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const opened = await handle.stat({ bigint: true })
    if (!opened.isFile() || opened.nlink !== 1n || !sameObject(expected, opened) || opened.size > BigInt(MAX_BYTES)) deny()
    const verify = async (): Promise<void> => {
      const current = await inspect(boundary, target)
      if (current.length !== before.length || current.some((entry, i) => !sameObject(entry, before[i]))) deny()
      const stat = await handle.stat({ bigint: true })
      if (!sameObject(stat, opened) || stat.nlink !== 1n || stat.size !== opened.size ||
          stat.mtimeNs !== opened.mtimeNs || stat.ctimeNs !== opened.ctimeNs) deny()
    }
    await verify()
    const buffer = Buffer.alloc(Number(opened.size) + 1)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== Number(opened.size)) deny()
    await verify()
    return buffer.subarray(0, offset).toString('utf8')
  } finally {
    await handle.close()
  }
}
