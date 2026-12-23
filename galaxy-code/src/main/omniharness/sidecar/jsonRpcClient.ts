import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { TextDecoder } from 'node:util'

const MAX_FRAME_BYTES = 1024 * 1024
const MAX_LOG_BYTES = 8192
const MAX_PENDING = 256

export interface CoreLaunch {
  command: string
  args: string[]
  cwd: string
}

/** Byte-based line framing preserves UTF-8 characters split across pipe reads. */
export class JsonLineFramer {
  private chunks: Buffer[] = []
  private length = 0
  private readonly decoder = new TextDecoder('utf-8', { fatal: true })

  push(chunk: Buffer, receive: (line: string) => void): void {
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start)
      const end = newline === -1 ? chunk.length : newline
      const segment = chunk.subarray(start, end)
      this.length += segment.length
      if (this.length >= MAX_FRAME_BYTES) throw new Error('Python Core response exceeds the frame limit.')
      this.chunks.push(segment)
      if (newline === -1) return
      const frame = Buffer.concat(this.chunks, this.length)
      this.chunks = []
      this.length = 0
      receive(this.decoder.decode(frame))
      start = newline + 1
    }
  }
}

type Pending = {
  resolve: (result: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class CoreRpcError extends Error {
  constructor(readonly code: number, message: string) {
    super(message)
    this.name = 'CoreRpcError'
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** One client per child. Once invalidated, old pipes cannot issue or satisfy new requests. */
export class JsonRpcClient {
  private readonly child: ChildProcessWithoutNullStreams
  private readonly pending = new Map<string, Pending>()
  private readonly framer = new JsonLineFramer()
  private stderrTail = Buffer.alloc(0)
  private failed: Error | null = null
  private didClose = false
  private expectedExit = false
  private readonly closed: Promise<{ code: number | null; signal: NodeJS.Signals | null }>
  private terminating: Promise<boolean> | undefined

  constructor(launch: CoreLaunch, private readonly onFailure: (error: Error) => void = () => {}) {
    this.child = spawn(launch.command, launch.args, {
      cwd: launch.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true
    })
    this.closed = new Promise((resolve) => {
      this.child.once('close', (code, signal) => {
        this.didClose = true
        this.invalidate(new Error(`Python Core exited (code ${code ?? 'none'}, signal ${signal ?? 'none'}).`))
        resolve({ code, signal })
      })
    })
    this.child.once('exit', (code, signal) => {
      this.invalidate(new Error(`Python Core exited (code ${code ?? 'none'}, signal ${signal ?? 'none'}).`))
    })
    this.child.on('error', (error: NodeJS.ErrnoException) => {
      this.invalidate(new Error(`Could not launch Python Core (${error.code ?? 'process error'}).`))
    })
    this.child.stdin.on('error', () => this.invalidate(new Error('Python Core input pipe closed.')))
    this.child.stdout.on('error', () => this.invalidate(new Error('Python Core output pipe failed.')))
    this.child.stderr.on('error', () => this.invalidate(new Error('Python Core diagnostic pipe failed.')))
    this.child.stdout.on('data', (chunk: Buffer) => {
      if (this.failed) return
      try {
        this.framer.push(chunk, (line) => {
          if (!this.failed) this.receive(line)
        })
      } catch {
        this.invalidate(new Error('Invalid JSON-RPC output from Python Core.'))
      }
    })
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderrTail = Buffer.from(Buffer.concat([this.stderrTail, chunk]).subarray(-MAX_LOG_BYTES))
    })
  }

  get pendingCount(): number { return this.pending.size }
  get hasExited(): boolean { return this.didClose }
  get diagnostics(): string { return this.stderrTail.toString('utf8') }

  request(method: string, params: Record<string, unknown> | unknown[] = {}, timeoutMs = 5000): Promise<unknown> {
    if (this.expectedExit) return Promise.reject(new Error('Python Core is stopping.'))
    return this.sendRequest(method, params, timeoutMs)
  }

  private sendRequest(method: string, params: Record<string, unknown> | unknown[], timeoutMs: number): Promise<unknown> {
    if (this.failed || this.didClose) return Promise.reject(this.failed ?? new Error('Python Core is closed.'))
    if (this.pending.size >= MAX_PENDING) return Promise.reject(new Error('Too many pending Python Core requests.'))
    const id = randomUUID()
    let frame: string
    try {
      frame = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'
      const bytes = Buffer.byteLength(frame)
      if (bytes > MAX_FRAME_BYTES) throw new Error('Python Core request exceeds the frame limit.')
      if (this.child.stdin.writableLength + bytes > 2 * MAX_FRAME_BYTES) throw new Error('Python Core input pipe is congested.')
    } catch (error) { return Promise.reject(error) }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.take(id)?.reject(new Error(`Python Core request timed out: ${method}`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      try {
        this.child.stdin.write(frame, (error) => {
          if (error) this.invalidate(new Error('Could not write to Python Core.'))
        })
      } catch {
        this.invalidate(new Error('Could not write to Python Core.'))
      }
    })
  }

  private take(id: string): Pending | undefined {
    const pending = this.pending.get(id)
    if (pending) {
      clearTimeout(pending.timer)
      this.pending.delete(id)
    }
    return pending
  }

  private receive(line: string): void {
    const response: unknown = JSON.parse(line)
    if (!isObject(response) || response.jsonrpc !== '2.0' || typeof response.id !== 'string') {
      throw new Error('Invalid response envelope.')
    }
    const hasResult = Object.hasOwn(response, 'result')
    const hasError = Object.hasOwn(response, 'error')
    if (hasResult === hasError) throw new Error('Invalid response fields.')
    let rpcError: CoreRpcError | undefined
    if (hasError) {
      const value = response.error
      if (!isObject(value) || typeof value.code !== 'number' || !Number.isInteger(value.code) || typeof value.message !== 'string') {
        throw new Error('Invalid RPC error.')
      }
      rpcError = new CoreRpcError(value.code, value.message.slice(0, 256))
    }
    const pending = this.take(response.id)
    // Timed out or cancelled requests can reply late. IDs are never reused.
    if (!pending) return
    if (rpcError) pending.reject(rpcError)
    else pending.resolve(response.result)
  }

  rejectPending(reason: string): void {
    for (const id of this.pending.keys()) this.take(id)?.reject(new Error(reason))
  }

  private invalidate(error: Error): void {
    if (this.failed) return
    this.failed = error
    this.rejectPending(error.message)
    if (!this.expectedExit) this.onFailure(error)
  }

  private async waitForClose(timeoutMs: number): Promise<boolean> {
    if (this.didClose) return true
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([this.closed.then(() => true), new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs)
      })])
    } finally {
      clearTimeout(timer)
    }
  }

  /** Request shutdown, then bound the wait and signal the direct child if necessary. */
  terminate(graceful = true): Promise<boolean> {
    this.terminating ??= this.stop(graceful)
    return this.terminating
  }

  private async stop(graceful: boolean): Promise<boolean> {
    this.expectedExit = true
    this.rejectPending('Python Core is stopping.')
    if (this.didClose) return true
    if (graceful && !this.failed) {
      try { await this.sendRequest('system.shutdown', {}, 1500) } catch { /* fall through to termination */ }
    }
    this.invalidate(new Error('Python Core is stopping.'))
    this.child.stdin.end()
    if (graceful && await this.waitForClose(500)) return true
    // A kill request is not evidence of exit. Only the child close event is.
    try { this.child.kill('SIGTERM') } catch { /* may already have exited */ }
    if (await this.waitForClose(1000)) return true
    try { this.child.kill('SIGKILL') } catch { /* may already have exited */ }
    return this.waitForClose(1000)
  }
}
