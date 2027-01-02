import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { store } from '../../store'
import { keyedFingerprint } from './capabilityModel'

const KEY_BYTES = 32
const fallbackKey = randomBytes(KEY_BYTES)
const keyCache = new Map<string, Buffer>()

function loadOrCreateProfileKey(dataDir: string): Buffer {
  const cached = keyCache.get(dataDir)
  if (cached) return cached

  const dir = join(dataDir, 'omniharness')
  const keyPath = join(dir, 'fingerprint.key')
  let key: Buffer | null = null

  if (existsSync(keyPath)) {
    const raw = readFileSync(keyPath)
    if (raw.length === KEY_BYTES) {
      key = raw
    } else {
      throw new Error('Persisted fingerprint key is invalid.')
    }
  } else {
    mkdirSync(dir, { recursive: true })
    const generated = randomBytes(KEY_BYTES)
    const tmp = `${keyPath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
    writeFileSync(tmp, generated, { mode: 0o600 })
    renameSync(tmp, keyPath)
    key = generated
  }

  keyCache.set(dataDir, key)
  return key
}

/**
 * Profile-scoped HMAC-SHA256 fingerprint for persisted authorization bindings
 * (ApprovalScope.configurationFingerprint, handoff target identity, memory recipient key, workspaceId).
 * Remains stable across application restarts on the same profile while keeping raw paths/configs opaque.
 */
export function persistentFingerprint(value: unknown): string {
  const dataDir = store.dataDir
  if (!dataDir) return keyedFingerprint(value, fallbackKey)
  return keyedFingerprint(value, loadOrCreateProfileKey(dataDir))
}

/** Clears the in-memory key cache (used by tests to simulate an Electron restart). */
export function resetPersistentFingerprintCache(): void {
  keyCache.clear()
}
