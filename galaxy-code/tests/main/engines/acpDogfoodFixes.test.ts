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

import { isBridgeCall, parseAcpUsageUpdate } from '../../../src/main/engines/acp'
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

    for (const title of ['Edit src/a.ts', 'MCP Tool: Edit', 'other:Read', 'Read README.md', 'galaxy/UnknownTool']) {
      expect(isBridgeCall({ title }), title).toBe(false)
    }
    expect(isBridgeCall({ title: 'Tool', _meta: { serverName: 'other', toolName: 'Read' } })).toBe(false)
  })

  it('keeps restricted permission handling ahead of isBridgeCall so restricted mode is never bypassed', () => {
    const acp = readFileSync(resolve(srcRoot, 'main/engines/acp.ts'), 'utf8')
    const restrictedIdx = acp.indexOf('if (restricted) {')
    const bridgeIdx = acp.indexOf('if (isBridgeCall(call)')
    expect(restrictedIdx).toBeGreaterThan(-1)
    expect(bridgeIdx).toBeGreaterThan(restrictedIdx)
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
