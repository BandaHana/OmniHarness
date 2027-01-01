// Test-only Electron integration probe. Run after npm run build.
// The compiled Main copy receives a synthetic stream and an isolated userData path.
// Production source and the production bundle remain unchanged.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
const require = createRequire(import.meta.url)
const electron = require('electron')
const root = mkdtempSync(join(tmpdir(), 'omni-golden-probe-'))
const profile = join(root, 'profile')
const home = join(root, 'home')
const project = join(root, 'project')
for (const dir of [profile, home, project]) mkdirSync(dir)
writeFileSync(join(project, 'greeting.txt'), 'Hello\n')
for (const args of [['init', '-q'], ['config', 'user.name', 'Golden Probe'], ['config', 'user.email', 'probe@example.invalid'], ['add', '.'], ['commit', '-qm', 'baseline']]) {
  execFileSync('git', args, { cwd: project })
}
const output = resolve(process.argv[2] ?? 'reports/evidence/luna-gp/electron-probe.json')
const main = resolve('out/main/index.js')
const copy = resolve('out/main/golden-probe.cjs')
let source = readFileSync(main, 'utf8')
function replaceOnce(needle, replacement) {
  if (source.split(needle).length !== 2) throw new Error('Unexpected bundle structure: ' + needle)
  source = source.replace(needle, replacement)
}
// This function executes in the actual isolated Renderer through the production preload.
async function rendererProbe(projectPath) {
  const api = window.galaxy
  const evidence = { provider: 'synthetic', transport: 'Electron Main/Preload/Renderer IPC', steps: [] }
  const assert = (condition, message) => { if (!condition) throw new Error(message) }
  const wait = async (check) => {
    for (let n = 0; n < 200; n++) {
      const value = await check()
      if (value) return value
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('Timed out waiting for renderer IPC state')
  }
  const ref = (v) => ({ proposalId: v.proposalId, version: v.version, contentHash: v.contentHash })
  const project = await api.projects.create({ name: 'Golden probe', path: projectPath })
  const boot = await api.bootstrap()
  const model = boot.models.find((m) => m.subscription === 'Default')
  assert(model, 'Native model missing')
  const chat = await api.chats.create({ projectId: project.id, modelKey: model.key, effort: null, ultra: false, fast: false, permissionMode: 'ask', workspace: 'local' })
  const getReview = async () => {
    const state = await api.proposals.getReviewState(chat.id)
    return state.ok && state.data.latest ? state.data : null
  }
  await api.chats.send({ chatId: chat.id, text: 'GOLDEN_INITIAL Replace the greeting in greeting.txt with Hello there.', attachments: [], mode: 'plan' })
  const state1 = await wait(getReview)
  const v1 = state1.latest.ref
  const preview1 = await api.proposals.getPreview(chat.id, v1)
  assert(preview1.ok, 'Missing v1 preview')
  evidence.steps.push({ step: 'v1', ref: v1, summary: preview1.data.summary })
  const firstReview = await api.proposals.review(chat.id, state1.planPath)
  const approval1 = await api.proposals.decide(chat.id, { proposal: v1, decision: 'approve', expectedApprovalId: null, scope: firstReview.scope })
  const correction = 'Use Welcome instead of Hello there.'
  const receipt = await api.proposals.revise({ chatId: chat.id, expected: v1, category: 'outcome-change', text: correction })
  assert(receipt.ok && receipt.data.accepted, 'Correction not accepted')
  const state2 = await wait(async () => { const s = await getReview(); return s && s.latest.ref.version > v1.version ? s : null })
  const v2 = state2.latest.ref
  const preview2 = await api.proposals.getPreview(chat.id, v2)
  assert(preview2.ok && preview2.data.summary.previousMisunderstanding && preview2.data.summary.correctionCategory === 'outcome-change', 'Missing correction summary')
  const old = await api.proposals.getPreview(chat.id, v1)
  assert(old.ok && old.data.version.content === preview1.data.version.content && old.data.version.contentHash === v1.contentHash, 'v1 changed')
  const comparison = await api.proposals.compareRefs({ chatId: chat.id, from: v1, to: v2 })
  assert(comparison.ok && comparison.data.some((d) => d.type === 'added'), 'Comparison missing')
  evidence.steps.push({ step: 'v2', ref: v2, summary: preview2.data.summary, comparison: comparison.data })
  const build = (proposal, approvalId) => api.chats.send({ chatId: chat.id, text: 'Build', attachments: [], plan: state2.planPath, proposal: { ...proposal, approvalId } })
  for (const [name, approvalId, proposal] of [['old-approval', approval1.approvalId, v2], ['wrong-hash', approval1.approvalId, { ...v2, contentHash: '0'.repeat(64) }]]) {
    let rejected = false
    try { await build(proposal, approvalId) } catch { rejected = true }
    assert(rejected, name + ' was admitted')
    evidence.steps.push({ step: name, rejected })
  }
  const review2 = await api.proposals.review(chat.id, state2.planPath)
  const approval2 = await api.proposals.decide(chat.id, { proposal: v2, decision: 'approve', expectedApprovalId: review2.latestApproval?.approvalId ?? null, scope: review2.scope })
  await build(v2, approval2.approvalId)
  const pending = await wait(async () => (await api.chats.items(chat.id)).find((i) => i.kind === 'tool' && i.approval && i.status === 'awaiting'))
  await api.chats.approve(chat.id, pending.approval.id, 'allow')
  const task = await wait(async () => {
    const r = await api.execution.listTasks({ chatId: chat.id })
    return r.ok && r.data.items.find((t) => t.status === 'completed')
  })
  const detail = await api.execution.getTask(task.taskId)
  const events = await api.execution.listEvents(task.taskId, { limit: 100 })
  const diff = await api.execution.reviewWorkspace(task.taskId)
  assert(detail.ok && detail.data.approvalId === approval2.approvalId && detail.data.proposalContentHash === v2.contentHash, 'Wrong task binding')
  assert(events.ok && ['AgentActivity', 'HostExecutionEvent', 'WorkspaceChangeEvent'].every((type) => events.data.items.some((e) => e.eventType === type)), 'Missing evidence source')
  assert(diff.ok && diff.data.diffs.some((d) => d.path.endsWith('greeting.txt')), 'Task diff missing')
  evidence.steps.push({ step: 'build', approvalId: approval2.approvalId, task: detail.data, events: events.data.items, diff: diff.data.diffs })
  return evidence
}
function probeHook(win) {
  win.webContents.once('did-finish-load', async () => {
    try {
      const script = '(' + rendererProbe.toString() + ')(' + JSON.stringify(process.env.OMNI_PROBE_PROJECT) + ')'
      const evidence = await win.webContents.executeJavaScript(script)
      require('node:fs').writeFileSync(process.env.OMNI_PROBE_OUTPUT, JSON.stringify({ ...evidence, electron: process.versions.electron }, null, 2))
      require('electron').app.quit()
    } catch (error) {
      require('node:fs').writeFileSync(process.env.OMNI_PROBE_OUTPUT, JSON.stringify({ status: 'failed', error: String(error), electron: process.versions.electron }, null, 2))
      require('electron').app.quit()
    }
  })
}
replaceOnce('const electron = require("electron");', 'const electron = require("electron");\nelectron.app.setPath("userData", process.env.OMNI_PROBE_PROFILE);')
const synthetic = `
  const last = req.messages.findLast((m) => m.role === 'user');
  const text = typeof last?.content === 'string' ? last.content : '';
  const finishedTool = req.messages.at(-1)?.role === 'tool';
  const section = (goal, outcome) => ['## 任务目标', goal, '## 预期结果', outcome, '## 主要步骤', '- 修改问候', '## 预计文件或模块', '- greeting.txt', '## 技术假设', '- 保持单行', '## 不确定性', '- 无已知问题'].join('\\n');
  let patch;
  if (text.startsWith('The user explicitly corrected')) {
    patch = '*** Begin Patch\\n*** Update File: plan.md\\n@@\\n-' + section('更新问候', 'Hello there').split('\\n').join('\\n-') + '\\n+' + (section('更新问候', 'Welcome') + '\\n## 前次理解错误\\n此前误解了目标问候语。\\n## 纠错类别\\noutcome-change').split('\\n').join('\\n+') + '\\n*** End Patch';
  } else if (text.startsWith('Build approved proposal')) {
    patch = '*** Begin Patch\\n*** Update File: greeting.txt\\n@@\\n-Hello\\n+Welcome\\n*** End Patch';
  } else if (text.includes('GOLDEN_INITIAL')) {
    patch = '*** Begin Patch\\n*** Add File: plan.md\\n+---\\n+name: Golden Probe\\n+---\\n+' + section('更新问候', 'Hello there').split('\\n').join('\\n+') + '\\n*** End Patch';
  }
  const call = patch && !finishedTool ? { id: 'probe-edit', type: 'function', function: { name: 'Edit', arguments: JSON.stringify({ patch }) } } : null;
  if (call) req.onToolCall(call); else req.onText('Synthetic probe completed.');
  return { content: call ? '' : 'Synthetic probe completed.', reasoningDetails: [], toolCalls: call ? [call] : [], finishReason: 'stop', usage: null };
`
replaceOnce('async function streamChat(req) {', 'async function streamChat(req) {' + synthetic)
replaceOnce('async function generateTitle(firstMessage) {', 'async function generateTitle(firstMessage) { return "Golden probe";')
replaceOnce('windows.set(win.id, win);', 'windows.set(win.id, win);\n  (' + probeHook.toString() + ')(win);')
writeFileSync(copy, source)
mkdirSync(resolve(output, '..'), { recursive: true })
if (existsSync(output)) rmSync(output)
const child = spawn(electron, [copy], {
  env: { ...process.env, HOME: home, OMNI_PROBE_PROFILE: profile, OMNI_PROBE_PROJECT: project, OMNI_PROBE_OUTPUT: output },
  stdio: 'inherit'
})
const timeout = setTimeout(() => child.kill('SIGTERM'), 90000)
child.on('exit', (code, signal) => {
  clearTimeout(timeout)
  rmSync(copy, { force: true })
  if (existsSync(output)) {
    const result = JSON.parse(readFileSync(output, 'utf8'))
    result.workspace = { expected: 'Welcome\n', actual: readFileSync(join(project, 'greeting.txt'), 'utf8') }
    result.status ??= code === 0 && result.workspace.actual === 'Welcome\n' ? 'passed' : 'failed'
    writeFileSync(output, JSON.stringify(result, null, 2))
    process.exitCode = result.status === 'passed' ? 0 : 1
  } else {
    writeFileSync(output, JSON.stringify({ status: 'failed', code, signal, error: 'Electron exited without probe evidence' }, null, 2))
    process.exitCode = 1
  }
  rmSync(root, { recursive: true, force: true })
})
