import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { governedOpenCodeConfig, isRestrictedExternalPermission, RESTRICTED_OPENCODE_CONFIG, restrictedTaskPermission } from '../../../../src/main/omniharness/runtime/restrictedPolicy'
import { prepareRestrictedLaunch, restrictedSandboxProfile } from '../../../../src/main/omniharness/runtime/restrictedSandbox'

const run = promisify(execFile)

describe('restricted OpenCode launch policy', () => {
  it('denies native edits and shell in both governed scopes and exposes only the controlled host bridge', () => {
    for (const permission of ['read-only', 'controlled-edit'] as const) {
      const rules = JSON.parse(governedOpenCodeConfig(permission)).permissions as { action: string; effect: string }[]
      expect(rules).toContainEqual({ action: 'edit', resource: '*', effect: 'deny' })
      expect(rules).toContainEqual({ action: 'shell', resource: '*', effect: 'deny' })
      expect(rules.some((rule) => rule.action === 'galaxy_*' && rule.effect === 'allow')).toBe(permission === 'controlled-edit')
    }
    expect(restrictedTaskPermission({})).toBeUndefined()
    expect(() => restrictedTaskPermission({ proposalBinding: {} } as never)).toThrow()
    expect(() => restrictedTaskPermission({ execution: {} } as never)).toThrow()
  })

  it('requires the execution permission and positive generation to match the approved scope', () => {
    const assertActive = vi.fn()
    const turn = {
      execution: { taskId: 'task', generation: 1, permission: 'read-only', assertActive },
      proposalSignal: new AbortController().signal,
      proposalBinding: { executionWorktreeId: 'workspace', approvalScope: {
        runtimeId: 'opencode-acp', workspace: 'worktree', permission: 'read-only'
      } }
    }
    expect(restrictedTaskPermission(turn as never)).toBe('read-only')
    expect(assertActive).toHaveBeenCalledOnce()
    for (const execution of [
      { ...turn.execution, permission: 'controlled-edit' },
      { ...turn.execution, generation: 0 },
      { ...turn.execution, generation: -1 },
      { ...turn.execution, generation: NaN }
    ]) {
      expect(() => restrictedTaskPermission({ ...turn, execution } as never)).toThrow('verified task permission')
    }
    const cancelled = new AbortController()
    cancelled.abort()
    expect(() => restrictedTaskPermission({ ...turn, proposalSignal: cancelled.signal } as never)).toThrow()
  })

  it.runIf(process.platform === 'darwin').each(['read-only', 'controlled-edit'] as const)(
    'denies child writes, deletion, creation and shell for %s while allowing private state and worktree reads', async (permission) => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'governed-boundary-')))
    try {
      const root = join(base, 'root')
      const state = join(base, 'state')
      await mkdir(root)
      await writeFile(join(root, 'inside.txt'), 'original')
      const script = `
        const fs = require('node:fs'), cp = require('node:child_process'), path = require('node:path')
        const root = process.argv[1], state = process.env.TMPDIR, results = {}
        for (const [name, action] of Object.entries({
          read: () => fs.readFileSync(path.join(root, 'inside.txt'), 'utf8'),
          edit: () => fs.writeFileSync(path.join(root, 'inside.txt'), 'changed'),
          create: () => fs.writeFileSync(path.join(root, 'new.txt'), 'new'),
          remove: () => fs.unlinkSync(path.join(root, 'inside.txt')),
          shell: () => { const r = cp.spawnSync('/bin/sh', ['-c', 'exit 0']); if (r.error) throw r.error; return r.status },
          privateWrite: () => fs.writeFileSync(path.join(state, 'private.txt'), 'private')
        })) {
          try { results[name] = action() ?? 'ok' } catch (err) { results[name] = err.code }
        }
        process.stdout.write(JSON.stringify(results))
      `
      const launch = await prepareRestrictedLaunch({
        command: process.execPath, args: ['-e', script, root], root, state,
        config: governedOpenCodeConfig(permission), governed: true
      })
      const { stdout } = await run(launch.command, launch.args, { cwd: root, env: launch.env })
      const result = JSON.parse(stdout)
      expect(result.read).toBe('original')
      for (const key of ['edit', 'create', 'remove', 'shell']) expect(['EPERM', 'EACCES']).toContain(result[key])
      expect(result.privateWrite).toBe('ok')
      expect(await readFile(join(root, 'inside.txt'), 'utf8')).toBe('original')
      await expect(readFile(join(root, 'new.txt'), 'utf8')).rejects.toThrow()
    } finally {
      await rm(base, { recursive: true, force: true })
    }
  })
  it('denies external-directory permissions and requires explicit approval for edits and shell', () => {
    const rules = JSON.parse(RESTRICTED_OPENCODE_CONFIG).permissions as { action: string; effect: string }[]
    expect(rules.at(-1)).toEqual({ action: 'external_directory', resource: '*', effect: 'deny' })
    expect(rules).toContainEqual({ action: 'shell', resource: '*', effect: 'ask' })
    expect(rules).toContainEqual({ action: 'edit', resource: '*', effect: 'ask' })
    expect(isRestrictedExternalPermission({ kind: 'external_directory' }, '/work/root')).toBe(true)
    expect(isRestrictedExternalPermission({ rawInput: { path: '../source/file' } }, '/work/root')).toBe(true)
    expect(isRestrictedExternalPermission({ locations: [{ path: '/work/source/file' }] }, '/work/root')).toBe(true)
    expect(isRestrictedExternalPermission({ rawInput: { path: 'src/file' } }, '/work/root')).toBe(false)
  })

  it('rejects overlapping paths and control characters', () => {
    const input = { root: '/work/root', state: '/state', executable: '/usr/bin/true', source: '/source', worktreesParent: '/work' }
    expect(() => restrictedSandboxProfile({ ...input, state: '/work/root/state' })).toThrow()
    expect(() => restrictedSandboxProfile({ ...input, source: '/work' })).toThrow()
    expect(() => restrictedSandboxProfile({ ...input, executable: '/usr/bin/a\nb' })).toThrow()
    expect(restrictedSandboxProfile({ ...input, state: '/state/"quoted"' })).toContain('/state/\\"quoted\\"')
  })

  it.runIf(process.platform !== 'darwin')('fails closed when the macOS sandbox is unavailable', async () => {
    await expect(prepareRestrictedLaunch({
      command: process.execPath, args: [], root: '/workspace', state: '/state', config: RESTRICTED_OPENCODE_CONFIG
    })).rejects.toThrow('requires the macOS process sandbox')
  })

  it.runIf(process.platform === 'darwin')('enforces actual child access on files, links, Git metadata and sibling worktrees', async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'restricted-boundary-')))
    try {
      const source = join(base, 'source')
      const parent = join(base, 'worktrees')
      const root = join(parent, 'active "quoted"')
      const sibling = join(parent, 'other')
      const state = join(base, 'state')
      const outside = join(base, 'outside.txt')
      await Promise.all([mkdir(source), mkdir(root, { recursive: true }), mkdir(sibling, { recursive: true })])
      await Promise.all([
        writeFile(join(root, 'inside.txt'), 'inside'),
        writeFile(join(root, '.git'), 'gitdir: ' + source),
        writeFile(join(root, 'opencode.json'), '{"permissions":[]}'),
        writeFile(join(source, 'secret.txt'), 'source'),
        writeFile(join(sibling, 'secret.txt'), 'sibling'),
        writeFile(outside, 'outside')
      ])
      await symlink(join(source, 'secret.txt'), join(root, 'source-link'))
      await symlink(outside, join(root, 'outside-link'))
      const script = `
        const fs = require('node:fs')
        const paths = JSON.parse(process.argv[1])
        const results = {}
        for (const [name, path] of Object.entries(paths)) {
          try { results[name] = fs.readFileSync(path, 'utf8') } catch (err) { results[name] = err.code }
        }
        for (const [name, path] of Object.entries({insideWrite: paths.inside, outsideWrite: paths.outside,
          linkWrite: paths.outsideLink, configWrite: paths.config})) {
          try { fs.writeFileSync(path, 'written'); results[name] = 'ok' } catch (err) { results[name] = err.code }
        }
        process.stdout.write(JSON.stringify(results))
      `
      const paths = { inside: join(root, 'inside.txt'), git: join(root, '.git'), projectConfig: join(root, 'opencode.json'),
        config: join(state, 'config', 'opencode', 'service.json'), source: join(source, 'secret.txt'),
        sibling: join(sibling, 'secret.txt'), outside, sourceLink: join(root, 'source-link'), outsideLink: join(root, 'outside-link') }
      const launch = await prepareRestrictedLaunch({
        command: process.execPath, args: ['-e', script, JSON.stringify(paths)], root, state, source, worktreesParent: parent,
        config: RESTRICTED_OPENCODE_CONFIG
      })
      const { stdout } = await run(launch.command, launch.args, { cwd: root, env: launch.env })
      const result = JSON.parse(stdout)
      expect(result.inside).toBe('inside')
      expect(result.insideWrite).toBe('ok')
      for (const key of ['git', 'projectConfig', 'source', 'sibling', 'outside', 'sourceLink', 'outsideLink', 'outsideWrite', 'linkWrite', 'configWrite']) {
        expect(['EPERM', 'EACCES']).toContain(result[key])
      }
      expect(await readFile(outside, 'utf8')).toBe('outside')
    } finally {
      await rm(base, { recursive: true, force: true })
    }
  })

  it.runIf(process.platform === 'darwin')('isolates environment and rejects changed or redirected state', async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'restricted-state-')))
    try {
      const root = join(base, 'root')
      const state = join(base, 'state')
      await mkdir(root)
      vi.stubEnv('OPENCODE_SERVER_PASSWORD', 'sensitive')
      vi.stubEnv('OPENCODE_CONFIG', '/untrusted/config')
      vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'sensitive')
      const input = { command: process.execPath, args: [], root, state, config: RESTRICTED_OPENCODE_CONFIG }
      const launch = await prepareRestrictedLaunch(input)
      expect(launch.env.OPENCODE_SERVER_PASSWORD).toBeUndefined()
      expect(launch.env.OPENCODE_CONFIG).toBeUndefined()
      expect(launch.env.AWS_SECRET_ACCESS_KEY).toBeUndefined()
      expect(launch.env.OPENCODE_CONFIG_CONTENT).toBe(RESTRICTED_OPENCODE_CONFIG)
      expect(JSON.parse(await readFile(join(state, 'config', 'opencode', 'service.json'), 'utf8'))).toEqual({ disabled: true })
      expect((await prepareRestrictedLaunch(input)).env.HOME).toBe(launch.env.HOME)
      const file = join(base, 'file')
      await writeFile(file, 'not a directory')
      await expect(prepareRestrictedLaunch({ ...input, state: file })).rejects.toThrow()
      const link = join(base, 'link')
      await symlink(state, link)
      await expect(prepareRestrictedLaunch({ ...input, state: link })).rejects.toThrow()
      const config = join(state, 'config', 'opencode', 'service.json')
      await rm(config)
      await symlink(file, config)
      await expect(prepareRestrictedLaunch(input)).rejects.toThrow()
    } finally {
      vi.unstubAllEnvs()
      await rm(base, { recursive: true, force: true })
    }
  })
})
