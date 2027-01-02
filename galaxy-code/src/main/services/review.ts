import { spawn } from 'node:child_process'
import { open, realpath, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { parsePatch } from 'diff'
import type { FileDiff } from '@shared/types'
import type { ReviewCommit, ReviewOptions } from '@shared/api'
import { isReviewBinaryPath, isReviewTextDiff, type TaskReviewEvidence } from '@shared/review'
import { diffFromUnified, makeDiff } from '../tools/diff'
import { gitInfo, repoRoots } from './git'
import { looksBinary } from '../util'

function git(cwd: string, args: string[], timeoutMs = 30000): Promise<string> {
  // Stream stdout instead of using execFile's fixed maxBuffer.
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['--no-pager', '-c', 'core.quotePath=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks: string[] = []
    let error = ''
    let timedOut = false
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => chunks.push(chunk))
    child.stderr.on('data', (chunk: string) => { error = (error + chunk).slice(-65536) })
    const timeout = timeoutMs > 0 ? setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, timeoutMs) : null
    child.on('error', (failure) => { if (timeout) clearTimeout(timeout); reject(failure) })
    child.on('close', (code) => {
      if (timeout) clearTimeout(timeout)
      if (timedOut) reject(new Error('Loading the Git diff timed out.'))
      else if (code !== 0) reject(new Error(error.trim() || `Git exited with code ${code}.`))
      else resolve(chunks.join(''))
    })
  })
}

async function parallelMap<T, R>(values: T[], limit: number, work: (value: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++
      results[index] = await work(values[index])
    }
  }))
  return results
}

async function untrackedDiff(cwd: string, path: string): Promise<FileDiff | null> {
  if (isReviewBinaryPath(path)) return null
  const absolute = resolve(cwd, path)
  // Git may list a symlink as untracked. Never read its target for a diff.
  const root = await realpath(cwd).catch(() => null)
  const canonical = await realpath(absolute).catch(() => null)
  if (!root || !canonical || canonical !== resolve(root, path) || !canonical.startsWith(root + sep)) return null
  const file = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT' && error.code !== 'ELOOP') throw error
    return null
  })
  if (!file) return null
  try {
    const sample = Buffer.alloc(8192)
    const { bytesRead } = await file.read(sample, 0, sample.length, 0)
    if (looksBinary(sample.subarray(0, bytesRead))) return null
    const diff = makeDiff(absolute, null, await file.readFile('utf8'))
    return isReviewTextDiff(diff) ? { ...diff, gitSource: 'untracked' } : null
  } finally {
    await file.close()
  }
}

function decodedPatchPath(path: string): string {
  // core.quotePath=false still escapes control characters and backslashes.
  return path.replace(/\\([0-7]{1,3}|[abfnrtv\\"])/g, (_, escape: string) => {
    const escapes: Record<string, string> = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', '"': '"' }
    return /^[0-7]/.test(escape) ? String.fromCharCode(parseInt(escape, 8)) : escapes[escape]
  })
}

function hunkBody(parsed: ReturnType<typeof parsePatch>[number]): string {
  return parsed.hunks.map((hunk) => `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@\n${hunk.lines.join('\n')}`).join('\n')
}

async function trackedDiffBatch(cwd: string, args: string[], paths: string[]): Promise<FileDiff[]> {
  const patch = await git(cwd, [...args, '--patch', '--', ...paths.map((path) => `:(literal)${path}`)], 0)
  const files = new Map<string, FileDiff>()
  const expected = new Set(paths)
  for (const parsed of parsePatch(patch)) {
    const name = parsed.newFileName && parsed.newFileName !== '/dev/null' ? parsed.newFileName.replace(/^b\//, '') : parsed.oldFileName?.replace(/^a\//, '')
    if (!name) continue
    const path = decodedPatchPath(name)
    if (!expected.has(path)) continue
    files.set(path, diffFromUnified(resolve(cwd, path), hunkBody(parsed), {
      created: parsed.oldFileName === '/dev/null', deleted: parsed.newFileName === '/dev/null'
    }))
  }
  // Empty files and mode-only changes can omit ---/+++ filename headers.
  for (const path of paths) {
    if (files.has(path)) continue
    const section = await git(cwd, [...args, '--patch', '--', `:(literal)${path}`], 0)
    const parsed = parsePatch(section)[0]
    files.set(path, diffFromUnified(resolve(cwd, path), parsed ? hunkBody(parsed) : '', {
      created: /^new file mode /m.test(section), deleted: /^deleted file mode /m.test(section)
    }))
  }
  return paths.map((path) => files.get(path)!).filter(isReviewTextDiff)
}

export async function initReviewRepository(cwd: string): Promise<void> {
  if ((await gitInfo(cwd)).isRepo) return
  await git(cwd, ['init'])
  if (!(await gitInfo(cwd)).isRepo) throw new Error('Could not initialize the Git repository.')
}

export async function reviewCommits(cwd: string): Promise<ReviewCommit[]> {
  const roots = await repoRoots(cwd)
  if (roots.length <= 1) return repoCommits(roots[0] ?? cwd)
  const all = (await Promise.all(roots.map((root) => repoCommits(root).catch(() => [])))).flat()
  return all.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 100)
}

async function repoCommits(cwd: string): Promise<ReviewCommit[]> {
  if (!(await gitInfo(cwd)).isRepo) return []
  const refs = await git(cwd, ['for-each-ref', '--count=1', '--format=%(objectname)'])
  const head = await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => '')
  if (!head.trim() && !refs.trim()) return []
  const output = await git(cwd, ['log', '--all', '-100', '--date-order', '--format=%H%x00%h%x00%s%x00%an%x00%aI'])
  return output.trim().split('\n').filter(Boolean).map((line) => {
    const [hash, shortHash, subject, author, date] = line.split('\0')
    return { hash, shortHash, subject, author, date }
  })
}

