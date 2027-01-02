import { afterEach, describe, expect, it, vi } from 'vitest'
import { customModelId, resolveModels, hasModelKey } from '@shared/catalog'
import type { CustomProvider, SecretState, Settings } from '@shared/types'

const state = vi.hoisted(() => ({
  providers: [] as CustomProvider[],
  key: null as string | null
}))
vi.mock('electron', () => ({ shell: {} }))
vi.mock('../../../src/main/store', () => ({
  store: {
    get settings() { return { customProviders: state.providers, disabledProviders: [] } },
    get openRouterKey() { return null },
    providerKey: () => state.key
  }
}))
import { complete, streamChat } from '../../../src/main/services/openrouter'

afterEach(() => {
  vi.unstubAllGlobals()
  state.providers = []
  state.key = null
})

describe('custom API routing', () => {
  it('makes a named custom model selectable and sends chat directly without an OpenRouter key', async () => {
    state.providers = [{ id: 'local', name: 'My API', baseUrl: 'http://localhost:1234/v1/', models: ['vendor/model'], enabled: true }]
    state.key = 'fixture-key'
    const id = customModelId('local', 'vendor/model')
    const settings = { customModels: [], customProviders: state.providers, disabledModels: [], enabledModels: [], disabledProviders: [] } as unknown as Settings
    expect(resolveModels(settings).find((model) => model.id === id)?.name).toBe('vendor/model (My API)')
    expect(hasModelKey({ openRouterKey: false, providerKeys: {} } as SecretState, settings, id)).toBe(true)
    const fetcher = vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: 'answer' } }] }))
    vi.stubGlobal('fetch', fetcher)
    expect(await complete(id, [{ role: 'user', content: 'hello' }])).toBe('answer')
    const [url, options] = fetcher.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:1234/v1/chat/completions')
    expect(options.headers).toMatchObject({ Authorization: 'Bearer fixture-key' })
    expect(options.redirect).toBe('error')
    expect(JSON.parse(options.body as string).model).toBe('vendor/model')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('streams from a keyless custom endpoint without checking OpenRouter credits', async () => {
    state.providers = [{ id: 'local', name: 'Local', baseUrl: 'http://localhost:1234/v1', models: ['local-model'], enabled: true }]
    const fetcher = vi.fn().mockResolvedValue(new Response('data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n'))
    vi.stubGlobal('fetch', fetcher)
    const onText = vi.fn()
    const result = await streamChat({ model: customModelId('local', 'local-model'), messages: [{ role: 'user', content: 'hi' }], signal: new AbortController().signal, onText, onReasoning: () => {} })
    expect(result.content).toBe('hello')
    expect(onText).toHaveBeenCalledWith('hello')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty('Authorization')
  })

  it('does not expose an error body from the custom provider', async () => {
    state.providers = [{ id: 'local', name: 'Local', baseUrl: 'https://api.example/v1', models: ['model'], enabled: true }]
    state.key = 'fixture-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('fixture-key', { status: 401 })))
    await expect(complete(customModelId('local', 'model'), [])).rejects.toThrow('Custom provider request failed (HTTP 401)')
  })
})
