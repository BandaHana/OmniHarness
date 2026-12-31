import { constants, type BigIntStats } from 'node:fs'
import { lstat, mkdir, open, realpath, unlink, type FileHandle } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { ToolInputError } from './types'

export function pathWithin(root: string, path: string): boolean {
  const child = relative(root, path)
  return !isAbsolute(child) && child.split(sep)[0] !== '..'
}

function reject(path: string): never {
  throw new ToolInputError(`Cannot verify the Edit target or its parent: ${path}`)
}

async function entry(path: string): Promise<BigIntStats | null> {
  try { return await lstat(path, { bigint: true }) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function sameObject(first: BigIntStats, second: BigIntStats): boolean {
  return first.dev === second.dev && first.ino === second.ino
}

function sameFile(first: BigIntStats, second: BigIntStats): boolean {
  return first.isFile() && second.isFile() && sameObject(first, second) &&
    first.nlink === second.nlink && first.size === second.size &&
    first.mtimeNs === second.mtimeNs && first.ctimeNs === second.ctimeNs
}

interface Directory {
  readonly path: string
  readonly identity: BigIntStats
}

export interface EditTarget {
  readonly path: string
  readonly artifactRoot: string | undefined
  readonly actualPath: string
  readonly parent: Directory
  readonly missingParents: readonly string[]
  readonly file: BigIntStats | null
}

/** Artifact directory components below the canonical home must be real directories. */
async function verifyArtifactParent(root: string, parent: string): Promise<void> {
  const home = resolve(homedir())
  const physicalHome = await realpath(home)
  if (!pathWithin(home, root) || join(physicalHome, relative(home, root)) !== parent) reject(root)

  let directory = physicalHome
  for (const name of relative(home, root).split(sep)) {
    directory = join(directory, name)
    const info = await entry(directory)
    if (info && !info.isDirectory()) reject(directory)
  }
}

export async function inspectEditTarget(path: string, artifactRoot?: string): Promise<EditTarget> {
  const requestedParent = dirname(path)
  let existing = requestedParent
  const missing: string[] = []
  for (;;) {
    if (await entry(existing)) break
    if (dirname(existing) === existing) reject(path)
    missing.unshift(basename(existing))
    existing = dirname(existing)
  }
  const realParent = await realpath(existing)
  const identity = await entry(realParent)
  if (!identity?.isDirectory()) reject(path)

  const missingParents = missing.map((_, index) => join(realParent, ...missing.slice(0, index + 1)))
  const physicalParent = missingParents.at(-1) ?? realParent
  if (artifactRoot) {
    if (requestedParent !== artifactRoot) reject(path)
    await verifyArtifactParent(artifactRoot, physicalParent)
  }
  const actualPath = join(physicalParent, basename(path))
  const file = await entry(actualPath)
  if (file && (!file.isFile() || file.nlink !== 1n || await realpath(actualPath) !== actualPath)) reject(path)
  if (file && missingParents.length) reject(path)
  return { path, artifactRoot, actualPath, parent: { path: realParent, identity }, missingParents, file }
}

const safeOpenFlags = (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)

function expectedParent(target: EditTarget, created: ReadonlyMap<string, Directory>): Directory {
  for (let i = target.missingParents.length - 1; i >= 0; i--) {
    const directory = created.get(target.missingParents[i])
    if (directory) return directory
  }
  return target.parent
}

async function verifyTarget(
  target: EditTarget, created: ReadonlyMap<string, Directory>, opened?: BigIntStats
): Promise<void> {
  const current = await inspectEditTarget(target.path, target.artifactRoot)
  const parent = expectedParent(target, created)
  const file = opened ?? target.file
  if (current.actualPath !== target.actualPath || current.parent.path !== parent.path ||
      !sameObject(parent.identity, current.parent.identity) ||
      (file ? !current.file || !sameFile(file, current.file) : current.file !== null)) reject(target.path)
}

async function verifyOpened(handle: FileHandle, target: EditTarget): Promise<BigIntStats> {
  const opened = await handle.stat({ bigint: true })
  if (!opened.isFile() || opened.nlink !== 1n ||
      (target.file ? !sameFile(target.file, opened) : opened.size !== 0n)) reject(target.path)
  return opened
}

export async function readEditTarget(target: EditTarget): Promise<string | null> {
  if (!target.file) return null
  const handle = await open(target.actualPath, constants.O_RDONLY | safeOpenFlags)
  try {
    await verifyOpened(handle, target)
    const text = await handle.readFile('utf8')
    await verifyOpened(handle, target)
    await verifyTarget(target, new Map())
    return text
  } finally {
    await handle.close()
  }
}

export interface EditChange { readonly target: EditTarget; readonly content: string | null }

/** Recheck the entire plan before any mutation. Never truncate a pathname. */
export async function commitEditChanges(changes: readonly EditChange[], guard: () => void): Promise<void> {
  const created = new Map<string, Directory>()
  for (const { target } of changes) await verifyTarget(target, created)
  // Write before deleting so a failed destination never loses the move's source.
  const ordered = [...changes.filter((change) => change.content !== null), ...changes.filter((change) => change.content === null)]
  for (const { target, content } of ordered) {
    for (const directory of target.missingParents) {
      if (created.has(directory)) continue
      await verifyTarget(target, created)
      guard()
      await mkdir(directory, { mode: target.artifactRoot ? 0o700 : undefined })
      const identity = await entry(directory)
      if (!identity?.isDirectory() || await realpath(directory) !== directory) reject(target.path)
      created.set(directory, { path: directory, identity })
    }

    await verifyTarget(target, created)
    guard()
    if (content === null) {
      await unlink(target.actualPath)
      continue
    }
    const flags = constants.O_WRONLY | safeOpenFlags | (target.file ? 0 : constants.O_CREAT | constants.O_EXCL)
    const handle = await open(target.actualPath, flags, target.artifactRoot ? 0o600 : 0o666)
    try {
      const opened = await verifyOpened(handle, target)
      await verifyTarget(target, created, opened)
      if (!sameFile(opened, await verifyOpened(handle, target))) reject(target.path)
      guard()
      await handle.writeFile(content, 'utf8')
      guard()
      await handle.truncate(Buffer.byteLength(content))
    } finally {
      await handle.close()
    }
  }
}
