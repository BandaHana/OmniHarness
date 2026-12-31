import { applyDiff, parsePatch, type ParsedPatch } from '@galaxysj/v4a'
import { readFile, realpath } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import type { FileDiff } from '@shared/types'
import { resolvePath } from '../util'
import { makeDiff } from './diff'
import { commitEditChanges, inspectEditTarget, pathWithin, readEditTarget, type EditTarget } from './editPaths'
import { ToolInputError } from './types'

/** Patch paths may point anywhere; files outside the working directory are gated by approval instead. */
export function patchPath(cwd: string, path: string): string {
  if (!path.trim()) throw new ToolInputError('Patch path is empty')
  return resolvePath(cwd, path)
}

export function parseEditPatch(patch: string, cwd: string): ParsedPatch {
  const parsed = parsePatch(patch)
  for (const operation of parsed.operations) {
    patchPath(cwd, operation.path)
    if (operation.type === 'update' && operation.moveTo) patchPath(cwd, operation.moveTo)
  }
  return parsed
}

export function patchFiles(parsed: ParsedPatch, cwd: string): string[] {
  return [...new Set(parsed.operations.flatMap((operation) => [
    patchPath(cwd, operation.path),
    ...(operation.type === 'update' && operation.moveTo ? [patchPath(cwd, operation.moveTo)] : [])
  ]))]
}

/** Use the package's diff engine to compute every file's final content without writing. */
async function planEditPatch(parsed: ParsedPatch, cwd: string, read: (path: string) => Promise<string | null>) {
  const before = new Map<string, string | null>()
  const contents = new Map<string, string | null>()
  const load = async (path: string): Promise<string | null> => {
    if (!contents.has(path)) {
      const content = await read(path)
      before.set(path, content)
      contents.set(path, content)
    }
    return contents.get(path)!
  }
  for (const operation of parsed.operations) {
    const path = patchPath(cwd, operation.path)
    const original = await load(path)
    if (operation.type === 'add') {
      if (original !== null) throw new ToolInputError(`File already exists: ${operation.path}. Use Update File to edit it.`)
      contents.set(path, operation.lines.join('\n'))
    } else if (operation.type === 'delete') {
      if (original === null) throw new ToolInputError(`File not found: ${operation.path}`)
      contents.set(path, null)
    } else {
      if (original === null) throw new ToolInputError(`File not found: ${operation.path}`)
      const updated = applyDiff(original, operation.diff)
      const destination = operation.moveTo ? patchPath(cwd, operation.moveTo) : path
      await load(destination)
      contents.set(destination, updated)
      if (destination !== path) contents.set(path, null)
    }
  }
  const diffs = [...before].flatMap(([path, original]) => {
    const updated = contents.get(path)!
    return original === updated ? [] : [makeDiff(path, original, updated)]
  })
  return { contents, diffs }
}

export async function previewEditPatch(patch: string, cwd: string): Promise<FileDiff[]> {
  const { diffs } = await planEditPatch(parseEditPatch(patch, cwd), cwd, (path) => readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  }))
  return diffs
}

/** A single bound plan supplies both the approval preview and the actual writes. */
export async function prepareEditPatch(parsed: ParsedPatch, cwd: string, artifactRoot: (path: string) => string | undefined, workspaceOnly = false) {
  const targets = new Map<string, EditTarget>()
  const physicalPaths = new Set<string>()
  const workspace = workspaceOnly ? await realpath(cwd) : null
  const allowed = (root: string, path: string): boolean => {
    const child = relative(root, path)
    return !!child && pathWithin(root, path) && !child.toLowerCase().split(sep).includes('.git')
  }
  for (const path of patchFiles(parsed, cwd)) {
    if (workspace && !allowed(cwd, path)) throw new ToolInputError('Edit requires files inside the approved workspace, outside Git metadata.')
    const target = await inspectEditTarget(path, artifactRoot(path))
    if (workspace && !allowed(workspace, target.actualPath)) throw new ToolInputError('Edit target resolves outside the approved file scope.')
    if (physicalPaths.has(target.actualPath)) throw new ToolInputError('Multiple patch paths identify the same Edit target.')
    physicalPaths.add(target.actualPath)
    targets.set(path, target)
  }
  const { contents, diffs } = await planEditPatch(parsed, cwd, (path) => readEditTarget(targets.get(path)!))
  const changes = diffs.map(({ path }) => ({ target: targets.get(path)!, content: contents.get(path)! }))
  return {
    targets, contents, diffs,
    apply: (guard: () => void) => commitEditChanges(changes, guard)
  }
}
