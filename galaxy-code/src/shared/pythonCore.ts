export const CORE_PROTOCOL_VERSION = 1
export const CORE_METHODS = ['system.getInfo', 'system.ping', 'system.shutdown'] as const

export interface CoreInfo {
  applicationVersion: string
  protocolVersion: number
  pythonVersion: string
  supportedMethods: string[]
}

export interface CorePing { ok: true }

export type CoreStatus =
  | { state: 'not_started' | 'starting' | 'stopping' | 'stopped' }
  | { state: 'ready'; info: CoreInfo }
  | { state: 'failed'; error: string }
