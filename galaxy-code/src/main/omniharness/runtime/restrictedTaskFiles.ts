import { lstat, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'
const MAX_ENTRIES = 300
export function safePath(root: string, input: string): string {
  if (!input || input.includes('\0') || input.includes('\\') || win32.isAbsolute(input) && !isAbsolute(input) ||
      /^[a-z]:/i.test(input) || input.split('/').some((part) =>
        part === '..' || /^(?:\.git|\.ssh|\.aws|\.env(?:\..*)?|\.npmrc|\.netrc|\.claude|\.codex)$/i.test(part))) {
    throw new Error('Path is outside the permitted project files.')
  }
  const target = resolve(root, input)
  const tail = relative(root, target)
  if (tail === '..' || tail.startsWith('..' + sep) || isAbsolute(tail)) throw new Error('Path is outside the project.')
  return target
}

export async function listDirectory(root: string, input: string): Promise<string> {
  const target = safePath(root, input)
  const parts = relative(root, target).split(sep).filter(Boolean)
  let current = root
  for (const part of parts) {
    current = join(current, part)
    const stat = await lstat(current)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Directory is unavailable.')
  }
  if (await realpath(target) !== target) throw new Error('Directory is unavailable.')
  const before = await lstat(target, { bigint: true })
  const entries = await readdir(target, { withFileTypes: true })
  const after = await lstat(target, { bigint: true })
  if (before.dev !== after.dev || before.ino !== after.ino || await realpath(target) !== target) {
    throw new Error('Directory changed during inspection.')
  }
  return entries.filter((entry) => {
    try { safePath(root, join(target, entry.name)); return entry.isDirectory() || entry.isFile() } catch { return false }
  }).slice(0, MAX_ENTRIES).map((entry) => entry.name + (entry.isDirectory() ? '/' : '')).join('\n')
}

