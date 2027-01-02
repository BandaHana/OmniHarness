import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JsonLineFramer, JsonRpcClient } from '../../../../src/main/omniharness/sidecar/jsonRpcClient'
import { resolveCoreLaunch } from '../../../../src/main/omniharness/sidecar/launch'

let python: string
let root: string
let client: JsonRpcClient | undefined

beforeAll(async () => { python = (await resolveCoreLaunch(process.cwd())).command })
afterEach(async () => {
  await client?.terminate(false)
  client = undefined
  if (root) await rm(root, { recursive: true, force: true })
})

async function fixture(code: string, onFailure?: (error: Error) => void) {
  root = await mkdtemp(join(tmpdir(), 'omni-rpc-'))
  client = new JsonRpcClient({ command: python, args: ['-E', '-s', '-u', '-c', code], cwd: root }, onFailure)
  return client
}

describe('JSON-RPC client framing and correlation', () => {
  it('joins partial messages, decodes split UTF-8 and handles combined frames', () => {
    const framer = new JsonLineFramer()
    const received: string[] = []
    const bytes = Buffer.from('{"text":"中文"}\n{"next":1}\n')
    for (const byte of bytes.subarray(0, 12)) framer.push(Buffer.from([byte]), (line) => received.push(line))
    expect(received).toEqual([])
    framer.push(bytes.subarray(12), (line) => received.push(line))
    expect(received.map((line) => JSON.parse(line))).toEqual([{ text: '中文' }, { next: 1 }])
  })

  it('rejects unbounded partial frames', () => {
    const framer = new JsonLineFramer()
    expect(() => framer.push(Buffer.alloc(1024 * 1024), () => {})).toThrow('frame limit')
  })

  it('matches concurrent out-of-order responses from a real child, split and combined', async () => {
    const rpc = await fixture(`
import json, sys, time
first = json.loads(sys.stdin.readline())
second = json.loads(sys.stdin.readline())
def response(req):
    return json.dumps({"jsonrpc":"2.0","id":req["id"],"result":req["params"]}, ensure_ascii=False).encode() + b"\\n"
data = response(second) + response(first)
split = data.index("中".encode()) + 1
sys.stdout.buffer.write(data[:split]); sys.stdout.buffer.flush()
time.sleep(0.05)
sys.stdout.buffer.write(data[split:]); sys.stdout.buffer.flush()
for line in sys.stdin: pass
`)
    const results = await Promise.all([rpc.request('test.echo', { text: 'first' }), rpc.request('test.echo', { text: '中文' })])
    expect(results).toEqual([{ text: 'first' }, { text: '中文' }])
    expect(rpc.pendingCount).toBe(0)
  })

  it('cleans timed-out requests and ignores late replies', async () => {
    const rpc = await fixture(`
import json, sys, time
first = json.loads(sys.stdin.readline())
time.sleep(0.15)
print(json.dumps({"jsonrpc":"2.0","id":first["id"],"result":"late"}))
second = json.loads(sys.stdin.readline())
print(json.dumps({"jsonrpc":"2.0","id":second["id"],"result":"second"}))
for line in sys.stdin: pass
`)
    await expect(rpc.request('test.slow', {}, 30)).rejects.toThrow('timed out')
    expect(rpc.pendingCount).toBe(0)
    await expect(rpc.request('test.fast')).resolves.toBe('second')
    expect(rpc.pendingCount).toBe(0)
  })

  it('rejects all pending requests if the process dies', async () => {
    const errors: Error[] = []
    const rpc = await fixture('import sys, os; sys.stdin.readline(); os._exit(7)', (error) => errors.push(error))
    const results = await Promise.allSettled([rpc.request('test.one'), rpc.request('test.two')])
    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(rpc.pendingCount).toBe(0)
    expect(errors).toHaveLength(1)
    await vi.waitFor(() => expect(rpc.hasExited).toBe(true))
  })

  it('invalidates the client on non-protocol output', async () => {
    const rpc = await fixture('import sys; sys.stdin.readline(); print("not-json"); sys.stdin.readline()')
    await expect(rpc.request('test.one')).rejects.toThrow('Invalid JSON-RPC')
    await expect(rpc.request('test.two')).rejects.toThrow('Invalid JSON-RPC')
    expect(rpc.pendingCount).toBe(0)
  })

  it('keeps only bounded stderr diagnostics', async () => {
    const rpc = await fixture(`
import json, sys
req = json.loads(sys.stdin.readline())
print("x"*20000 + "tail", file=sys.stderr, flush=True)
print(json.dumps({"jsonrpc":"2.0","id":req["id"],"result":True}))
for line in sys.stdin: pass
`)
    await expect(rpc.request('test.logs')).resolves.toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(Buffer.byteLength(rpc.diagnostics)).toBeLessThanOrEqual(8192)
    expect(rpc.diagnostics).toContain('tail')
  })

  it('terminates a child that ignores shutdown and SIGTERM', async () => {
    if (process.platform === 'win32') return
    const rpc = await fixture(`
import json, sys, signal, time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
req = json.loads(sys.stdin.readline())
print(json.dumps({"jsonrpc":"2.0","id":req["id"],"result":True}))
while True: time.sleep(0.1)
`)
    await rpc.request('test.ready')
    const stopping = rpc.terminate()
    await expect(rpc.request('test.afterStop')).rejects.toThrow('stopping')
    expect(await stopping).toBe(true)
    expect(rpc.hasExited).toBe(true)
    expect(rpc.pendingCount).toBe(0)
  }, 8000)
})
