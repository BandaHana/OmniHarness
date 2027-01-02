import { describe, expect, it } from 'vitest'
import { legacyPythonEnabled } from '../../../../src/main/omniharness/sidecar/policy'

describe('legacy Python startup policy', () => {
  it('defaults to disabled and requires an explicit opt-in', () => {
    expect(legacyPythonEnabled({})).toBe(false)
    expect(legacyPythonEnabled({ OMNIHARNESS_ENABLE_LEGACY_PYTHON_CORE: 'true' })).toBe(false)
    expect(legacyPythonEnabled({ OMNIHARNESS_ENABLE_LEGACY_PYTHON_CORE: '1' })).toBe(true)
  })
})
