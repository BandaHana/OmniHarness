import { describe, expect, it, vi } from 'vitest'
import { RequestLifetime, settleCurrent } from '../../../src/renderer/src/lib/requestLifetime'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
describe('view request lifetime', () => {
  it('releases a preview that arrives after switching tasks, including A → B → A', async () => {
    const lifetime = new RequestLifetime('chat:a')
    const response = deferred<{ token: string }>()
    const discard = vi.fn()
    const result = settleCurrent(response.promise, lifetime.capture(), discard)
    lifetime.update('chat:b')
    lifetime.update('chat:a')
    response.resolve({ token: 'late' })
    expect(await result).toBeNull()
    expect(discard).toHaveBeenCalledWith({ token: 'late' })
  })
  it('does not navigate after a confirmation settles on a disposed view', async () => {
    const lifetime = new RequestLifetime('task')
    const response = deferred<{ chatId: string }>()
    const navigate = vi.fn()
    const result = settleCurrent(response.promise, lifetime.capture()).then((value) => { if (value) navigate(value) })
    lifetime.dispose()
    response.resolve({ chatId: 'target' })
    await result
    expect(navigate).not.toHaveBeenCalled()
  })
  it('invalidates a closed panel and accepts a new request', async () => {
    const lifetime = new RequestLifetime('task')
    const prior = lifetime.capture()
    lifetime.invalidate()
    expect(prior()).toBe(false)
    expect(await settleCurrent(Promise.resolve('fresh'), lifetime.capture())).toBe('fresh')
  })
})
