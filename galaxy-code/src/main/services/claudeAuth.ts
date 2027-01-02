import { store } from '../store'

export const CLAUDE_KEY_REQUIRED = 'Add an Anthropic API key in Settings → Providers, or set ANTHROPIC_API_KEY before launching OmniHarness.'

export function claudeApiKey(): string | null {
  return store.providerKey('anthropic') || process.env.ANTHROPIC_API_KEY?.trim() || null
}

export function claudeSdkEnv(): Record<string, string> {
  const key = claudeApiKey()
  if (!key) throw new Error(CLAUDE_KEY_REQUIRED)
  const systemVariables = ['PATH', 'HOME', 'USER', 'USERPROFILE', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'TMPDIR', 'TEMP', 'TMP', 'LANG', 'LC_ALL']
  const env: Record<string, string> = {}
  for (const name of systemVariables) {
    const value = process.env[name]
    if (value) env[name] = value
  }
  return {
    ...env,
    ANTHROPIC_API_KEY: key,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_AGENT_SDK_CLIENT_APP: 'omniharness'
  }
}
