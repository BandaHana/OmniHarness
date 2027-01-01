import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { RpcProcess } from '../../../../src/main/engines/jsonrpc'
import { governedOpenCodeConfig } from '../../../../src/main/omniharness/runtime/restrictedPolicy'
import { prepareRestrictedLaunch } from '../../../../src/main/omniharness/runtime/restrictedSandbox'

const run = promisify(execFile)
const binary = process.env.OMNI_TEST_OPENCODE

describe('installed OpenCode governed startup', () => {
  it.runIf(process.platform === 'darwin' && !!binary)('initializes a fresh restricted ACP session', async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'governed-opencode-')))
    let rpc: RpcProcess | undefined
    try {
      const root = join(base, 'project')
      await mkdir(root)
      await run('/usr/bin/git', ['init', '-q', root])
      const launch = await prepareRestrictedLaunch({
        command: binary!, args: ['acp'], root, state: join(base, 'state'),
        config: governedOpenCodeConfig('controlled-edit'), governed: true
      })
      rpc = new RpcProcess({ ...launch, cwd: root, strict: true })
      const init = await rpc.request<{ agentCapabilities: { mcpCapabilities?: { http?: boolean } } }>('initialize', {
        protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'omniharness-test', version: '1' }
      }, 30000)
      expect(init.agentCapabilities.mcpCapabilities?.http).toBe(true)
      const session = await rpc.request<{ sessionId: string }>('session/new', { cwd: root, mcpServers: [] }, 30000)
      expect(session.sessionId).toBeTruthy()
    } finally {
      rpc?.kill()
      if (rpc) await rpc.waitForClose(3000)
      await rm(base, { recursive: true, force: true })
    }
  }, 70000)
})