async function loadReview(cwd: string, options?: ReviewOptions): Promise<{ isRepo: boolean; diffs: FileDiff[] }> {
  const roots = await repoRoots(cwd)
  if (roots.length <= 1) return loadRepoReview(roots[0] ?? cwd, options)
  if (options?.mode === 'commit') {
    // A commit belongs to one of the repositories.
    for (const root of roots) {
      const found = await git(root, ['cat-file', '-e', `${options.commit ?? ''}^{commit}`]).then(() => true, () => false)
      if (found) return loadRepoReview(root, options)
    }
    throw new Error('Select a commit.')
  }
  const results = await Promise.all(roots.map((root) => loadRepoReview(root, options).catch(() => ({ isRepo: true, diffs: [] as FileDiff[] }))))
  return { isRepo: true, diffs: results.flatMap((result) => result.diffs) }
}

interface RepoReview { isRepo: boolean; diffs: FileDiff[]; discoveredPaths?: string[] }

export async function readTaskReview(cwd: string, baseCommit: string | null): Promise<{
  isRepo: boolean; diffs: FileDiff[]; evidence: TaskReviewEvidence
}> {
  const evidence: TaskReviewEvidence = { status: 'incomplete', comparison: 'unknown', unpreviewedPaths: [] }
  const result = { isRepo: false, diffs: [] as FileDiff[], evidence }
  if (!(await stat(cwd).then(info => info.isDirectory(), () => false))) {
    evidence.status = 'unavailable'
    return result
  }
  try {
    result.isRepo = (await git(cwd, ['rev-parse', '--is-inside-work-tree'])).trim() === 'true'
    if (!result.isRepo) {
      evidence.status = 'not-git'
      return result
    }
  } catch (error) {
    // Do not describe Git failures (permissions, corruption, missing executable) as clean.
    if (error instanceof Error && /not a git repository/i.test(error.message)) evidence.status = 'not-git'
    return result
  }
  try {
    const fixed = baseCommit && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(baseCommit)
    const base = fixed ? await git(cwd, ['rev-parse', '--verify', '--end-of-options', baseCommit + '^{commit}']).then(v => v.trim(), () => '') : ''
    let comparison = base
    if (base) evidence.comparison = 'task-base'
    else {
      comparison = await git(cwd, ['rev-parse', '--verify', 'HEAD^{commit}']).then(v => v.trim(), () => '')
      if (comparison) evidence.comparison = 'current-head'
      else {
        const headRef = (await git(cwd, ['symbolic-ref', '--quiet', 'HEAD'])).trim()
        if (!headRef || (await git(cwd, ['for-each-ref', '--format=%(refname)', headRef])).trim()) return result
        // Git's empty tree describes the current unborn index/worktree only;
        // it is not a snapshot of the task start. No object is written.
        comparison = (await git(cwd, ['hash-object', '-t', 'tree', '--', process.platform === 'win32' ? 'NUL' : '/dev/null'])).trim()
        evidence.comparison = 'empty-tree'
      }
    }
    const review = await loadRepoReview(cwd, { mode: 'branch', base: comparison }, true, true)
    result.diffs = review.diffs.filter(diff => diff.patch.length > 0)
    const paths = new Set(review.discoveredPaths)
    const updateUnpreviewed = () => {
      const previewed = new Set(result.diffs.map(diff => relative(cwd, diff.path)))
      evidence.unpreviewedPaths = [...paths].filter(path => !previewed.has(path)).sort()
    }
    updateUnpreviewed()
    // Index or unstaged changes can cancel out in a net diff. Inventory them
    // too so an empty net patch cannot hide a changed index or working tree.
    const flags = ['--relative', '--no-renames', '--no-ext-diff', '--no-textconv', '--name-only', '-z', '--', '.']
    for (const args of [['diff', '--cached', ...flags], ['diff', ...flags]]) {
      for (const path of (await git(cwd, args)).split('\0').filter(Boolean)) paths.add(path)
      updateUnpreviewed()
    }
    if (base) evidence.status = 'complete'
  } catch {
    // A failed enumeration or comparison is never a confirmed clean result.
    evidence.status = 'incomplete'
  }
  return result
}

