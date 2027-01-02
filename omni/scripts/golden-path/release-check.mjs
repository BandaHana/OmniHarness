// Offline release checks. This script never launches Electron or a provider.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '../..')
const output = resolve(process.argv[2] ?? join(root, 'reports/evidence/release-check'))
const read = (path) => readFileSync(join(root, path), 'utf8')
const scenario = JSON.parse(read('scripts/golden-path/release-scenario.json'))
const checks = []
function check(name, condition) {
  checks.push({ name, status: condition ? 'passed' : 'failed' })
}
check('scenario has fixed local input and expected output',
  scenario.project.files['greeting.txt'] === 'Hello\n' && scenario.expected.content === 'Welcome\n' &&
  ['approval', 'build', 'diff', 'cancel', 'recovery'].every((key) => typeof scenario.expected[key] === 'string'))
const ipc = read('src/main/ipc.ts')
const preload = read('src/preload/index.ts')
for (const route of ['proposals.review', 'proposals.getPreview', 'proposals.getReviewState', 'proposals.revise',
  'proposals.compareRefs', 'proposals.decide', 'execution.listTasks', 'execution.getTask', 'execution.reviewWorkspace',
  'execution.cancelTask', 'handoff.preview', 'handoff.confirm', 'memory.view', 'experience.search', 'experience.estimate']) {
  check('IPC wiring ' + route, ipc.includes("'" + route + "'") && preload.includes("call('" + route + "')"))
}
for (const [file, symbols] of [
  ['src/renderer/src/components/PlanReview.tsx', ['BuildButton', 'proposals.decide', 'buildPlan']],
  ['src/renderer/src/components/IntentPreviewPanel.tsx', ['RevisionController', 'compareRefs']],
  ['src/renderer/src/components/SidePanel.tsx', ['BuildButton', 'ProjectMemoryDialog']],
  ['src/renderer/src/components/execution/ExecutionMonitorPane.tsx', ['ScopeVerificationPanel', 'RuntimeHandoffPanel', 'ExperienceHistorySearch', 'RecoveryPanel']],
  ['src/renderer/src/components/execution/RecoveryPanel.tsx', ['proposals.getPreview', 'inspect-workspace', 'revise-proposal']]
]) {
  const source = read(file)
  for (const symbol of symbols) check('renderer ' + symbol, source.includes(symbol))
}
check('Main recovery projection', read('src/main/omniharness/governance/executionApi.ts').includes('recoveryDetail(await repository.get('))
mkdirSync(output, { recursive: true })
const runs = []
function run(name, args) {
  const result = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...args],
    { cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 })
  writeFileSync(join(output, name + '.log'), (result.stdout ?? '') + (result.stderr ?? '') + (result.error?.message ?? ''))
  const summary = /Tests\s+(\d+) passed(?: \| (\d+) skipped)?/.exec(result.stdout ?? '')
  runs.push({ name, status: result.status === 0 ? 'passed' : 'failed', exitCode: result.status,
    passed: summary ? Number(summary[1]) : null, skipped: summary ? Number(summary[2] ?? 0) : null })
}
run('native-synthetic', ['tests/main/omniharness/proposalIntegration.test.ts', '-t',
  'captures a Native Plan|binds an actual Native edit|creates a new full version|serializes two correction|cancels a queued task|reads Git changes|projects persisted historical|fresh unapproved cross-runtime'])
run('contract', ['tests/shared/b7C01Contract.test.ts'])
run('read-only-and-handoff', ['tests/main/omniharness/memory/', 'tests/main/omniharness/verification/',
  'tests/main/omniharness/runtime/handoff.test.ts', 'tests/main/omniharness/experience/',
  'tests/main/services/checkpointEvidence.test.ts'])
run('governance', ['tests/main/omniharness/governance/execution.test.ts'])
run('renderer', ['tests/renderer/proposals/', 'tests/renderer/execution/', 'tests/renderer/release/', 'tests/renderer/recovery/'])
const result = { recordedAt: new Date().toISOString(), scenario: scenario.name, checks, syntheticTests: runs,
  actualElectronIPC: 'not_run', liveProvider: 'not_run',
  note: 'Static wiring and synthetic integration tests do not establish live Electron IPC or provider behavior.' }
writeFileSync(join(output, 'run.json'), JSON.stringify(result, null, 2) + '\n')
process.exitCode = checks.some((c) => c.status === 'failed') || runs.some((r) => r.status === 'failed') ? 1 : 0
console.log('Offline release check:', process.exitCode ? 'failed' : 'passed', output)
