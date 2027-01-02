/** Accept a base URL or a pasted OpenAI chat endpoint. Credentials belong in the key field. */
export function normalizeCustomApiUrl(input: string): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!/^https?:\/\/[^/\s]/i.test(trimmed) || /\s/.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null
    const path = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|models)$/, '')
    return `${url.origin}${path}`
  } catch {
    return null
  }
}

export type CustomModelDiscovery =
  | { ok: true; models: string[] }
  | { ok: false; message: string }
