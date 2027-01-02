import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizeCustomApiUrl } from '@shared/customApi'
import { discoverCustomModels } from '../../../src/main/services/customApi'

afterEach(() => vi.unstubAllGlobals())

describe('custom API discovery', () => {
  it('normalizes base URLs and pasted endpoints while rejecting ambiguous URLs', () => {
    expect(normalizeCustomApiUrl(' https://api.example/v1/chat/completions/// ')).toBe('https://api.example/v1')
    expect(normalizeCustomApiUrl('http://localhost:1234/v1/')).toBe('http://localhost:1234/v1')
    for (const input of ['https:example.com', 'https:///example.com', 'https://exa mple.com', 'https://example.com/a\nb', 'https://user:secret@example.com', 'https://example.com/v1?key=secret', 'file:///tmp/file']) {
      expect(normalizeCustomApiUrl(input)).toBeNull()
    }
  })

  it('sends only the explicit key to the normalized models endpoint and filters reflected secrets', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [
      { id: 'model-a' }, { id: 'model-a' }, { id: 'secret-key' }, { id: 'prefix-secret-key' }, { id: 'model-b' }, { id: 3 }
    ] }))
    vi.stubGlobal('fetch', fetcher)
    expect(await discoverCustomModels('https://api.example/v1/chat/completions', 'secret-key')).toEqual({ ok: true, models: ['model-a', 'model-b'] })
    expect(fetcher).toHaveBeenCalledWith('https://api.example/v1/models', expect.objectContaining({
      headers: { Authorization: 'Bearer secret-key' }, redirect: 'error', signal: expect.any(AbortSignal)
    }))
  })

  it('supports keyless local endpoints and never exposes provider error bodies', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('secret-key from server', { status: 401 }))
    vi.stubGlobal('fetch', fetcher)
    const result = await discoverCustomModels('http://localhost:1234/v1', null)
    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).not.toContain('secret-key')
    expect(fetcher).toHaveBeenCalledWith('http://localhost:1234/v1/models', expect.objectContaining({ headers: {} }))
  })

  it('rejects invalid input before networking and handles malformed and oversized responses', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('invalid')).mockResolvedValueOnce(new Response('x'.repeat(1_048_577)))
    vi.stubGlobal('fetch', fetcher)
    expect((await discoverCustomModels('file:///tmp/a', 'key')).ok).toBe(false)
    expect((await discoverCustomModels('https://api.example', 'key\r\nInjected: value')).ok).toBe(false)
    expect(fetcher).not.toHaveBeenCalled()
    expect((await discoverCustomModels('https://api.example', null)).ok).toBe(false)
    expect((await discoverCustomModels('https://api.example', null)).ok).toBe(false)
  })
})
