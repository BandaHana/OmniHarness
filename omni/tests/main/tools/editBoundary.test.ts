import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Chat, ToolItem } from '@shared/types'
import { Session } from '../../../src/main/agent/session'
import { ALL_TOOLS, runTool, toolsForMode, type ToolEnv } from '../../../src/main/tools'

const fixture = vi.hoisted(() => ({
  home: '',
  beforeWriteOpen: undefined as undefined | ((path: string) => Promise<void>)
}))
vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(), homedir: () => fixture.home
}))
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    open: async (...args: Parameters<typeof fs.open>) => {
      if (typeof args[0] === 'string' && typeof args[1] === 'number' && (args[1] & constants.O_WRONLY)) {
        await fixture.beforeWriteOpen?.(args[0])
      }
      return fs.open(...args)
    }
  }
})
vi.mock('electron', () => ({
  app: { getPath: () => fixture.home, getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => [] }
}))

const original = Buffer.from('baseline\n')
const updated = Buffer.from('edited\n')
const update = (path: string) => `*** Update File: ${path}\n@@\n-baseline\n+edited`
const add = (path: string) => `*** Add File: ${path}\n+new file`
const patch = (...sections: string[]) => ['*** Begin Patch', ...sections, '*** End Patch'].join('\n')

describe('Native Edit host boundary', () => {
  let temp: string
  let root: string
  let project: string
  let outside: string
  let session: Session
  let env: ToolEnv

  beforeEach(async () => {
    temp = await realpath(await mkdtemp(join(tmpdir(), 'omni-edit-boundary-')))
    fixture.home = join(temp, 'home')
    project = join(temp, 'project')
    outside = join(temp, 'outside')
    root = join(fixture.home, '.galaxy', 'chat-fixture', 'artifacts')
    await Promise.all([mkdir(root, { recursive: true }), mkdir(project), mkdir(outside)])
    const chat: Chat = {
      id: 'chat-fixture', title: 'Edit boundary fixture', projectId: null, createdAt: 0, updatedAt: 0,
      status: 'running', unread: false, modelKey: '', effort: null, ultra: false, fast: false,
      permissionMode: 'ask', workspace: 'local', worktree: null, usage: { inputTokens: 0, outputTokens: 0, contextTokens: 0, cost: 0 }, queued: []
    }
    session = new Session(chat, () => {}, () => {}, { items: [], engine: {} })
    // Keep real approval and timeline behavior while isolating unrelated chat persistence.
    vi.spyOn(session, 'patchChat').mockImplementation((change) => { Object.assign(chat, change) })
    vi.spyOn(session, 'cwd').mockResolvedValue(project)
    session.controller = new AbortController()
    env = { session, cwd: project, signal: session.controller.signal, skills: [], permissionMode: 'ask' }
  })

  afterEach(async () => {
    session.cancelPending()
    fixture.beforeWriteOpen = undefined
    await rm(temp, { recursive: true, force: true })
  })

  const edit = (input: string, mode?: 'plan' | 'ask') =>
    runTool(mode ? toolsForMode(mode) : ALL_TOOLS, env, 'Edit', { patch: input })
  const decide = async (decision: 'allow' | 'deny', before: () => Promise<void> = async () => {}) => {
    const item = await vi.waitFor(() => {
      const pending = session.doc.items.find((entry): entry is ToolItem => entry.kind === 'tool' && !!entry.approval)
      expect(pending).toBeDefined()
      return pending!
    })
    await before()
    session.resolveApproval(item.approval!.id, decision)
  }

  it('updates a real current-chat artifact without prompting or leaving a stale suffix', async () => {
    const file = join(root, 'plan.md')
    await writeFile(file, original)
    const result = await edit(patch(update('plan.md')), 'plan')
    expect(result.result.isError).toBeUndefined()
    expect(await readFile(file)).toEqual(updated)
  })

  it('creates an artifact file with an existing real parent', async () => {
    const file = join(root, 'plan.md')
    expect((await edit(patch(add(file)))).result.isError).toBeUndefined()
    expect(await readFile(file)).toEqual(Buffer.from('new file'))
  })

  it('creates a new chat artifact directory and writes multiple files into it', async () => {
    await rm(join(fixture.home, '.galaxy'), { recursive: true })
    expect((await edit(patch(add('plan.md'), add('task.md')), 'plan')).result.isError).toBeUndefined()
    expect(await readFile(join(root, 'plan.md'))).toEqual(Buffer.from('new file'))
    expect(await readFile(join(root, 'task.md'))).toEqual(Buffer.from('new file'))
  })

  it.each(['ordinary', 'plan', 'ask'] as const)('rejects a linked leaf in %s mode and preserves its destination bytes', async (mode) => {
    const external = join(outside, 'sentinel.md')
    const file = join(root, 'plan.md')
    await writeFile(external, original)
    await symlink(external, file)
    expect((await edit(patch(update(file)), mode === 'ordinary' ? undefined : mode)).result.isError).toBe(true)
    expect(await readFile(external)).toEqual(original)
    expect(await readFile(file)).toEqual(original)
    expect((await lstat(file)).isSymbolicLink()).toBe(true)
  })

  it('rejects an artifact link chain without changing the external file', async () => {
    const external = join(outside, 'sentinel.md')
    const intermediate = join(outside, 'second.md')
    await writeFile(external, original)
    await symlink(external, intermediate)
    await symlink(intermediate, join(root, 'plan.md'))
    expect((await edit(patch(update('plan.md')), 'plan')).result.isError).toBe(true)
    expect(await readFile(external)).toEqual(original)
    expect(await readFile(intermediate)).toEqual(original)
  })

  it('fails closed for a symlink loop and leaves a second intended target unchanged', async () => {
    const safe = join(root, 'task.md')
    await writeFile(safe, original)
    await symlink('second.md', join(root, 'plan.md'))
    await symlink('plan.md', join(root, 'second.md'))
    expect((await edit(patch(update('task.md'), update('plan.md')), 'plan')).result.isError).toBe(true)
    expect(await readFile(safe)).toEqual(original)
    expect((await lstat(join(root, 'plan.md'))).isSymbolicLink()).toBe(true)
    expect((await lstat(join(root, 'second.md'))).isSymbolicLink()).toBe(true)
  })

  it.each(['artifacts', 'chat'] as const)('rejects a linked %s directory, including creation of a missing file', async (level) => {
    const linked = level === 'artifacts' ? root : join(root, '..')
    const destination = level === 'artifacts' ? outside : join(outside, 'artifacts')
    if (level === 'chat') await mkdir(destination)
    const external = join(destination, 'sentinel.md')
    await writeFile(external, original)
    await rm(linked, { recursive: true })
    await symlink(outside, linked)
    expect((await edit(patch(add('plan.md')), 'plan')).result.isError).toBe(true)
    await expect(lstat(join(destination, 'plan.md'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(external)).toEqual(original)
  })

  it('fails closed when a parent cannot be resolved, before editing the valid file', async () => {
    const readable = join(root, 'plan.md')
    const nonDirectory = join(project, 'leaf')
    await Promise.all([writeFile(readable, original), writeFile(nonDirectory, original)])
    expect((await edit(patch(update(readable), add(join(nonDirectory, 'file.md'))))).result.isError).toBe(true)
    expect(await readFile(readable)).toEqual(original)
    expect(await readFile(nonDirectory)).toEqual(original)
  })

  it.each(['deny', 'allow'] as const)('waits for a single decision on the full mixed patch, then applies %s', async (decision) => {
    const artifact = join(root, 'plan.md')
    const file = join(project, 'work.txt')
    const fresh = join(project, 'fresh.txt')
    await Promise.all([writeFile(artifact, original), writeFile(file, original)])
    const operation = edit(patch(update(artifact), update(file), add(fresh)))
    await decide(decision, async () => {
      expect(await readFile(artifact)).toEqual(original)
      expect(await readFile(file)).toEqual(original)
      await expect(lstat(fresh)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(session.doc.items.filter((entry) => entry.kind === 'tool' && entry.approval)).toHaveLength(1)
    })
    const result = await operation
    if (decision === 'deny') {
      expect(result.result.isError).toBe(true)
      expect(await readFile(artifact)).toEqual(original)
      expect(await readFile(file)).toEqual(original)
      await expect(lstat(fresh)).rejects.toMatchObject({ code: 'ENOENT' })
    } else {
      expect(result.result.isError).toBeUndefined()
      expect(await readFile(artifact)).toEqual(updated)
      expect(await readFile(file)).toEqual(updated)
      expect(await readFile(fresh)).toEqual(Buffer.from('new file'))
    }
  })

  it('keeps ordinary in-workspace edits and creation working in accept-edits mode', async () => {
    env.permissionMode = 'accept-edits'
    const file = join(project, 'work.txt')
    const fresh = join(project, 'nested', 'fresh.txt')
    await writeFile(file, original)
    expect((await edit(patch(update(file), add(fresh)))).result.isError).toBeUndefined()
    expect(await readFile(file)).toEqual(updated)
    expect(await readFile(fresh)).toEqual(Buffer.from('new file'))
  })

  it('validates the move destination and waits for approval before removing the source', async () => {
    const source = join(root, 'plan.md')
    const destination = join(project, 'moved.md')
    await writeFile(source, original)
    const operation = edit(patch(`*** Update File: ${source}\n*** Move to: ${destination}\n@@\n-baseline\n+edited`))
    await decide('allow', async () => {
      expect(await readFile(source)).toEqual(original)
      await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' })
    })
    expect((await operation).result.isError).toBeUndefined()
    expect(await readFile(destination)).toEqual(updated)
    await expect(lstat(source)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('offers no exemption for another chat artifact or a sibling directory with the same prefix', async () => {
    const other = join(fixture.home, '.galaxy', 'chat-other', 'artifacts')
    const sibling = join(root, '..', 'artifacts-backup')
    await Promise.all([mkdir(other, { recursive: true }), mkdir(sibling)])
    const files = [join(other, 'plan.md'), join(sibling, 'plan.md')]
    await Promise.all(files.map((file) => writeFile(file, original)))
    const operation = edit(patch(...files.map(update)))
    await decide('deny')
    expect((await operation).result.isError).toBe(true)
    for (const file of files) expect(await readFile(file)).toEqual(original)
  })

  it('rechecks the whole bound patch when the target changes during approval', async () => {
    const artifact = join(root, 'plan.md')
    const file = join(project, 'work.txt')
    const saved = join(project, 'before.txt')
    const external = join(outside, 'sentinel.md')
    await Promise.all([artifact, file, external].map((path) => writeFile(path, original)))
    const operation = edit(patch(update(artifact), update(file)))
    await decide('allow', async () => {
      await rename(file, saved)
      await symlink(external, file)
    })
    expect((await operation).result.isError).toBe(true)
    for (const path of [artifact, external, saved, file]) expect(await readFile(path)).toEqual(original)
  })

  it('does not truncate a replacement inode inserted immediately before opening for write', async () => {
    const artifact = join(root, 'plan.md')
    const saved = join(root, 'before.md')
    await writeFile(artifact, original)
    fixture.beforeWriteOpen = async (path) => {
      expect(path).toBe(artifact)
      await rename(artifact, saved)
      await writeFile(artifact, original)
    }
    expect((await edit(patch(update('plan.md')), 'plan')).result.isError).toBe(true)
    expect(await readFile(artifact)).toEqual(original)
    expect(await readFile(saved)).toEqual(original)
  })

  it('keeps external bytes intact if an artifact parent changes immediately before opening for write', async () => {
    const artifact = join(root, 'plan.md')
    const saved = join(root, '..', 'before')
    const external = join(outside, 'plan.md')
    await Promise.all([writeFile(artifact, original), writeFile(external, original)])
    fixture.beforeWriteOpen = async (path) => {
      expect(path).toBe(artifact)
      await rename(root, saved)
      await symlink(outside, root)
    }
    expect((await edit(patch(update('plan.md')), 'plan')).result.isError).toBe(true)
    expect(await readFile(external)).toEqual(original)
    expect(await readFile(join(saved, 'plan.md'))).toEqual(original)
  })

  it('does not overwrite a file that appears immediately before exclusive creation', async () => {
    const artifact = join(root, 'plan.md')
    fixture.beforeWriteOpen = async (path) => {
      expect(path).toBe(artifact)
      await writeFile(artifact, original)
    }
    expect((await edit(patch(add('plan.md')), 'plan')).result.isError).toBe(true)
    expect(await readFile(artifact)).toEqual(original)
  })
})
