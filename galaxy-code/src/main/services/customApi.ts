import { normalizeCustomApiUrl, type CustomModelDiscovery } from '@shared/customApi'

const MAX_RESPONSE_BYTES = 1_048_576

/** Discover model IDs without saving credentials or making an inference request. */
export async function discoverCustomModels(baseUrl: string, key: string | null): Promise<CustomModelDiscovery> {
  const base = typeof baseUrl === 'string' && normalizeCustomApiUrl(baseUrl)
  if (!base || (key !== null && (typeof key !== 'string' || /[\r\n]/.test(key)))) {
    return { ok: false, message: 'Enter a valid HTTP or HTTPS base URL and API key.' }
  }
  try {
    const response = await fetch(`${base}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) {
      await response.body?.cancel()
      return { ok: false, message: 'Model discovery failed. Check the URL and key, or enter a model ID manually.' }
    }
    const reader = response.body?.getReader()
    if (!reader) return { ok: true, models: [] }
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel()
        return { ok: false, message: 'Model list is too large. Enter a model ID manually.' }
      }
      chunks.push(value)
    }
    const json: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const data = json && typeof json === 'object' && 'data' in json ? json.data : null
    if (!Array.isArray(data)) return { ok: false, message: 'Model list format is unsupported. Enter a model ID manually.' }
    const models = [...new Set(data.flatMap((entry: unknown) => {
      const id = entry && typeof entry === 'object' && 'id' in entry ? entry.id : null
      return typeof id === 'string' && id.trim() && id.length <= 256 && !/[\r\n,]/.test(id) && (!key || !id.includes(key)) ? [id.trim()] : []
    }))].slice(0, 2000)
    return { ok: true, models }
  } catch {
    return { ok: false, message: 'Could not load models. Check the URL and key, or enter a model ID manually.' }
  }
}
