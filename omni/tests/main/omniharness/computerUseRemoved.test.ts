import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const fixture = vi.hoisted(() => ({
  root: '',
  ipcHandlers: new Map<string, (...args: unknown[]) => unknown>(),
  mockWindow: {
    id: 1,
    isDestroyed: () => false,
    on: () => {},
    once: () => {},
    off: () => {},
    removeListener: () => {},
    webContents: {
      send: () => {},
      on: () => {},
      getURL: () => ''
    }
  }
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => join(fixture.root, 'data'),
    getAppPath: () => resolve(__dirname, '../../..'),
    getVersion: () => '2.0.0'
  },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: { openExternal: async () => {}, openPath: async () => '', showItemInFolder: () => {} },
  BrowserWindow: {
    fromWebContents: () => fixture.mockWindow
  },
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showSaveDialog: async () => ({ canceled: true }), showMessageBox: async () => ({ response: 0 }) },
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
      fixture.ipcHandlers.set(channel, handler)
    }
  },
  nativeImage: { createFromBuffer: () => ({ toPNG: () => Buffer.alloc(0) }) },
  session: {},
  WebContentsView: {},
  net: {}
}))

import { ALL_TOOLS, BRIDGE_TOOLS, runTool, toolsForMode, toolsForSubagent } from '../../../src/main/tools'
import { browserTool, listTabsTool, userControlTool } from '../../../src/main/tools/galaxy'
import { bridge } from '../../../src/main/services/bridge'
import { NativeRuntimeAdapter, OpenCodeAcpAdapter } from '../../../src/main/omniharness/runtime/runtimeAdapter'
import { buildBridgeInstructions, buildSystemPrompt, inlineMentionsBlock } from '../../../src/main/agent/prompt'
import { registerIpc } from '../../../src/main/ipc'
import { store } from '../../../src/main/store'
import { IPC_INVOKE } from '@shared/api'
import type { ToolItem } from '@shared/types'
import { stepLines } from '../../../src/renderer/src/lib/friendlyInput'
import { toolActivityTitle } from '../../../src/renderer/src/lib/toolActivity'

const omniRoot = resolve(__dirname, '../../..')

const RETIRED_IPC_CHANNELS = [
  'computer.permissions',
  'computer.requestPermission',
  'computer.searchApps',
  'computer.watch',
  'computer.desktopWindows',
  'computer.viewDesktop',
  'computer.unviewDesktop',
  'computer.reviveDesktop',
  'computer.desktopInput'
]

const RETIRED_SETTING_KEYS = [
  'computerUse',
  'appContext',
  'appContextShortcut',
  'computerMode',
  'computerImageFormat'
]

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...await walkFiles(full))
    else files.push(full)
  }
  return files
}

function makeFakeSession(id = 'chat-computer-removed') {
  const items: unknown[] = []
  return {
    id,
    agentId: 'main',
    subagentType: undefined,
    chat: { id, projectId: null, modelKey: 'Default:auto', workspace: 'local', worktree: null },
    doc: { items, engine: {} },
    add: (item: Record<string, unknown>) => {
      const created = { id: `item-${items.length + 1}`, ts: Date.now(), ...item }
      items.push(created)
      return created
    },
    item: (itemId: string) => items.find((entry) => (entry as { id?: string }).id === itemId),
    update: (itemId: string, patch: Record<string, unknown>) => {
      const found = items.find((entry) => (entry as { id?: string }).id === itemId) as Record<string, unknown> | undefined
      if (found) Object.assign(found, patch)
      return found
    },
    replaceItems: (next: unknown[]) => {
      items.length = 0
      items.push(...next)
    },
    append: () => {},
    emitUi: () => {}
  }
}

beforeAll(async () => {
  fixture.root = await mkdtemp(join(tmpdir(), 'omni-no-computer-'))
  const dataDir = join(fixture.root, 'data')
  await mkdir(join(dataDir, 'chats'), { recursive: true })
  await writeFile(join(dataDir, 'settings.json'), JSON.stringify({
    computerUse: true,
    appContext: true,
    appContextShortcut: 'CommandOrControl+Shift+7',
    computerMode: 'full',
    computerImageFormat: 'png',
    newTabPinned: ['terminal', 'desktop', 'review']
  }))
  store.init()
})