async function loadRepoReview(cwd: string, options?: ReviewOptions, includeUntracked = true, taskEvidence = false): Promise<RepoReview> {
  if (!taskEvidence && !(await gitInfo(cwd)).isRepo) return { isRepo: false, diffs: [] }
  const mode = options?.mode ?? 'uncommitted'
  const flags = ['--relative', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--no-quiet', '--no-exit-code', '--src-prefix=a/', '--dst-prefix=b/']
  let args: string[]
  if (mode === 'commit') {
    const ref = options?.commit?.trim()
    if (!ref || ref.startsWith('-')) throw new Error('Select a commit.')
    const hash = (await git(cwd, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`])).trim()
    args = ['show', '--format=', '--root', '--diff-merges=first-parent', ...flags, hash, '--', '.']
  } else if (mode === 'unstaged') args = ['diff', ...flags, '--', '.']
  else if (mode === 'staged') args = ['diff', '--cached', ...flags, '--', '.']
  else if (mode === 'branch') {
    // Everything the branch adds to its base, committed or not, without what the base gained since.
    const base = options?.base?.trim()
    if (!base || base.startsWith('-')) throw new Error('This branch has no base to compare with.')
    const fixed = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/i.test(base)
    args = ['diff', fixed ? base : (await git(cwd, ['merge-base', '--end-of-options', base, 'HEAD'])).trim(), ...flags, '--', '.']
  } else if (mode === 'uncommitted') {
    const head = await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => '')
    // An unborn branch compares the working tree with Git's empty tree.
    const base = head.trim() || (await git(cwd, ['hash-object', '-w', '-t', 'tree', '--', process.platform === 'win32' ? 'NUL' : '/dev/null'])).trim()
    args = ['diff', base, ...flags, '--', '.']
  } else throw new Error('Unknown review mode.')
  const split = args.indexOf('--')
  const diffArgs = args.slice(0, split)
  const [stats, untracked] = await Promise.all([
    git(cwd, [...diffArgs, '--numstat', '-z', '--', '.'], 0),
    includeUntracked && (mode === 'uncommitted' || mode === 'unstaged' || mode === 'branch') ? git(cwd, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']) : Promise.resolve('')
  ])
  // Discover text files first; do not generate image or binary patches at all.
  const entries = stats.split('\0').filter(Boolean).map((entry) => {
    const match = entry.match(/^(\d+|-)\t(\d+|-)\t([\s\S]+)$/)
    if (!match) throw new Error('Unrecognized Git change inventory.')
    return { path: match[3], binary: match[1] === '-' || match[2] === '-' }
  })
  const paths = entries.filter(entry => !entry.binary && !isReviewBinaryPath(entry.path)).map(entry => entry.path)
  const untrackedPaths = untracked.split('\0').filter(Boolean)
  const batches: string[][] = []
  let batch: string[] = []
  let bytes = 0
  for (const path of paths) {
    const size = Buffer.byteLength(path) + 16
    if (batch.length && (batch.length >= 64 || bytes + size > 24000)) {
      batches.push(batch)
      batch = []
      bytes = 0
    }
    batch.push(path)
    bytes += size
  }
  if (batch.length) batches.push(batch)
  const [tracked, added] = await Promise.all([
    parallelMap(batches, 2, (paths) => trackedDiffBatch(cwd, diffArgs, paths)),
    parallelMap(untrackedPaths.filter((path) => !isReviewBinaryPath(path)), 4, (path) => untrackedDiff(cwd, path))
  ])
  return { isRepo: true, diffs: [...tracked.flat().map((diff) => ({ ...diff, gitSource: 'tracked' as const })), ...added.filter((diff): diff is FileDiff => diff !== null)],
    ...(taskEvidence ? { discoveredPaths: [...entries.map(entry => entry.path), ...untrackedPaths] } : {}) }
}

const pendingReviews = new Map<string, Promise<{ isRepo: boolean; diffs: FileDiff[] }>>()

export function readReview(cwd: string, options?: ReviewOptions): Promise<{ isRepo: boolean; diffs: FileDiff[] }> {
  const key = JSON.stringify([resolve(cwd), options?.mode ?? 'uncommitted', options?.commit ?? '', options?.base ?? ''])
  const pending = pendingReviews.get(key)
  if (pending) return pending
  const job: Promise<{ isRepo: boolean; diffs: FileDiff[] }> = loadReview(cwd, options).finally(() => {
    if (pendingReviews.get(key) === job) pendingReviews.delete(key)
  })
  pendingReviews.set(key, job)
  return job
}
