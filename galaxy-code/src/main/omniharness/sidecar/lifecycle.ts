import { CORE_METHODS, CORE_PROTOCOL_VERSION, type CoreInfo, type CorePing, type CoreStatus } from '@shared/pythonCore'
import { JsonRpcClient, type CoreLaunch } from './jsonRpcClient'
import { supportsPython } from './launch'

function parseInfo(value: unknown): CoreInfo {
  const info = value as Partial<CoreInfo> | null
  if (!info || typeof info.applicationVersion !== 'string' || !info.applicationVersion ||
      info.protocolVersion !== CORE_PROTOCOL_VERSION || typeof info.pythonVersion !== 'string' ||
      !supportsPython(info.pythonVersion) || !Array.isArray(info.supportedMethods) ||
      !CORE_METHODS.every((method) => info.supportedMethods!.includes(method)) ||
      !info.supportedMethods.every((method) => typeof method === 'string')) {
    throw new Error('Python Core handshake failed: incompatible application protocol or Python version.')
  }
  return {
    applicationVersion: info.applicationVersion, protocolVersion: info.protocolVersion,
    pythonVersion: info.pythonVersion, supportedMethods: [...info.supportedMethods]
  }
}

/** Main-only process ownership. Concurrent start/stop callers share the same operation. */
export class SidecarLifecycle {
  private current: CoreStatus = { state: 'not_started' }
  private client: JsonRpcClient | undefined
  private starting: Promise<CoreInfo> | undefined
  private stopping: Promise<void> | undefined

  constructor(private readonly launch: () => Promise<CoreLaunch>, private readonly timeoutMs = 5000) {}

  status(): CoreStatus { return structuredClone(this.current) }

  start(): Promise<CoreInfo> {
    if (this.current.state === 'ready') return Promise.resolve(structuredClone(this.current.info))
    if (this.starting && this.current.state !== 'stopping') return this.starting
    if (this.current.state === 'stopping' || this.client && !this.client.hasExited) {
      return Promise.reject(new Error('Previous Python Core process has not closed.'))
    }
    this.current = { state: 'starting' }
    const starting = this.startChild()
    this.starting = starting
    void starting.finally(() => { if (this.starting === starting) this.starting = undefined }).catch(() => {})
    return starting
  }

  private async startChild(): Promise<CoreInfo> {
    let client: JsonRpcClient | undefined
    try {
      const launch = await this.launch()
      if (this.current.state !== 'starting') throw new Error('Python Core startup cancelled.')
      client = new JsonRpcClient(launch, (error) => {
        if (this.client !== client || this.current.state === 'stopping') return
        this.current = { state: 'failed', error: error.message }
        void client!.terminate(false)
      })
      this.client = client
      const info = parseInfo(await client.request('system.getInfo', {}, this.timeoutMs))
      if (this.current.state !== 'starting' || client.hasExited || this.client !== client) throw new Error('Python Core startup was interrupted.')
      this.current = { state: 'ready', info }
      return structuredClone(info)
    } catch (error) {
      if (this.current.state !== 'stopping') {
        const message = error instanceof Error ? error.message : 'Python Core startup failed.'
        this.current = { state: 'failed', error: message }
        if (client) await client.terminate(false)
      }
      throw error
    }
  }

  async ping(): Promise<CorePing> {
    const client = this.client
    if (this.current.state !== 'ready' || !client) throw new Error('Python Core is not ready.')
    try {
      const result = await client.request('system.ping', {}, this.timeoutMs)
      if (this.current.state !== 'ready' || this.client !== client || (result as Partial<CorePing> | null)?.ok !== true) {
        throw new Error('Python Core health response is invalid or stale.')
      }
      return { ok: true }
    } catch (error) {
      if (this.current.state === 'ready' && this.client === client) {
        this.current = { state: 'failed', error: 'Python Core health check failed.' }
        void client.terminate(false)
      }
      throw error
    }
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping
    this.current = { state: 'stopping' }
    const stopping = this.stopChild()
    this.stopping = stopping
    void stopping.finally(() => { if (this.stopping === stopping) this.stopping = undefined }).catch(() => {})
    return stopping
  }

  private async stopChild(): Promise<void> {
    const client = this.client
    const closed = client ? await client.terminate() : true
    // A start still resolving the executable observes stopping and cannot spawn.
    await this.starting?.catch(() => {})
    if (!closed) {
      this.current = { state: 'failed', error: 'Python Core termination could not be confirmed.' }
      throw new Error(this.current.error)
    }
    this.client = undefined
    this.current = { state: 'stopped' }
  }
}