afterAll(async () => {
  bridge.shutdown()
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

describe('Computer Use removal regressions', () => {
  it('excludes Computer from all tool catalogs, modes, subagents, and runtime adapters', () => {
    const sets = [
      ALL_TOOLS,
      BRIDGE_TOOLS,
      toolsForSubagent('general'),
      toolsForSubagent('explore'),
      toolsForMode('plan'),
      toolsForMode('ask'),
      toolsForMode('multitask')
    ]
    for (const tools of sets) {
      expect(tools.some((t) => t.name === 'Computer' || (t.kind as string) === 'computer')).toBe(false)
    }

    const session = makeFakeSession()
    const obs = {
      session: session as never,
      turn: { permissionMode: 'ask' as const },
      cwd: fixture.root,
      tools: ALL_TOOLS
    }
    const native = new NativeRuntimeAdapter()
    const nativeConfig = native.configuration(obs)
    expect(nativeConfig.tools).not.toContain('Computer')
    expect(native.routes(nativeConfig).some((r) => r.route.includes('computer'))).toBe(false)

    const acp = new OpenCodeAcpAdapter()
    const acpConfig = acp.configuration(obs)
    expect(acpConfig.tools).not.toContain('Computer')
    expect(acp.routes(acpConfig).some((r) => r.route.includes('computer'))).toBe(false)
  })

  it('rejects direct execution of Computer via runTool and omits it from Bridge MCP', async () => {
    const session = makeFakeSession('chat-bridge-check')
    const env = {
      session: session as never,
      cwd: fixture.root,
      permissionMode: 'full' as const,
      signal: new AbortController().signal
    }
    const direct = await runTool(ALL_TOOLS, env, 'Computer', { title: 'Test', steps: [{ action: 'apps' }] })
    expect(direct.result.isError).toBe(true)
    expect(direct.result.text).toContain('Unknown tool "Computer"')

    const handle = await bridge.register(BRIDGE_TOOLS, env)
    try {
      expect(handle.toolCatalog.some((t) => t.name === 'Computer')).toBe(false)
      expect(handle.toolCatalog.map((t) => t.name)).toEqual(expect.arrayContaining(['Browser', 'ListTabs', 'RequestUserControl']))

      const rpc = async (method: string, params?: Record<string, unknown>) => {
        const res = await fetch(handle.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
        })
        const raw = await res.text()
        const dataLine = raw.split(/\r?\n/).find((line) => line.startsWith('data:'))
        return JSON.parse(dataLine ? dataLine.slice(5).trim() : raw)
      }

      const listed = await rpc('tools/list')
      const names = (listed.result?.tools ?? []).map((t: { name: string }) => t.name)
      expect(names).not.toContain('Computer')
      expect(names).toEqual(expect.arrayContaining(['Browser', 'ListTabs', 'RequestUserControl']))

      const called = await rpc('tools/call', { name: 'Computer', arguments: { title: 'Test', steps: [{ action: 'apps' }] } })
      expect(called.result?.isError).toBe(true)
    } finally {
      handle.dispose()
    }
  })

  it('neutralizes legacy computerUse/appContext settings on load and save', () => {
    const rawSettings = store.settings as unknown as Record<string, unknown>
    for (const key of RETIRED_SETTING_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(rawSettings, key)).toBe(false)
    }
    expect(store.settings.newTabPinned).toEqual(['terminal', 'review'])

    const updated = store.saveSettings({
      computerUse: true,
      appContext: true,
      appContextShortcut: 'CommandOrControl+Shift+7',
      computerMode: 'full',
      computerImageFormat: 'jpeg',
      newTabPinned: ['terminal', 'desktop']
    } as never) as unknown as Record<string, unknown>
    for (const key of RETIRED_SETTING_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(updated, key)).toBe(false)
    }
    expect(updated.newTabPinned).toEqual(['terminal'])
  })

  it('does not register Computer Use IPC handlers while preserving Browser IPC handlers', async () => {
    fixture.ipcHandlers.clear()
    registerIpc(
      () => fixture.mockWindow as never,
      () => [fixture.mockWindow as never],
      () => {}
    )
    const invoke = fixture.ipcHandlers.get(IPC_INVOKE)
    expect(invoke).toBeTypeOf('function')
    const event = { sender: fixture.mockWindow.webContents }

    for (const channel of RETIRED_IPC_CHANNELS) {
      await expect(invoke!(event, channel, [])).rejects.toThrow(`Unknown IPC call: ${channel}`)
    }
    await expect(invoke!(event, 'browser.chromeTabs', [])).resolves.toEqual([])
    await expect(invoke!(event, 'browser.state', ['missing-tab'])).resolves.toBeDefined()
  })

  it('removes Computer Use binaries, helper scripts, build hooks, and permission APIs', async () => {
    const deletedPaths = [
      'src/main/tools/computer.ts',
      'src/main/services/computer.ts',
      'scripts/computer-helper.swift',
      'scripts/build-computer-helper.mjs',
      'resources/bin/computer-helper',
      'src/renderer/src/components/DesktopPane.tsx',
      'src/renderer/src/components/AppContextCard.tsx',
      'src/renderer/src/components/ComputerPip.tsx'
    ]
    for (const rel of deletedPaths) {
      expect(existsSync(join(omniRoot, rel))).toBe(false)
    }
    expect(existsSync(join(omniRoot, 'src/renderer/src/components/BrowserPip.tsx'))).toBe(true)

    const pkg = JSON.parse(await readFile(join(omniRoot, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
      build: { asarUnpack: string[] }
    }
    expect(pkg.scripts['prepare:computer']).toBeUndefined()
    for (const [name, script] of Object.entries(pkg.scripts)) {
      expect(script, `script ${name}`).not.toMatch(/computer-helper|prepare:computer/)
    }
    expect(pkg.build.asarUnpack).not.toContain('resources/bin/**')

    const mainFiles = await walkFiles(join(omniRoot, 'src/main'))
    const forbidden = /desktopCapturer|globalShortcut|systemPreferences|isTrustedAccessibilityClient|getMediaAccessStatus|computer-helper/
    for (const file of mainFiles) {
      const content = await readFile(file, 'utf8')
      expect(forbidden.test(content), `unexpected permission/helper reference in ${file}`).toBe(false)
    }
  })

  it('removes Computer Use guidance from prompts while keeping Browser and Chrome instructions', () => {
    const ctx = {
      cwd: fixture.root,
      projectName: 'Test',
      projectPath: fixture.root,
      branch: 'dev',
      isRepo: true,
      worktreeBranch: null,
      memory: '',
      memoryFile: '',
      tasksFile: join(fixture.root, 'artifacts/task.md'),
      taskList: '',
      artifactFiles: [],
      instructions: null,
      skills: [],
      permissionMode: 'ask' as const,
      modelName: 'test-model',
      ultra: false,
      subagents: '',
      processes: ''
    }
    const sys = buildSystemPrompt(ctx)
    const bridgePrompt = buildBridgeInstructions(ctx, BRIDGE_TOOLS.map((t) => t.name))
    const mentions = inlineMentionsBlock({
      skills: [], files: [], chats: [], browser: true, chrome: true, tools: []
    })
    for (const text of [sys, bridgePrompt, mentions]) {
      expect(text).not.toMatch(/\bComputer tool\b|App contexts|computer actions|- Computer:/i)
    }
    expect(sys).toContain('browser: "chrome"')
    expect(mentions).toContain('browser: "chrome"')
  })

  it('preserves Browser tools and loads legacy historical sessions safely', async () => {
    expect(ALL_TOOLS).toEqual(expect.arrayContaining([browserTool, listTabsTool, userControlTool]))
    expect(browserTool.present({ title: 'Open site', steps: [{ action: 'navigate', url: 'https://example.com' }] }, {} as never).title).toBe('Open site')
    expect(browserTool.approval?.({ browser: 'chrome', title: 'Click', steps: [{ action: 'click', ref: 1 }] }, {} as never)).toMatchObject({
      sessionKey: 'browser:chrome'
    })
    expect(browserTool.approval?.({ browser: 'embedded', title: 'Click', steps: [{ action: 'click', ref: 1 }] }, {} as never)).toMatchObject({
      sessionKey: 'browser'
    })

    const legacyChatId = 'legacy-computer-chat'
    const legacyTool = {
      id: 't1',
      ts: Date.now(),
      kind: 'tool',
      tool: 'computer',
      name: 'Computer',
      title: 'Clicked Finder',
      input: { steps: [{ action: 'click', app: 'Finder' }] },
      status: 'done',
      meta: { appName: 'Finder' }
    }
    await writeFile(join(store.dataDir, 'chats', `${legacyChatId}.json`), JSON.stringify({
      items: [
        {
          id: 'u1',
          ts: Date.now(),
          kind: 'user',
          text: 'Use @ Computer',
          attachments: [{ id: 'a1', name: 'ctx.png', path: '/tmp/ctx.png', mime: 'image/png', size: 10, appContext: { app: 'Finder', tree: 'window' } }],
          mentions: [{ token: '@ Computer', kind: 'computer', label: 'Computer' }, { token: '@ Notes', kind: 'app', label: 'Notes' }]
        },
        legacyTool
      ],
      engine: {}
    }))
    const doc = store.doc(legacyChatId)
    expect(doc.items).toHaveLength(2)
    expect(stepLines(legacyTool as unknown as ToolItem)).toEqual([])
    expect(toolActivityTitle(legacyTool as unknown as ToolItem)).toBe('Clicked Finder')
  })
})
