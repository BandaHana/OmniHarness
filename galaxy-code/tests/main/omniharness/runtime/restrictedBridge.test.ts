import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bridge } from '../../../../src/main/services/bridge'
import { captureReadBoundary } from '../../../../src/main/omniharness/runtime/restrictedRead'
import { assertRestrictedBridgeCall, type RestrictedBridgePolicy } from '../../../../src/main/omniharness/runtime/restrictedPolicy'
import type { ToolDef, ToolEnv } from '../../../../src/main/tools'

const fixture = vi.hoisted(() => ({ runTool: vi.fn(async () => ({ result: { text: 'executed' } })) }))
vi.mock('../../../../src/main/tools', () => ({ runTool: fixture.runTool }))

const tool = (name: string, kind: ToolDef['kind']): ToolDef => ({
  name, kind, description: name, parameters: { type: 'object' },
  present: () => ({ title: name }), execute: async () => ({ text: name })
})
const tools = [tool('Ask', 'ask'), tool('TodoWrite', 'task'), tool('Edit', 'edit'), tool('Bash', 'bash')]

describe('Restricted ACP Bridge', () => {
  let temp: string
  let env: ToolEnv
  let controller: AbortController
  let active: boolean
  let policy: RestrictedBridgePolicy
  beforeEach(async () => {
    temp = await mkdtemp(join(tmpdir(), 'omni-bridge-'))
    const boundary = await captureReadBoundary(temp)
    controller = new AbortController()
    active = true
    policy = { runtimeId: 'opencode-acp', taskId: 'task', workspaceId: 'workspace', isActive: () => active }
    env = {
      cwd: boundary.root, signal: controller.signal, permissionMode: 'ask', skills: [],
      session: {
        id: 'task', agentId: 'main', removed: false,
        chat: { projectId: 'project', worktree: { path: boundary.root, restricted: {
          workspaceId: 'workspace', taskId: 'task', projectId: 'project', runtimeId: 'opencode-acp',
          rootDevice: boundary.device, rootInode: boundary.inode
        } } }
      } as ToolEnv['session']
    }
    fixture.runTool.mockClear()
  })
  afterEach(async () => {
    bridge.shutdown()
    await rm(temp, { recursive: true, force: true })
  })

  it('checks runtime, binding, active state and exact tool name even when called directly', async () => {
    await expect(assertRestrictedBridgeCall(policy, env, 'TodoWrite')).resolves.toBeUndefined()
    await expect(assertRestrictedBridgeCall(policy, env, 'Bash')).rejects.toThrow()
    await expect(assertRestrictedBridgeCall(policy, env, 'unknown')).rejects.toThrow()
    await expect(assertRestrictedBridgeCall({ ...policy, taskId: 'other' }, env, 'Ask')).rejects.toThrow()
    active = false
    await expect(assertRestrictedBridgeCall(policy, env, 'Ask')).rejects.toThrow()
    active = true
    controller.abort()
    await expect(assertRestrictedBridgeCall(policy, env, 'Ask')).rejects.toThrow()
  })

  it('filters the catalog and rejects unauthorized calls at the actual MCP HTTP handler', async () => {
    const handle = await bridge.register(tools, env, policy)
    expect(handle.toolCatalog.map((entry) => entry.name)).toEqual(['Ask', 'TodoWrite'])
    const request = async (method: string, params: Record<string, unknown>) => {
      const response = await fetch(handle.url, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      })
      return { status: response.status, text: await response.text() }
    }
    const call = (name: string) => request('tools/call', { name, arguments: {} })
    const catalog = (await request('tools/list', {})).text
    expect(catalog).toContain('TodoWrite')
    expect(catalog).toContain('Ask')
    expect(catalog).not.toContain('Edit')
    expect(catalog).not.toContain('Bash')
    expect((await call('TodoWrite')).text).toContain('executed')
    expect((await call('Edit')).text).toContain('not allowed')
    expect((await call('Unknown')).text).toContain('not allowed')
    expect(fixture.runTool).toHaveBeenCalledTimes(1)
    active = false
    expect((await call('TodoWrite')).text).toContain('not allowed')
    expect(() => handle.update(env)).toThrow('cannot be rebound')
    handle.dispose()
    expect((await call('TodoWrite')).status).toBe(404)
    expect(fixture.runTool).toHaveBeenCalledTimes(1)
  })
})
