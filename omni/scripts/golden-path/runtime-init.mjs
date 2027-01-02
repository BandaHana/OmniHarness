// Local protocol smoke checks. No credentials, user prompts or model calls.
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { query } from '@anthropic-ai/claude-agent-sdk'

const home = mkdtempSync(join(tmpdir(), 'b75-runtime-'))
const env = {
  PATH: process.env.PATH, HOME: home, CODEX_HOME: join(home, 'codex'),
  XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'),
  XDG_CACHE_HOME: join(home, 'cache'), OPENCODE_DISABLE_AUTOUPDATE: 'true',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
}
mkdirSync(env.CODEX_HOME)
const clientInfo = { name: 'omniharness', version: '2.0.0' }
async function initialize(command, args, params) {
  const child = spawn(command, args, { env, cwd: home, stdio: ['pipe', 'pipe', 'inherit'] })
  const closed = new Promise(resolve => {
    child.once('error', resolve)
    child.once('close', resolve)
  })
  const lines = createInterface({ input: child.stdout })
  const timer = setTimeout(() => child.kill('SIGKILL'), 15000)
  try {
    child.stdin.on('error', () => {})
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params }) + '\n')
    for await (const line of lines) {
      const reply = JSON.parse(line)
      if (reply.id !== 1) continue
      if (reply.error || !(command === 'codex' ? reply.result?.userAgent : reply.result?.protocolVersion === 1)) {
        throw new Error('Unexpected initialize response')
      }
      return
    }
    throw new Error('No initialize response')
  } finally {
    lines.close()
    child.kill()
    await closed
    clearTimeout(timer)
  }
}
async function claude() {
  async function* empty() {}
  const session = query({ prompt: empty(), options: { cwd: home, env, tools: [], settingSources: [] } })
  const timer = setTimeout(() => session.close(), 15000)
  try {
    if (!(await session.initializationResult())) throw new Error('No SDK result')
  } finally {
    clearTimeout(timer)
    session.close()
  }
}
try {
  for (const [name, run] of [
    ['Codex', () => initialize('codex', ['app-server'], { clientInfo, capabilities: { experimentalApi: true, requestAttestation: false } })],
    ['OpenCode', () => initialize('opencode', ['acp'], { clientInfo, protocolVersion: 1, clientCapabilities: {} })],
    ['Claude', claude]
  ]) {
    try {
      await run()
      console.log(name, 'initialize passed')
    } catch (error) {
      console.error(name, 'initialize failed', error.message.slice(0, 150))
      process.exitCode = 1
    }
  }
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5 })
}
