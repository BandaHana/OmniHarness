import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTaskReview } from '../../../src/main/services/review'

let root: string, cwd: string
const binary = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64')
const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const write = (path: string, content: string | Buffer) => writeFile(join(cwd, path), content)
const commit = () => { git('add', '.'); git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture'); return git('rev-parse', 'HEAD') }
async function base() { await write('tracked.txt', 'initial\n'); return commit() }
const paths = (review: Awaited<ReturnType<typeof readTaskReview>>) => review.diffs.map(diff => relative(cwd, diff.path)).sort()
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'rs01-test-')))
  cwd = join(root, 'repo')
  await mkdir(cwd)
  git('init', '-q')
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
describe('task review correctness against real Git', () => {
  it('includes staged text on an unborn branch without claiming a task baseline', async () => {
    await write('new.txt', 'staged\n'); git('add', 'new.txt')
    const r = await readTaskReview(cwd, null)
    expect(paths(r)).toEqual(['new.txt'])
    expect(r.diffs[0].patch).toContain('+staged')
    expect(r.evidence).toEqual({ status: 'incomplete', comparison: 'empty-tree', unpreviewedPaths: [] })
  })
  it('includes unstaged edits and untracked files on an unborn branch', async () => {
    await write('new.txt', 'staged\n'); git('add', 'new.txt')
    await write('new.txt', 'unstaged\n'); await write('other.txt', 'other\n')
    const r = await readTaskReview(cwd, null)
    expect(paths(r)).toEqual(['new.txt', 'other.txt'])
    expect(r.diffs.find(d => d.path.endsWith('new.txt'))?.patch).toContain('+unstaged')
  })
  it('does not hide staged additions deleted from the working tree', async () => {
    await write('new.txt', 'staged\n'); git('add', 'new.txt'); await unlink(join(cwd, 'new.txt'))
    const r = await readTaskReview(cwd, null)
    expect(r.evidence.unpreviewedPaths).toContain('new.txt')
  })
  it('reports staged text against the task base', async () => {
    const hash = await base(); await write('tracked.txt', 'staged\n'); git('add', '.')
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs[0].patch).toContain('+staged')
    expect(r.evidence.status).toBe('complete')
  })
  it('reports unstaged text against the task base', async () => {
    const hash = await base(); await write('tracked.txt', 'unstaged\n')
    expect((await readTaskReview(cwd, hash)).diffs[0].patch).toContain('+unstaged')
  })
  it('reports untracked text', async () => {
    const hash = await base(); await write('untracked.txt', 'new\n')
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs[0]).toMatchObject({ gitSource: 'untracked', created: true })
  })
  it('reports only binary changes (tracked, staged and untracked, even without an extension)', async () => {
    const hash = await base()
    await write('tracked.bin', binary); await write('staged-asset', binary); git('add', 'tracked.bin', 'staged-asset')
    await write('asset', binary); await write('image.png', binary)
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs).toEqual([])
    expect(r.evidence).toEqual({ status: 'complete', comparison: 'task-base', unpreviewedPaths: ['asset', 'image.png', 'staged-asset', 'tracked.bin'] })
  })
  it('inventories mixed text, binary and deleted files', async () => {
    await write('gone.txt', 'gone\n'); const hash = await base()
    await write('tracked.txt', 'staged\n'); git('add', '.')
    await write('tracked.txt', 'working\n'); await write('new.txt', 'new\n')
    await write('image.png', binary); await unlink(join(cwd, 'gone.txt'))
    const r = await readTaskReview(cwd, hash)
    expect(paths(r)).toEqual(['gone.txt', 'new.txt', 'tracked.txt'])
    expect(r.diffs.find(d => d.path.endsWith('gone.txt'))?.deleted).toBe(true)
    expect(r.evidence.unpreviewedPaths).toEqual(['image.png'])
  })
  it('confirms a genuinely clean Git comparison', async () => {
    const hash = await base()
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs).toEqual([])
    expect(r.evidence).toEqual({ status: 'complete', comparison: 'task-base', unpreviewedPaths: [] })
  })
  it('compares the exact task base, not a newer HEAD', async () => {
    const hash = await base(); await write('tracked.txt', 'committed later\n'); commit()
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs[0].patch).toContain('+committed later')
    expect(r.evidence.comparison).toBe('task-base')
  })
  it('marks a missing recorded base as incomplete and labels current HEAD', async () => {
    await base(); await write('tracked.txt', 'now\n')
    const r = await readTaskReview(cwd, 'f'.repeat(40))
    expect(r.diffs[0].patch).toContain('+now')
    expect(r.evidence).toMatchObject({ status: 'incomplete', comparison: 'current-head' })
  })
  it('does not assert cleanliness with an unknown start baseline', async () => {
    await base()
    const r = await readTaskReview(cwd, null)
    expect(r.diffs).toEqual([])
    expect(r.evidence).toMatchObject({ status: 'incomplete', comparison: 'current-head' })
  })
  it('marks broken Git index as incomplete', async () => {
    const hash = await base(); await write('.git/index', 'corrupt index')
    expect((await readTaskReview(cwd, hash)).evidence.status).toBe('incomplete')
  })
  it('distinguishes a non-Git directory from an unavailable directory', async () => {
    expect((await readTaskReview(root, null)).evidence.status).toBe('not-git')
    expect((await readTaskReview(join(root, 'missing'), null)).evidence.status).toBe('unavailable')
  })
  it('never reads an untracked symlink target and retains its path as unpreviewed', async () => {
    const hash = await base()
    await writeFile(join(root, 'outside.txt'), 'PRIVATE OUTSIDE\n')
    await symlink(join(root, 'outside.txt'), join(cwd, 'link.txt'))
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs).toEqual([])
    expect(r.evidence.unpreviewedPaths).toEqual(['link.txt'])
    expect(JSON.stringify(r)).not.toContain('PRIVATE OUTSIDE')
  })
  it('shows staged changes that cancel out against the task base as unpreviewed', async () => {
    const hash = await base(); await write('tracked.txt', 'staged\n'); git('add', '.')
    await write('tracked.txt', 'initial\n')
    const r = await readTaskReview(cwd, hash)
    expect(r.diffs).toEqual([])
    expect(r.evidence.unpreviewedPaths).toEqual(['tracked.txt'])
  })
})
