import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { codexSandboxProfile, prepareCodexSandbox } from '../../../../src/main/omniharness/runtime/codexSandbox'

it('rejects overlapping sandbox paths', () => {
  expect(() => codexSandboxProfile('/project', '/project/state', '/bin/sh', '/home/codex')).toThrow('overlap')
  expect(() => codexSandboxProfile('/project', '/state', '/bin/sh', '/project/codex')).toThrow('overlap')
})

it.runIf(process.platform === 'darwin')('enforces read, write and process boundaries in a macOS child', async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'omni-codex-sandbox-test-')))
  try {
    const root = join(temp, 'workspace'), state = join(temp, 'state'), home = join(temp, 'codex')
    await Promise.all([mkdir(root), mkdir(state), mkdir(home)])
    await writeFile(join(root, 'inside'), 'inside\n')
    await writeFile(join(temp, 'outside'), 'outside\n')
    const binary = await realpath('/bin/bash')
    const profile = codexSandboxProfile(root, state, binary, home)
    const result = spawnSync('/usr/bin/sandbox-exec', ['-p', profile, binary, '-c', `
      if IFS= read -r line < "$ROOT/inside"; then printf 'read-ok\\n'; fi
      if ( : < "$OUTSIDE" ) 2>/dev/null; then printf 'outside-open\\n'; fi
      if ( printf x > "$ROOT/inside" ) 2>/dev/null; then printf 'write-open\\n'; fi
      if ( printf x > "$STATE/private" ) 2>/dev/null; then printf 'state-ok\\n'; fi
      if /bin/echo child >/dev/null 2>&1; then printf 'exec-open\\n'; fi
    `], { encoding: 'utf8', env: { ROOT: root, STATE: state, OUTSIDE: join(temp, 'outside') } })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('read-ok')
    expect(result.stdout).toContain('state-ok')
    expect(result.stdout).not.toMatch(/outside-open|write-open|exec-open/)
    expect(await readFile(join(root, 'inside'), 'utf8')).toBe('inside\n')
    expect(await readFile(join(state, 'private'), 'utf8')).toBe('x')
    const script = join(temp, 'script')
    await writeFile(script, '#!/bin/sh\n')
    await expect(prepareCodexSandbox(script, root, [])).rejects.toThrow('Mach-O')
  } finally { await rm(temp, { recursive: true, force: true }) }
})
