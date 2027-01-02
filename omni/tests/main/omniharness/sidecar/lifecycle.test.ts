import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SidecarLifecycle } from '../../../../src/main/omniharness/sidecar/lifecycle'
import { resolveCoreLaunch, supportsPython } from '../../../../src/main/omniharness/sidecar/launch'
import type { CoreLaunch } from '../../../../src/main/omniharness/sidecar/jsonRpcClient'

let launch: CoreLaunch
let manager: SidecarLifecycle | undefined
let temp: string | undefined

beforeAll(async () => { launch = await resolveCoreLaunch(process.cwd()) })
afterEach(async () => {
  await manager?.stop().catch(() => {})
  manager = undefined
  if (temp) await rm(temp, { recursive: true, force: true })
})

describe('Python Core lifecycle through real stdio', () => {
  it('loads the optional Core from the desktop application directory', () => {
    expect(launch.cwd).toBe(join(process.cwd(), 'python', 'src'))
  })

  it('starts the real Core, verifies version, matches concurrent pings and exits gracefully', async () => {
    const factory = vi.fn(async () => launch)
    manager = new SidecarLifecycle(factory)
    expect(manager.status().state).toBe('not_started')
    await expect(manager.ping()).rejects.toThrow('not ready')
    const first = manager.start()
    expect(manager.status().state).toBe('starting')
    const second = manager.start()
    expect(first).toBe(second)
    const info = await first
    expect(info).toMatchObject({ applicationVersion: '0.1.0', protocolVersion: 1 })
    expect(info.supportedMethods).toContain('system.shutdown')
    expect(await second).toEqual(info)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(manager.status().state).toBe('ready')
    expect(await Promise.all(Array.from({ length: 30 }, () => manager!.ping()))).toEqual(Array.from({ length: 30 }, () => ({ ok: true })))
    const stopping = manager.stop()
    expect(manager.status().state).toBe('stopping')
    expect(manager.stop()).toBe(stopping)
    await stopping
    expect(manager.status().state).toBe('stopped')
    await expect(manager.ping()).rejects.toThrow('not ready')
  })

  it('handles startup failure and does not acquire a ready connection', async () => {
    manager = new SidecarLifecycle(async () => ({ ...launch, command: '/nonexistent/omniharness-python' }))
    await expect(manager.start()).rejects.toThrow('launch Python Core')
    expect(manager.status().state).toBe('failed')
    await expect(manager.ping()).rejects.toThrow('not ready')
  })

  it('rejects an incompatible handshake from a real process', async () => {
    manager = new SidecarLifecycle(async () => ({ ...launch, args: ['-u', '-c', `
import json,sys
req=json.loads(sys.stdin.readline())
print(json.dumps({"jsonrpc":"2.0","id":req["id"],"result":{"applicationVersion":"0.1","protocolVersion":99,"pythonVersion":"3.10.0","supportedMethods":[]}}))
for line in sys.stdin: pass
`] }))
    await expect(manager.start()).rejects.toThrow('incompatible')
    expect(manager.status().state).toBe('failed')
  })

  it('rejects requests after unexpected process exit and can explicitly start a new connection', async () => {
    temp = await mkdtemp(join(tmpdir(), 'omni-sidecar-life-'))
    const crash = { ...launch, cwd: temp, args: ['-u', '-c', `
import json,sys,os
req=json.loads(sys.stdin.readline())
print(json.dumps({"jsonrpc":"2.0","id":req["id"],"result":{"applicationVersion":"0.1.0","protocolVersion":1,"pythonVersion":"3.10.0","supportedMethods":["system.getInfo","system.ping","system.shutdown"]}}))
sys.stdin.readline()
os._exit(9)
`] }
    const factory = vi.fn().mockResolvedValueOnce(crash).mockResolvedValueOnce(launch)
    manager = new SidecarLifecycle(factory)
    await manager.start()
    await expect(manager.ping()).rejects.toThrow('Python Core')
    await vi.waitFor(() => expect(manager!.status().state).toBe('failed'))
    await expect(manager.ping()).rejects.toThrow('not ready')
    await manager.stop()
    await manager.start()
    await expect(manager.ping()).resolves.toEqual({ ok: true })
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('marks a timed-out health request failed and blocks further calls', async () => {
    manager = new SidecarLifecycle(async () => ({ ...launch, args: ['-u', '-c', `
import json,sys,time
req=json.loads(sys.stdin.readline())
print(json.dumps({"jsonrpc":"2.0","id":req["id"],"result":{"applicationVersion":"0.1.0","protocolVersion":1,"pythonVersion":"3.10.0","supportedMethods":["system.getInfo","system.ping","system.shutdown"]}}))
sys.stdin.readline()
time.sleep(10)
`] }), 300)
    await manager.start()
    await expect(manager.ping()).rejects.toThrow('timed out')
    expect(manager.status().state).toBe('failed')
    await expect(manager.ping()).rejects.toThrow('not ready')
  })

  it('cancels startup while resolving the interpreter without spawning', async () => {
    let release!: (value: CoreLaunch) => void
    const factory = () => new Promise<CoreLaunch>((resolve) => { release = resolve })
    manager = new SidecarLifecycle(factory)
    const started = manager.start()
    const outcome = expect(started).rejects.toThrow('startup cancelled')
    const stopping = manager.stop()
    release(launch)
    await outcome
    await stopping
    expect(manager.status().state).toBe('stopped')
  })

  it('checks Python versions and honors explicit executable paths', async () => {
    expect(supportsPython('3.9.6')).toBe(false)
    expect(supportsPython('3.10.0')).toBe(true)
    expect(supportsPython('3.13.13')).toBe(true)
    await expect(resolveCoreLaunch(process.cwd(), { OMNIHARNESS_PYTHON: launch.command })).resolves.toMatchObject({ command: launch.command })
    await expect(resolveCoreLaunch(process.cwd(), { OMNIHARNESS_PYTHON: 'python3' })).rejects.toThrow('absolute')
    await expect(resolveCoreLaunch(process.cwd(), { OMNIHARNESS_PYTHON: '/nonexistent/python' })).rejects.toThrow('3.10+')
  })
})
