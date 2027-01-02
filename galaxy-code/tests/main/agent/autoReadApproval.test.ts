import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ root: '', userData: '' }))

vi.mock('electron', () => ({
  app: {
    getPath: () => fixture.userData || join(fixture.root || tmpdir(), 'data'),
    getAppPath: () => process.cwd()
  },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {},
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  nativeImage: {},
  session: {},
  WebContentsView: {},
  net: {},
  desktopCapturer: {},
  globalShortcut: {},
  screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

import { extractReadPaths, gate, isPathInsideWorkspace, outsideReadApproval } from '../../../src/main/agent/approval'
import { Session } from '../../../src/main/agent/session'
import { runTool, type ToolEnv } from '../../../src/main/tools'
import { editTool, globTool, grepTool, listTool, readTool } from '../../../src/main/tools/fs'
import type { ChatDoc } from '../../../src/main/store'
import type { PermissionMode, ToolItem } from '@shared/types'

function makeSession(cwd: string, permissionMode: PermissionMode = 'auto', restricted = false) {
  const doc: ChatDoc = {
    id: 'chat_auto_read_test',
    items: [],
    engine: { sessionAllow: [] },
    usage: { inputTokens: 0, outputTokens: 0, cost: 0 }
  } as unknown as ChatDoc
  const chat = {
    id: 'chat_auto_read_test',
    projectId: 'proj_test',
    title: 'Auto Read Test',
    modelKey: 'Antigravity:acp',
    permissionMode,
    effort: null,
    ultra: false,
    fast: false,
    ultrafast: false,
    status: 'running' as const,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    worktree: restricted
      ? {
          path: cwd,
          branch: 'test/restricted',
          restricted: {
            workspaceId: 'ws_restricted',
            taskId: 'chat_auto_read_test',
            projectId: 'proj_test',
            runtimeId: 'opencode-acp' as const,
            rootDevice: '1',
            rootInode: '1'
          }
        }
      : { path: cwd, branch: 'test/local' }
  }
  const session = new Session(chat, () => {}, () => {}, doc)
  session.cwd = async () => cwd
  session.controller = new AbortController()
  const requestApproval = vi.spyOn(session, 'requestApproval').mockResolvedValue({ allowed: false, note: 'denied in test' })
  return { session, requestApproval }
}

function makeToolEnv(session: Session, cwd: string, permissionMode: PermissionMode = 'auto'): ToolEnv {
  return {
    session,
    cwd,
    signal: session.controller!.signal,
    permissionMode,
    skills: []
  }
}

describe('Auto-mode workspace read approval boundaries', () => {
  let root = ''
  let workspace = ''
  let outside = ''
  let insideFile = ''
  let outsideFile = ''
  let escapeFileLink = ''
  let escapeDirLink = ''
  let brokenLink = ''

  beforeAll(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'omni-auto-read-test-')))
    fixture.root = root
    fixture.userData = join(root, 'userdata')
    workspace = join(root, 'workspace')
    outside = join(root, 'outside')
    await mkdir(fixture.userData, { recursive: true })
    await mkdir(workspace, { recursive: true })
    await mkdir(outside, { recursive: true })
    insideFile = join(workspace, 'alpha.txt')
    outsideFile = join(outside, 'secret.txt')
    escapeFileLink = join(workspace, 'escape.txt')
    escapeDirLink = join(workspace, 'outside_dir')
    brokenLink = join(workspace, 'broken.txt')
    await writeFile(insideFile, 'ALPHA_TOKEN_111\n', 'utf8')
    await writeFile(join(workspace, 'beta.txt'), 'BETA_TOKEN_222\n', 'utf8')
    await writeFile(outsideFile, 'SECRET_TOKEN_999\n', 'utf8')
    await symlink(outsideFile, escapeFileLink)
    await symlink(outside, escapeDirLink)
    await symlink(join(outside, 'missing.txt'), brokenLink)
  })

  afterAll(async () => {
    if (root) await rm(root, { recursive: true, force: true })
  })

  it('validates workspace paths with symlink resolution and flags invalid entries', async () => {
    expect(await isPathInsideWorkspace(workspace, 'alpha.txt')).toBe(true)
    expect(await isPathInsideWorkspace(workspace, insideFile)).toBe(true)
    expect(await isPathInsideWorkspace(workspace, '../outside/secret.txt')).toBe(false)
    expect(await isPathInsideWorkspace(workspace, escapeFileLink)).toBe(false)
    expect(await isPathInsideWorkspace(workspace, join(escapeDirLink, 'secret.txt'))).toBe(false)
    expect(await isPathInsideWorkspace(workspace, brokenLink)).toBe(false)
    expect(await isPathInsideWorkspace(workspace, '')).toBe(false)
    expect(await isPathInsideWorkspace(workspace, '   ')).toBe(false)
    expect(await isPathInsideWorkspace(workspace, 'alpha.txt\0.png')).toBe(false)

    expect(extractReadPaths({ input: { path: 'alpha.txt' } })).toEqual({ paths: ['alpha.txt'], invalid: false })
    expect(extractReadPaths({ args: { path: outsideFile } })).toEqual({ paths: [outsideFile], invalid: false })
    expect(extractReadPaths({ input: { path: '   ' } }).invalid).toBe(true)
    expect(extractReadPaths({ input: { path: 123 } }).invalid).toBe(true)
    expect(extractReadPaths({ input: {} }, [{ path: insideFile }])).toEqual({ paths: [insideFile], invalid: false })
    expect(extractReadPaths({ input: {} }, [{ notPath: true } as unknown as { path?: unknown }]).invalid).toBe(true)
  })

  it('outsideReadApproval allows workspace reads and fails closed on outside, symlink-escape, broken-symlink, and invalid paths', async () => {
    expect(await outsideReadApproval(workspace, 'alpha.txt', 'Read', { path: 'alpha.txt' }, { requirePath: true })).toBeNull()
    expect(await outsideReadApproval(workspace, undefined, 'List', {})).toBeNull()
    expect(await outsideReadApproval(workspace, undefined, 'Grep', { pattern: 'ALPHA' })).toBeNull()
    expect(await outsideReadApproval(workspace, undefined, 'Glob', { pattern: '*.txt' })).toBeNull()

    expect(await outsideReadApproval(workspace, undefined, 'Read', {}, { requirePath: true })).not.toBeNull()
    expect((await outsideReadApproval(workspace, undefined, 'Read', {}, { requirePath: true }))?.sessionKey).toBeUndefined()
    expect((await outsideReadApproval(workspace, '', 'Read', { path: '' }, { requirePath: true }))?.sessionKey).toBeUndefined()
    expect((await outsideReadApproval(workspace, '   ', 'Read', { path: '   ' }, { requirePath: true }))?.sessionKey).toBeUndefined()
    expect((await outsideReadApproval(workspace, 'a\0b', 'Read', { path: 'a\0b' }, { requirePath: true }))?.sessionKey).toBeUndefined()
    expect((await outsideReadApproval(workspace, outsideFile, 'Read', { path: outsideFile }))?.action.inside_workspace).toBe(false)
    expect((await outsideReadApproval(workspace, escapeFileLink, 'Read', { path: escapeFileLink }))?.action.inside_workspace).toBe(false)
    expect((await outsideReadApproval(workspace, join(escapeDirLink, 'secret.txt'), 'Read', { path: join(escapeDirLink, 'secret.txt') }))?.action.inside_workspace).toBe(false)
    expect((await outsideReadApproval(workspace, brokenLink, 'Read', { path: brokenLink }))?.action.inside_workspace).toBe(false)
  })

  it('runs consecutive workspace Read/Grep/Glob/List via runTool with zero approvals in Auto mode', async () => {
    const { session, requestApproval } = makeSession(workspace, 'auto')
    const env = makeToolEnv(session, workspace, 'auto')
    const tools = [readTool, grepTool, globTool, listTool]

    const r1 = await runTool(tools, env, 'Read', { path: 'alpha.txt' })
    const r2 = await runTool(tools, env, 'Read', { path: 'beta.txt' })
    const r3 = await runTool(tools, env, 'List', { path: '.' })
    const r4 = await runTool(tools, env, 'Grep', { pattern: 'ALPHA', path: '.' })
    const r5 = await runTool(tools, env, 'Glob', { pattern: '*.txt', path: '.' })

    expect(r1.result.text).toContain('ALPHA_TOKEN_111')
    expect(r2.result.text).toContain('BETA_TOKEN_222')
    expect(r3.result.text).toContain('alpha.txt')
    expect(r4.result.text).toContain('alpha.txt')
    expect(r5.result.text).toContain('beta.txt')
    expect(requestApproval).toHaveBeenCalledTimes(0)
  })

  it('blocks outside-workspace and symlink-escaping Read via runTool in Auto mode', async () => {
    const { session, requestApproval } = makeSession(workspace, 'auto')
    const env = makeToolEnv(session, workspace, 'auto')
    const tools = [readTool]

    const rOutside = await runTool(tools, env, 'Read', { path: outsideFile })
    const rEscape = await runTool(tools, env, 'Read', { path: escapeFileLink })
    const rDirEscape = await runTool(tools, env, 'Read', { path: join(escapeDirLink, 'secret.txt') })
    const rBroken = await runTool(tools, env, 'Read', { path: brokenLink })

    expect(rOutside.result.isError).toBe(true)
    expect(rEscape.result.isError).toBe(true)
    expect(rDirEscape.result.isError).toBe(true)
    expect(rBroken.result.isError).toBe(true)
    expect(requestApproval).toHaveBeenCalledTimes(4)
  })

  it('auto-allows only verifiedReadOnly workspace reads in Auto mode and enforces Ask, requireUser, and identity checks', async () => {
    const addItem = (session: Session, kind: ToolItem['tool'], title = 'read') =>
      session.add<ToolItem>({ kind: 'tool', tool: kind, name: kind, title, input: { path: 'alpha.txt' }, status: 'pending' }).id

    // Allowed: auto + verifiedReadOnly + explicit workspace path
    {
      const { session, requestApproval } = makeSession(workspace, 'auto')
      const itemId = addItem(session, 'read')
      const res = await gate(session, 'auto', {
        itemId,
        kind: 'read',
        verifiedReadOnly: true,
        action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' } }
      })
      expect(res.allowed).toBe(true)
      expect(requestApproval).toHaveBeenCalledTimes(0)
      expect(session.item<ToolItem>(itemId)?.meta?.autoApproved).toBe(true)
    }

    // Ask mode still asks even with verifiedReadOnly
    {
      const { session, requestApproval } = makeSession(workspace, 'ask')
      const itemId = addItem(session, 'read')
      const res = await gate(session, 'ask', {
        itemId,
        kind: 'read',
        verifiedReadOnly: true,
        action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' } }
      })
      expect(res.allowed).toBe(false)
      expect(requestApproval).toHaveBeenCalledTimes(1)
    }

    // requireUser forces approval even in auto and full modes (including read-only bash)
    for (const mode of ['auto', 'full'] as const) {
      const { session, requestApproval } = makeSession(workspace, mode)
      const itemId = addItem(session, 'read')
      const res = await gate(session, mode, {
        itemId,
        kind: 'read',
        verifiedReadOnly: true,
        requireUser: true,
        action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' } }
      })
      expect(res.allowed).toBe(false)
      expect(requestApproval).toHaveBeenCalledTimes(1)

      const bashId = addItem(session, 'bash', 'cat alpha.txt')
      const bashRes = await gate(session, mode, {
        itemId: bashId,
        kind: 'bash',
        requireUser: true,
        action: { tool: 'bash', working_directory: workspace, command: 'cat alpha.txt' }
      })
      expect(bashRes.allowed).toBe(false)
      expect(requestApproval).toHaveBeenCalledTimes(2)
    }

    // Missing verifiedReadOnly, empty path, outside path, symlink escape, mismatched cwd, or restricted worktree fail closed
    const failingCases: Array<{
      name: string
      restricted?: boolean
      kind: ToolItem['tool']
      verifiedReadOnly?: boolean
      action: Record<string, unknown>
    }> = [
      { name: 'not verified', kind: 'read', verifiedReadOnly: false, action: { tool: 'other', working_directory: workspace, input: { path: 'alpha.txt' } } },
      { name: 'omitted verifiedReadOnly (read)', kind: 'read', action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' } } },
      { name: 'omitted verifiedReadOnly (search/grep)', kind: 'grep', action: { tool: 'search', working_directory: workspace, input: { path: 'alpha.txt' } } },
      { name: 'outside path in args', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' }, args: { path: outsideFile } } },
      { name: 'empty path', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: {} } },
      { name: 'outside path', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: { path: outsideFile } } },
      { name: 'symlink escape', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: { path: escapeFileLink } } },
      { name: 'broken symlink', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: { path: brokenLink } } },
      { name: 'workspace mismatch', kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: outside, input: { path: 'alpha.txt' } } },
      { name: 'restricted worktree', restricted: true, kind: 'read', verifiedReadOnly: true, action: { tool: 'read', working_directory: workspace, input: { path: 'alpha.txt' } } },
      { name: 'edit kind never auto-read', kind: 'edit', verifiedReadOnly: true, action: { tool: 'edit', working_directory: workspace, input: { path: 'alpha.txt' } } },
      { name: 'bash kind never auto-read', kind: 'bash', verifiedReadOnly: true, action: { tool: 'execute', working_directory: workspace, input: { path: 'alpha.txt' } } }
    ]

    for (const tc of failingCases) {
      const { session, requestApproval } = makeSession(workspace, 'auto', tc.restricted)
      const itemId = addItem(session, tc.kind)
      const res = await gate(session, 'auto', {
        itemId,
        kind: tc.kind,
        verifiedReadOnly: tc.verifiedReadOnly,
        action: tc.action
      })
      expect(res.allowed, tc.name).toBe(false)
      expect(requestApproval, tc.name).toHaveBeenCalledTimes(1)
    }
  })

  it('keeps controlled Edit requiring fresh interactive user approval even in Auto and Full modes', async () => {
    for (const mode of ['auto', 'full'] as const) {
      const { session, requestApproval } = makeSession(workspace, mode)
      const execution = {
        taskId: 'exec_test',
        generation: 1,
        permission: 'controlled-edit' as const,
        validate: vi.fn(async () => {}),
        assertActive: () => {},
        record: vi.fn(async () => {})
      } as unknown as NonNullable<ToolEnv['execution']>
      const env: ToolEnv = {
        ...makeToolEnv(session, workspace, mode),
        execution,
        runtimeId: 'galaxy-native'
      }
      const patch = [
        '*** Begin Patch',
        '*** Update File: alpha.txt',
        '@@',
        '-ALPHA_TOKEN_111',
        '+EDITED_TOKEN_000',
        '*** End Patch'
      ].join('\n')
      const res = await runTool([editTool], env, 'Edit', { patch })
      expect(res.result.isError).toBe(true)
      expect(requestApproval).toHaveBeenCalledTimes(1)
      expect(requestApproval.mock.calls[0]?.[1]?.source).toBe('ask')
      expect(requestApproval.mock.calls[0]?.[1]?.sessionKey).toBeUndefined()
    }
  })
})
