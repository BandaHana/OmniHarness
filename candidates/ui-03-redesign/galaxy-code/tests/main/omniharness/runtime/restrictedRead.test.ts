import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { link, mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureReadBoundary, readRestrictedText, type ReadBoundary } from '../../../../src/main/omniharness/runtime/restrictedRead'

const hooks = vi.hoisted(() => ({ beforeOpen: undefined as (() => Promise<void>) | undefined }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    open: async (...args: Parameters<typeof fs.open>) => {
      await hooks.beforeOpen?.()
      return fs.open(...args)
    }
  }
})

describe('Restricted ACP file read boundary', () => {
  let temp: string
  let boundary: ReadBoundary
  beforeEach(async () => {
    temp = await mkdtemp(join(tmpdir(), 'omni-read-'))
    await mkdir(join(temp, 'work'))
    boundary = await captureReadBoundary(join(temp, 'work'))
    await writeFile(join(boundary.root, 'ok.txt'), 'inside\n')
    await writeFile(join(temp, 'outside.txt'), 'outside\n')
  })
  afterEach(async () => {
    hooks.beforeOpen = undefined
    await rm(temp, { recursive: true, force: true })
  })

  it('reads a regular relative or absolute file', async () => {
    expect(await readRestrictedText(boundary, 'ok.txt')).toBe('inside\n')
    expect(await readRestrictedText(boundary, join(boundary.root, 'ok.txt'))).toBe('inside\n')
  })

  it.each(['../outside.txt', 'a/../ok.txt', '', 'C:\\outside.txt', '\\\\host\\share', '.git'])('rejects unsafe path %s', async (path) => {
    await expect(readRestrictedText(boundary, path)).rejects.toThrow()
  })

  it('rejects an outside absolute path and a sibling with the same prefix', async () => {
    await expect(readRestrictedText(boundary, join(temp, 'outside.txt'))).rejects.toThrow()
    await mkdir(join(temp, 'work-other'))
    await writeFile(join(temp, 'work-other', 'file'), 'outside')
    await expect(readRestrictedText(boundary, join(temp, 'work-other', 'file'))).rejects.toThrow()
  })

  it('rejects file symlinks, directory symlinks and hard links', async () => {
    await symlink(join(temp, 'outside.txt'), join(boundary.root, 'external'))
    await symlink(temp, join(boundary.root, 'dir'))
    await link(join(temp, 'outside.txt'), join(boundary.root, 'hard'))
    await expect(readRestrictedText(boundary, 'external')).rejects.toThrow()
    await expect(readRestrictedText(boundary, 'dir/outside.txt')).rejects.toThrow()
    await expect(readRestrictedText(boundary, 'hard')).rejects.toThrow()
  })

  it('rejects a replaced object between validation and open', async () => {
    hooks.beforeOpen = async () => {
      await rename(join(boundary.root, 'ok.txt'), join(boundary.root, 'old.txt'))
      await rename(join(temp, 'outside.txt'), join(boundary.root, 'ok.txt'))
    }
    await expect(readRestrictedText(boundary, 'ok.txt')).rejects.toThrow()
  })

  it('rejects a directory replaced by an outside symlink between validation and open', async () => {
    await mkdir(join(boundary.root, 'dir'))
    await writeFile(join(boundary.root, 'dir', 'outside.txt'), 'inside')
    hooks.beforeOpen = async () => {
      await rename(join(boundary.root, 'dir'), join(boundary.root, 'old-dir'))
      await symlink(temp, join(boundary.root, 'dir'))
    }
    await expect(readRestrictedText(boundary, 'dir/outside.txt')).rejects.toThrow()
  })

  it('rejects replacement of the registered worktree root', async () => {
    await rename(boundary.root, join(temp, 'old-work'))
    await mkdir(boundary.root)
    await writeFile(join(boundary.root, 'ok.txt'), 'new root')
    await expect(readRestrictedText(boundary, 'ok.txt')).rejects.toThrow()
  })
})
