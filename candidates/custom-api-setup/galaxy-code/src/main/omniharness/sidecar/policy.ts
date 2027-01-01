/** The historical P0 sidecar is optional. TypeScript Main owns governance. */
export function legacyPythonEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.OMNIHARNESS_ENABLE_LEGACY_PYTHON_CORE === '1'
}
