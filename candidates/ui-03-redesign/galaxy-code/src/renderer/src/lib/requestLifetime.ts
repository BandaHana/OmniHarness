import { useLayoutEffect, useRef } from 'react'

/** A response is usable only while its view identity is still current. */
export class RequestLifetime {
  private generation = 0
  private active = true
  constructor(private identity: string) {}
  update(identity: string) {
    if (identity !== this.identity) { this.identity = identity; this.generation++ }
  }
  invalidate() { this.generation++ }
  activate() { this.active = true }
  dispose() { this.active = false; this.generation++ }
  capture() {
    const generation = this.generation
    return () => this.active && generation === this.generation
  }
}

export function useRequestLifetime(identity: string) {
  const ref = useRef<RequestLifetime | null>(null)
  if (!ref.current) ref.current = new RequestLifetime(identity)
  ref.current.update(identity)
  const lifetime = ref.current
  useLayoutEffect(() => {
    lifetime.activate()
    return () => lifetime.dispose()
  }, [lifetime])
  return lifetime
}

/** Discard late results, optionally releasing a resource allocated by the host. */
export async function settleCurrent<T>(request: Promise<T>, current: () => boolean, discard?: (value: T) => void): Promise<T | null> {
  const value = await request
  if (current()) return value
  discard?.(value)
  return null
}
