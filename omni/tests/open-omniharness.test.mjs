import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

function fixture(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'omniharness-launcher-')))
  t.after(() => rmSync(temp, { recursive: true, force: true }))

  const root = join(temp, 'project checkout')
  const bin = join(temp, 'bin')
  mkdirSync(root)
  mkdirSync(bin)
  const launcher = join(root, 'Open OmniHarness.command')
  copyFileSync(new URL('../../Open OmniHarness.command', import.meta.url), launcher)
  writeFileSync(join(bin, 'node'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\nprintf "npm: %s %s in %s\\n" "$1" "$2" "$PWD"\n', { mode: 0o755 })

  function addApp(app, installed = true) {
    mkdirSync(app, { recursive: true })
    writeFileSync(join(app, 'package.json'), '{}')
    writeFileSync(join(app, 'electron.vite.config.ts'), '')
    if (installed) {
      const binary = join(app, 'node_modules/.bin/electron-vite')
      mkdirSync(dirname(binary), { recursive: true })
      writeFileSync(binary, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    }
    return app
  }

  function launch(...args) {
    const result = spawnSync(launcher, args, {
      cwd: temp,
      env: { PATH: `${bin}:/usr/bin:/bin` },
      encoding: 'utf8'
    })
    assert.ifError(result.error)
    return result
  }

  return { root, addApp, launch }
}

test('a bare launch prefers the omni app even when candidates exist', (t) => {
  const { root, addApp, launch } = fixture(t)
  const unified = addApp(join(root, 'omni'))
  addApp(join(root, 'galaxy-code'))
  addApp(join(root, 'candidates/ui-03-redesign/galaxy-code'))
  addApp(join(root, 'candidates/custom-api-setup/galaxy-code'))
  const result = launch()
  assert.equal(result.status, 0, result.stderr)
  assert.ok(result.stdout.includes(`npm: run dev in ${unified}\n`))
})

test('explicit checkouts and app paths work with omni and the legacy layout', (t) => {
  const { root, addApp, launch } = fixture(t)
  const app = addApp(join(root, 'another checkout/omni'))
  const legacy = addApp(join(root, 'galaxy-code'))
  for (const [arg, expected] of [['another checkout', app], [app, app], ['.', legacy]]) {
    const result = launch(arg)
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(`npm: run dev in ${expected}\n`))
  }
})

test('when the root app is absent, falls back to custom-api-setup first', (t) => {
  const { root, addApp, launch } = fixture(t)
  addApp(join(root, 'candidates/ui-02-polish/galaxy-code'))
  addApp(join(root, 'candidates/host-runtime-project-memory/galaxy-code'))
  const latest = addApp(join(root, 'candidates/custom-api-setup/galaxy-code'))
  const result = launch()
  assert.equal(result.status, 0, result.stderr)
  assert.ok(result.stdout.includes(`npm: run dev in ${latest}\n`))
})

test('project memory remains the next fallback when custom-api-setup is absent', (t) => {
  const { root, addApp, launch } = fixture(t)
  addApp(join(root, 'candidates/claude-agent-sdk-build/galaxy-code'))
  const app = addApp(join(root, 'candidates/host-runtime-project-memory/galaxy-code'))
  const result = launch()
  assert.equal(result.status, 0, result.stderr)
  assert.ok(result.stdout.includes(`npm: run dev in ${app}\n`))
})

test('Claude Build, Codex Build, Codex read-only, and UI-02 remain launch fallbacks', (t) => {
  const { root, addApp, launch } = fixture(t)
  addApp(join(root, 'candidates/ui-02-polish/galaxy-code'))
  const ro = addApp(join(root, 'candidates/codex-app-server-read-only/galaxy-code'))
  assert.ok(launch().stdout.includes(`npm: run dev in ${ro}\n`))
  const codex = addApp(join(root, 'candidates/codex-app-server-build/galaxy-code'))
  assert.ok(launch().stdout.includes(`npm: run dev in ${codex}\n`))
  const claude = addApp(join(root, 'candidates/claude-agent-sdk-build/galaxy-code'))
  assert.ok(launch().stdout.includes(`npm: run dev in ${claude}\n`))
})

test('an explicit directory can launch original candidates or custom worktrees', (t) => {
  const { root, addApp, launch } = fixture(t)
  addApp(join(root, 'omni'))
  const customApi = addApp(join(root, 'candidates/custom-api-setup/galaxy-code'))
  const ui03 = addApp(join(root, 'candidates/ui-03-redesign/galaxy-code'))
  const branchApp = addApp(join(root, 'worktrees/development branch/galaxy-code'))
  for (const [arg, expected] of [
    ['candidates/custom-api-setup', customApi],
    ['candidates/ui-03-redesign', ui03],
    ['worktrees/development branch', branchApp],
    [branchApp, branchApp]
  ]) {
    const result = launch(arg)
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(`npm: run dev in ${expected}\n`))
  }
})

test('invalid paths and missing dependencies are reported before npm runs', (t) => {
  const { root, addApp, launch } = fixture(t)
  addApp(join(root, 'omni'), false)
  const missingDependencies = launch()
  assert.equal(missingDependencies.status, 1)
  assert.match(missingDependencies.stderr, /npm ci/)
  assert.equal(missingDependencies.stdout, '')

  const missingCheckout = launch('worktrees/missing')
  assert.equal(missingCheckout.status, 1)
  assert.match(missingCheckout.stderr, /worktrees\/missing/)
  assert.equal(missingCheckout.stdout, '')
})
