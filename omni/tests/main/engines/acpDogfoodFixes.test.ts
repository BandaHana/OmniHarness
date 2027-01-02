import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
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

import {
  acpPermissionFingerprint,
  createInFlightPermissionTracker,
  isBridgeCall,
  isBridgePermissionCall,
  parseAcpUsageUpdate
} from '../../../src/main/engines/acp'
import { bridgeToolDescriptor } from '../../../src/main/services/bridge'

const srcRoot = resolve(import.meta.dirname, '../../../src')

describe('C6-06 Safe ACP dogfood fixes', () => {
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

    for (const title of ['Edit src/a.ts', 'MCP Tool: Edit', 'MCP Tool Read', 'MCP Tool: Read', 'other:Read', 'Read README.md', 'galaxy/UnknownTool']) {
      expect(isBridgeCall({ title }), title).toBe(false)
    }
    expect(isBridgeCall({ title: 'Tool', _meta: { serverName: 'other', toolName: 'Read' } })).toBe(false)
  })

  it('matches structured Antigravity call_mcp_tool wrappers only for registered Galaxy bridge tools', () => {
    const fullCatalog = new Set(['Read', 'Grep', 'Glob', 'List', 'Edit', 'Bash'])
    for (const toolName of fullCatalog) {
      expect(
        isBridgeCall({
          name: 'call_mcp_tool',
          kind: 'execute',
          title: `MCP Tool ${toolName}`,
          args: { ServerName: 'galaxy', ToolName: toolName, Arguments: { path: 'alpha.txt' } },
          rawInput: { ServerName: 'galaxy', ToolName: toolName, Arguments: { path: 'alpha.txt' } }
        }, fullCatalog),
        toolName
      ).toBe(true)
    }

    // Third-party MCP server with identical title and kind must NOT match.
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool Read',
        args: { ServerName: 'other_srv', ToolName: 'Read', Arguments: { path: 'alpha.txt' } },
        rawInput: { ServerName: 'other_srv', ToolName: 'Read', Arguments: { path: 'alpha.txt' } }
      }, fullCatalog)
    ).toBe(false)

    // Non-call_mcp_tool wrapper must NOT spoof ServerName/ToolName via rawInput.
    expect(
      isBridgeCall({
        name: 'bash',
        kind: 'execute',
        title: 'MCP Tool Read',
        rawInput: { ServerName: 'galaxy', ToolName: 'Read', Arguments: { path: 'alpha.txt' } }
      }, fullCatalog)
    ).toBe(false)

    // Mismatched rawInput vs args must fail closed.
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool Read',
        args: { ServerName: 'galaxy', ToolName: 'Read' },
        rawInput: { ServerName: 'other_srv', ToolName: 'Read' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool Read',
        args: { ServerName: 'galaxy', ToolName: 'Read' },
        rawInput: { ServerName: 'galaxy', ToolName: 'Edit' }
      }, fullCatalog)
    ).toBe(false)

    // Case-sensitive exact catalog check and restricted empty catalog.
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool read',
        rawInput: { ServerName: 'galaxy', ToolName: 'read' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool Read',
        rawInput: { ServerName: 'galaxy', ToolName: 'Read' }
      }, new Set())
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        kind: 'execute',
        title: 'MCP Tool Unknown',
        rawInput: { ServerName: 'galaxy', ToolName: 'Unknown' }
      }, fullCatalog)
    ).toBe(false)
  })

  it('prioritizes structured identity and fails closed on conflicts across title, name, _meta, rawInput, and args', () => {
    const fullCatalog = new Set(['Read', 'Grep', 'Glob', 'List', 'Edit', 'Bash', 'Delete'])

    // Conflicting _meta vs misleading title
    expect(isBridgeCall({ title: 'galaxy:Read', _meta: { serverName: 'other_srv', toolName: 'Read' } }, fullCatalog)).toBe(false)
    expect(isBridgeCall({ title: 'galaxy:Read', _meta: { serverName: 'galaxy', toolName: 'Edit' } }, fullCatalog)).toBe(false)
    expect(isBridgeCall({ title: 'galaxy:Read', _meta: { toolName: 'Delete' } }, fullCatalog)).toBe(false)
    expect(isBridgeCall({ title: 'galaxy:Read', _meta: { serverName: 'other_srv', toolName: 'mcp__galaxy__Read' } }, fullCatalog)).toBe(false)
    expect(isBridgeCall({ title: 'galaxy:Read', _meta: { serverName: '' } }, fullCatalog)).toBe(false)

    // Conflicting call_mcp_tool vs title or _meta
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'galaxy:Read',
        rawInput: { ServerName: 'other_srv', ToolName: 'Read' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'galaxy:Read',
        rawInput: { ServerName: 'galaxy', ToolName: 'Edit' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'galaxy:Read'
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'MCP Tool Read',
        rawInput: { ServerName: 'galaxy', ToolName: 'Read' },
        _meta: { serverName: 'other_srv', toolName: 'Read' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'MCP Tool Read',
        rawInput: { ServerName: 'galaxy', ToolName: 'Read' },
        _meta: { serverName: 'galaxy', toolName: 'Edit' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        name: 'call_mcp_tool',
        title: 'galaxy:Edit',
        rawInput: { ServerName: 'galaxy', ToolName: 'Read' }
      }, fullCatalog)
    ).toBe(false)

    // Conflicting concrete name or wrapped rawInput/args on non-call_mcp_tool
    expect(isBridgeCall({ name: 'bash', title: 'galaxy:Read' }, fullCatalog)).toBe(false)
    expect(isBridgeCall({ name: 'galaxy:Edit', title: 'galaxy:Read' }, fullCatalog)).toBe(false)
    expect(
      isBridgeCall({
        title: 'galaxy:Read',
        rawInput: { ServerName: 'other_srv', ToolName: 'Read' }
      }, fullCatalog)
    ).toBe(false)
    expect(
      isBridgeCall({
        title: 'galaxy:Read',
        args: { ServerName: 'galaxy', ToolName: 'Edit' }
      }, fullCatalog)
    ).toBe(false)

    // Reused bridge toolCallId with conflicting identity fields must fail closed
    const recordedIds = new Set(['call_1'])
    expect(isBridgePermissionCall({ toolCallId: 'call_1' }, fullCatalog, recordedIds)).toBe(true)
    expect(
      isBridgePermissionCall({ toolCallId: 'call_1', name: 'bash', title: 'rm -rf /' }, fullCatalog, recordedIds)
    ).toBe(false)
    expect(
      isBridgePermissionCall({
        toolCallId: 'call_1',
        name: 'call_mcp_tool',
        rawInput: { ServerName: 'other_srv', ToolName: 'Read' }
      }, fullCatalog, recordedIds)
    ).toBe(false)
    expect(
      isBridgePermissionCall({
        toolCallId: 'call_1',
        _meta: { serverName: 'other_srv', toolName: 'Read' }
      }, fullCatalog, recordedIds)
    ).toBe(false)
    expect(
      isBridgePermissionCall({ toolCallId: 'call_1', title: 'Edit src/a.ts' }, fullCatalog, recordedIds)
    ).toBe(false)
  })

  it('restricts title-only bridge matching to timeline deduplication and never permission bypass', () => {
    const fullCatalog = new Set(['Read', 'Grep', 'Glob', 'List', 'Edit', 'Bash'])
    for (const title of [
      'galaxy:Read',
      'galaxy/Read',
      'mcp__galaxy__Read',
      'mcp_galaxy_Read',
      'MCP Tool: galaxy/Read',
      'MCP Tool: galaxy:Read',
      'galaxy:Edit'
    ]) {
      // Timeline display deduplication remains active.
      expect(isBridgeCall({ title }, fullCatalog), `default ${title}`).toBe(true)
      expect(isBridgeCall({ title }, fullCatalog, { allowTitleFallback: true }), `dedupe ${title}`).toBe(true)
      // Permission bypass MUST reject title-only matches.
      expect(isBridgeCall({ title }, fullCatalog, { allowTitleFallback: false }), `auth ${title}`).toBe(false)
      expect(isBridgePermissionCall({ title }, fullCatalog, new Set()), `perm ${title}`).toBe(false)
    }

    // Structured bridge identities MUST still pass both strict check and permission check.
    for (const call of [
      { name: 'call_mcp_tool', title: 'MCP Tool Read', rawInput: { ServerName: 'galaxy', ToolName: 'Read' } },
      { title: 'Tool', _meta: { serverName: 'galaxy', toolName: 'Read' } },
      { title: 'Tool', _meta: { toolName: 'mcp__galaxy__Grep' } },
      { name: 'mcp__galaxy__Read', title: 'Read' }
    ]) {
      expect(isBridgeCall(call, fullCatalog, { allowTitleFallback: false })).toBe(true)
      expect(isBridgePermissionCall(call, fullCatalog, new Set())).toBe(true)
    }

    const acp = readFileSync(resolve(srcRoot, 'main/engines/acp.ts'), 'utf8')
    expect(acp).toContain('if (structuredBridge) bridgeCallIds.add(callId)')
    expect(acp).toContain('if (callId) skipped.delete(callId)')
    expect(acp).toContain("applyToolCall({ ...call, status: 'pending' }, false)")
  })

  it('never passes verifiedReadOnly for non-bridge ACP calls and keeps restricted ahead of bridge checks', () => {
    const acp = readFileSync(resolve(srcRoot, 'main/engines/acp.ts'), 'utf8')
    const reqPermIdx = acp.indexOf("case 'session/request_permission':")
    const fsReadIdx = acp.indexOf("case 'fs/read_text_file':", reqPermIdx)
    const restrictedIdx = acp.indexOf('if (restricted) {', reqPermIdx)
    const bridgeIdx = acp.indexOf('if (isBridgePermissionCall(call,', reqPermIdx)
    expect(reqPermIdx).toBeGreaterThan(-1)
    expect(restrictedIdx).toBeGreaterThan(reqPermIdx)
    expect(bridgeIdx).toBeGreaterThan(restrictedIdx)
    expect(acp.slice(reqPermIdx, fsReadIdx)).not.toContain('verifiedReadOnly')
  })

  it('includes args and payload fields in canonical permission fingerprints and coalesces only in-flight calls', async () => {
    const base = {
      name: 'execute',
      kind: 'execute',
      title: 'Run tool',
      rawInput: {},
      args: { a: 1, b: 2 },
      _meta: { origin: 'acp' },
      locations: [{ path: 'alpha.txt' }],
      content: [{ type: 'text', text: 'v1' }]
    }
    const reordered = {
      ...base,
      args: { b: 2, a: 1 }
    }
    expect(acpPermissionFingerprint(base, 'auto', '/ws')).toBe(acpPermissionFingerprint(reordered, 'auto', '/ws'))
    expect(acpPermissionFingerprint({ ...base, args: { a: 1, b: 3 } }, 'auto', '/ws')).not.toBe(
      acpPermissionFingerprint(base, 'auto', '/ws')
    )
    expect(acpPermissionFingerprint({ ...base, _meta: { origin: 'other' } }, 'auto', '/ws')).not.toBe(
      acpPermissionFingerprint(base, 'auto', '/ws')
    )
    expect(acpPermissionFingerprint({ ...base, content: [{ type: 'text', text: 'v2' }] }, 'auto', '/ws')).not.toBe(
      acpPermissionFingerprint(base, 'auto', '/ws')
    )
    expect(acpPermissionFingerprint(base, 'ask', '/ws')).not.toBe(acpPermissionFingerprint(base, 'auto', '/ws'))
    expect(acpPermissionFingerprint(base, 'auto', '/other')).not.toBe(acpPermissionFingerprint(base, 'auto', '/ws'))

    // Coalesces concurrent identical in-flight requests, but does NOT coalesce differing args or cache settled calls.
    const tracker = createInFlightPermissionTracker()
    let calls = 0
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })

    const keyA = `call_edit\0${acpPermissionFingerprint(base, 'auto', '/ws')}`
    const keyB = `call_edit\0${acpPermissionFingerprint({ ...base, args: { a: 1, b: 9 } }, 'auto', '/ws')}`

    const p1 = tracker.run(keyA, async () => { calls++; await firstGate; return true })
    const p2 = tracker.run(keyA, async () => { calls++; return false })
    const pDiffArgs = tracker.run(keyB, async () => { calls++; return false })
    expect(calls).toBe(2)

    releaseFirst()
    expect(await p1).toBe(true)
    expect(await p2).toBe(true)
    expect(await pDiffArgs).toBe(false)

    // After settling, reusing the exact same key MUST re-evaluate (no cached approval for edits/bash).
    const pAfter = tracker.run(keyA, async () => { calls++; return false })
    expect(await pAfter).toBe(false)
    expect(calls).toBe(3)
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
