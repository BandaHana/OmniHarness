import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import type { Project } from '@shared/types'
import { createRestrictedWorktree, removeWorktree, retainRestrictedWorktree, verifyRestrictedWorktree } from '../../../../src/main/services/git'
import { readReview } from '../../../../src/main/services/review'

const fixture = vi.hoisted(() => ({ dataDir: '' }))
vi.mock('../../../../src/main/store', () => ({ store: fixture }))
vi.mock('../../../../src/main/services/utilityModel', () => ({ runUtilityModel: vi.fn() }))

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

describe('Restricted worktree lifecycle', () => {
  let temp: string
  let project: Project
  beforeEach(async () => {
    temp = await mkdtemp(join(tmpdir(), 'omni-worktree-'))
    fixture.dataDir = join(temp, 'data')
    await mkdir(fixture.dataDir)
    const path = join(temp, 'project')
    await mkdir(path)
    project = { id: 'project', name: 'Fixture', path, createdAt: Date.now(), isGit: true }
    git(path, 'init', '-q')
    git(path, 'config', 'user.name', 'Fixture')
    git(path, 'config', 'user.email', 'fixture@example.invalid')
  })
  afterEach(async () => { await rm(temp, { recursive: true, force: true }) })

  async function commit() {
    await writeFile(join(project.path, 'file.txt'), 'base\n')
    git(project.path, 'add', 'file.txt')
    git(project.path, 'commit', '-qm', 'base')
    return git(project.path, 'rev-parse', 'HEAD')
  }

  it('creates a separate registered checkout at the exact base commit and shows its diff', async () => {
    const baseCommit = await commit()
    await writeFile(join(project.path, 'file.txt'), 'user change\n')
    const worktree = await createRestrictedWorktree(project, 'task')
    expect(worktree.path).not.toBe(project.path)
    expect(worktree.restricted).toMatchObject({ taskId: 'task', runtimeId: 'opencode-acp', baseCommit, projectId: project.id })
    expect(git(worktree.path, 'rev-parse', 'HEAD')).toBe(baseCommit)
    expect((await verifyRestrictedWorktree(project, 'task', worktree)).root).toBe(worktree.path)
    expect(await readFile(join(worktree.path, 'file.txt'), 'utf8')).toBe('base\n')
    await writeFile(join(worktree.path, 'file.txt'), 'agent change\n')
    const review = await readReview(worktree.path, { mode: 'branch', base: baseCommit })
    expect(review.diffs.some((diff) => diff.path.endsWith('file.txt') && diff.patch.includes('agent change'))).toBe(true)
    expect(await readFile(join(project.path, 'file.txt'), 'utf8')).toBe('user change\n')
    await expect(verifyRestrictedWorktree(project, 'another-task', worktree)).rejects.toThrow()
    await expect(removeWorktree(project.path, worktree)).rejects.toThrow()
    await retainRestrictedWorktree(worktree)
    expect(await readFile(join(worktree.path, 'file.txt'), 'utf8')).toBe('agent change\n')
    await expect(verifyRestrictedWorktree(project, 'task', worktree)).rejects.toThrow()
  })

  it('rejects an unborn repository', async () => {
    await expect(createRestrictedWorktree(project, 'task')).rejects.toThrow('at least one commit')
  })

  it('records a real Git checkout failure without falling back or changing the source files', async () => {
    await commit()
    await writeFile(join(project.path, '.gitattributes'), 'file.txt filter=fixture\n')
    git(project.path, 'add', '.gitattributes')
    git(project.path, 'commit', '-qm', 'fixture filter')
    git(project.path, 'config', 'filter.fixture.smudge', 'false')
    git(project.path, 'config', 'filter.fixture.required', 'true')
    await expect(createRestrictedWorktree(project, 'task')).rejects.toThrow('git worktree add failed')
    const manifests = join(fixture.dataDir, 'omniharness', 'worktree-bindings')
    const files = await readdir(manifests)
    expect(files).toHaveLength(1)
    expect(JSON.parse(await readFile(join(manifests, files[0]), 'utf8')).status).toBe('failed')
    expect(await readFile(join(project.path, 'file.txt'), 'utf8')).toBe('base\n')
  })

  it('rejects a non-Git folder and a subdirectory of a repository', async () => {
    const outside = join(temp, 'outside')
    await mkdir(outside)
    await expect(createRestrictedWorktree({ ...project, path: outside }, 'task')).rejects.toThrow('Git repository root')
    await commit()
    const subdirectory = join(project.path, 'sub')
    await mkdir(subdirectory)
    await expect(createRestrictedWorktree({ ...project, path: subdirectory }, 'task')).rejects.toThrow('Git repository root')
  })
})
