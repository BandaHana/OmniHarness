import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const fixture = vi.hoisted(() => ({ root: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root || tmpdir(), 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

import { inferredReadKind, isBridgeCall, isWorkspaceReadCall, parseAcpUsageUpdate } from '../../../src/main/engines/acp'
import { bridgeToolDescriptor } from '../../../src/main/services/bridge'

describe('ACP dogfood fixes', () => {
  let workspace = ''
  let outside = ''
  let insideFile = ''
  let outsideFile = ''
  let escapeLink = ''

  beforeAll(async () => {
    fixture.root = await mkdtemp(join(tmpdir(), 'omni-acp-dogfood-'))
    workspace = join(fixture.root, 'workspace')
    outside = join(fixture.root, 'outside')
    await mkdir(workspace, { recursive: true })
    await mkdir(outside, { recursive: true })
    insideFile = join(workspace, 'README.md')
    outsideFile = join(outside, 'secret.txt')
    escapeLink = join(workspace, 'escape.txt')
    await writeFile(insideFile, 'hello', 'utf8')
    await writeFile(outsideFile, 'secret', 'utf8')
    await symlink(outsideFile, escapeLink)
  })

  afterAll(async () => {
    if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
  })

  it('matches Galaxy bridge calls strictly without waving unrelated edits through', () => {
    for (const title of [
      'galaxy:Read',
      'galaxy: Read',
      'galaxy/Read',
      'mcp__galaxy__Read',
      'mcp_galaxy_Read',
      'MCP Tool: galaxy/Read',
      'MCP Tool: galaxy:Read'
    ]) {
      expect(isBridgeCall({ title }), title).toBe(true)
    }

    expect(isBridgeCall({ title: 'Tool', _meta: { serverName: 'galaxy', toolName: 'Read' } })).toBe(true)
    expect(isBridgeCall({ title: 'Tool', _meta: { toolName: 'mcp__galaxy__Grep' } })).toBe(true)

    for (const title of ['Edit src/a.ts', 'MCP Tool: Edit', 'other:Read', 'Read README.md', 'galaxy/UnknownTool']) {
      expect(isBridgeCall({ title }), title).toBe(false)
    }
    expect(isBridgeCall({ title: 'Tool', _meta: { serverName: 'other', toolName: 'Read' } })).toBe(false)
  })

  it('infers read kinds and fails closed for missing, outside, or symlink-escaping paths', async () => {
    expect(inferredReadKind({ kind: 'read', title: 'Anything' })).toBe('read')
    expect(inferredReadKind({ kind: 'search', title: 'Anything' })).toBe('grep')
    expect(inferredReadKind({ kind: 'other', title: 'MCP Tool READ' })).toBe('read')
    expect(inferredReadKind({ kind: 'other', title: 'MCP Tool: Read' })).toBe('read')
    expect(inferredReadKind({ title: 'MCP Tool: Grep' })).toBe('grep')
    expect(inferredReadKind({ kind: 'edit', title: 'MCP Tool: Read' })).toBeNull()
    expect(inferredReadKind({ kind: 'other', title: 'MCP Tool: Edit' })).toBeNull()

    await expect(
      isWorkspaceReadCall({ kind: 'other', title: 'MCP Tool READ', rawInput: { path: 'README.md' } }, workspace)
    ).resolves.toBe(true)
    await expect(
      isWorkspaceReadCall({ kind: 'other', title: 'MCP Tool: Read', locations: [{ path: insideFile }] }, workspace)
    ).resolves.toBe(true)
    await expect(
      isWorkspaceReadCall({ kind: 'read', title: 'Read', rawInput: { path: insideFile } }, workspace)
    ).resolves.toBe(true)

    // Fail closed: no path, outside path, or symlink escaping workspace
    await expect(
      isWorkspaceReadCall({ kind: 'other', title: 'MCP Tool: Read', rawInput: {} }, workspace)
    ).resolves.toBe(false)
    await expect(
      isWorkspaceReadCall({ kind: 'other', title: 'MCP Tool: Read', rawInput: { path: outsideFile } }, workspace)
    ).resolves.toBe(false)
    await expect(
      isWorkspaceReadCall({ kind: 'other', title: 'MCP Tool: Read', rawInput: { path: escapeLink } }, workspace)
    ).resolves.toBe(false)
  })

  it('advertises readOnlyHint annotations for read-only bridge tools only', () => {
    for (const [name, kind] of [['Read', 'read'], ['Grep', 'grep'], ['Glob', 'glob'], ['List', 'list']] as const) {
      const desc = bridgeToolDescriptor({ name, kind, description: 'test', parameters: { type: 'object' } })
      expect(desc.annotations?.readOnlyHint, name).toBe(true)
      expect(desc.annotations?.destructiveHint, name).toBe(false)
    }

    for (const [name, kind] of [['Edit', 'edit'], ['Bash', 'bash']] as const) {
      const desc = bridgeToolDescriptor({ name, kind, description: 'test', parameters: { type: 'object' } })
      expect(desc.annotations, name).toBeUndefined()
    }
  })

  it('parses ACP usage_update used and context window size safely', () => {
    expect(parseAcpUsageUpdate({ used: 238037, size: 1000000 })).toEqual({ used: 238037, size: 1000000 })
    expect(parseAcpUsageUpdate({ used: 50000.4, contextWindow: 1048576 })).toEqual({ used: 50000, size: 1048576 })
    expect(parseAcpUsageUpdate({ limit: 500000 })).toEqual({ size: 500000 })
    expect(parseAcpUsageUpdate({ used: 0, size: -1 })).toEqual({})
    expect(parseAcpUsageUpdate({ used: Number.NaN, size: 'bad' })).toEqual({})
  })
})
