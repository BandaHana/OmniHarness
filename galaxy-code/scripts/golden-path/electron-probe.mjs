// Test-only Electron integration probe. Run after npm run build.
// Loopback model fixture exercises the actual custom provider and streaming client.
import { createServer } from 'node:http'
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
for (const dir of [profile, home, project, project + '-other']) mkdirSync(dir)
writeFileSync(join(project, 'greeting.txt'), 'Hello\n')
for (const args of [['init', '-q'], ['config', 'user.name', 'Golden Probe'], ['config', 'user.email', 'probe@example.invalid'], ['add', '.'], ['commit', '-qm', 'baseline']]) {
  execFileSync('git', args, { cwd: project })
}
const output = resolve(process.argv[2] ?? 'reports/evidence/luna-gp/electron-probe.json')
const main = resolve('out/main/index.js')
const copy = resolve('out/main/golden-probe-' + process.pid + '.cjs')
let source = readFileSync(main, 'utf8')
function replaceOnce(needle, replacement) {
  if (source.split(needle).length !== 2) throw new Error('Unexpected bundle structure: ' + needle)
  source = source.replace(needle, replacement)
}
// This function executes in the actual isolated Renderer through the production preload.
async function rendererProbe(projectPath, baseUrl, previous) {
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
  const marker = 'Golden memory 75B'
  if (previous) {
    const task = await api.execution.getTask(previous.taskId)
    const cancelled = await api.execution.getTask(previous.steps.find(s => s.step === 'cancel-pending-edit').taskId)
    assert(cancelled.ok && cancelled.data.status === 'cancelled', 'Lost cancellation')
    const memory = await api.memory.view(previous.chatId)
    const boot = await api.bootstrap()
    assert(task.ok && task.data.status === 'completed', 'Lost completed task')
    assert(memory.entries.some(e => e.content === marker), 'Lost project memory')
    assert(boot.models.some(m => m.id === 'custom/probe/golden'), 'Lost provider')
    return { ...previous, restart: 'passed' }
  }
  const discovery = await api.settings.discoverCustomModels(baseUrl, null)
  assert(discovery.ok && discovery.models.includes('golden'), 'Discovery failed')
  await api.settings.update({ customProviders: [{ id: 'probe', name: 'Probe', baseUrl, models: discovery.models, enabled: true }] })
  evidence.steps.push({ step: 'custom-model-discovery' })
  const project = await api.projects.create({ name: 'Golden probe', path: projectPath })
  const boot = await api.bootstrap()
  const model = boot.models.find((m) => m.id === 'custom/probe/golden')
  assert(model, 'Native model missing')
  const chat = await api.chats.create({ projectId: project.id, modelKey: model.key, effort: null, ultra: false, fast: false, permissionMode: 'ask', workspace: 'local' })
  const edit = await api.memory.prepareEdit(chat.id, { action: 'add', content: marker })
  await api.memory.confirmEdit(chat.id, edit.token)
  const entry = (await api.memory.view(chat.id)).entries.find(e => e.content === marker)
  assert(entry, 'Memory missing')
  await api.memory.setSharing(chat.id, 'galaxy-native', true)
  await api.memory.grant(chat.id, 'galaxy-native', [{ id: entry.id, revision: entry.revision }])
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
  const review2 = await api.proposals.review(chat.id, state2.planPath)
  const approval2 = await api.proposals.decide(chat.id, { proposal: v2, decision: 'approve', expectedApprovalId: review2.latestApproval?.approvalId ?? null, scope: review2.scope })
  for (const [name, approvalId, proposal, reason] of [
    ['old-approval', approval1.approvalId, v2, 'requires an active approval'],
    ['wrong-hash', approval2.approvalId, { ...v2, contentHash: '0'.repeat(64) }, 'version or hash is stale']
  ]) {
    let rejected = false
    try { await build(proposal, approvalId) } catch (error) {
      if (!String(error).includes(reason)) throw error
      rejected = true
    }
    assert(rejected, name + ' was admitted')
    evidence.steps.push({ step: name, rejected, reason })
  }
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
  const git = await api.projects.git(project.id)
  assert(git.isRepo && git.branch, 'Git project missing')
  const tab = await api.terminal.create(projectPath)
  let output = ''
  const unsubscribe = api.onUiEvent(event => {
    if (event.type === 'terminal-output' && event.tabId === tab) output += event.text
  })
  try {
    await api.terminal.write(tab, 'cat greeting.txt\r')
    await wait(() => output.includes('Welcome'))
    evidence.steps.push({ step: 'git-terminal-read' })
  } finally {
    unsubscribe()
    await api.terminal.close(tab)
  }
  const other = await api.chats.create({ projectId: project.id, modelKey: model.key, effort: null, ultra: false, fast: false, permissionMode: 'ask', workspace: 'local' })
  const otherId = other.id
  assert((await api.memory.view(otherId)).entries.some(e => e.content === marker), 'Shared project entry missing')
  const separate = await api.projects.create({ name: 'Separate project', path: projectPath + '-other' })
  const isolated = await api.chats.create({ projectId: separate.id, modelKey: model.key, effort: null, ultra: false, fast: false, permissionMode: 'ask', workspace: 'local' })
  assert(!(await api.memory.view(isolated.id)).entries.length, 'Project memory leaked')
  evidence.steps.push({ step: 'memory-project-isolation' })
  await api.chats.send({ chatId: otherId, text: 'GOLDEN_INITIAL CANCEL_CASE Change Welcome to Goodbye in greeting.txt', attachments: [], mode: 'plan' })
  const next = await wait(async () => {
    const result = await api.proposals.getReviewState(otherId)
    return result.ok && result.data.latest && result.data
  })
  const review = await api.proposals.review(otherId, next.planPath)
  const approval = await api.proposals.decide(otherId, { proposal: next.latest.ref, decision: 'approve', expectedApprovalId: null, scope: review.scope })
  await api.chats.send({ chatId: otherId, text: 'Build', attachments: [], plan: next.planPath, proposal: { ...next.latest.ref, approvalId: approval.approvalId } })
  const blocked = await wait(async () => (await api.chats.items(otherId)).find(i => i.kind === 'tool' && i.approval && i.status === 'awaiting'))
  const tasks = await api.execution.listTasks({ chatId: otherId })
  const cancelId = tasks.data.items[0].taskId
  assert(cancelId !== task.taskId, 'Unexpected task for cancellation')
  const cancel = await api.execution.cancelTask(cancelId)
  assert(cancel.ok, 'Cancellation failed')
  await wait(async () => (await api.execution.getTask(cancelId)).data.status === 'cancelled')
  // A stale user response must not let the pending edit write after cancellation.
  await api.chats.approve(otherId, blocked.approval.id, 'allow').catch(() => {})
  evidence.steps.push({ step: 'cancel-pending-edit', taskId: cancelId })
  return { ...evidence, chatId: chat.id, taskId: task.taskId }
}
function probeHook(win, rendererProbe) {
  win.webContents.once('did-finish-load', async () => {
    try {
      const previous = process.env.OMNI_PROBE_RESTART
        ? JSON.parse(require('node:fs').readFileSync(process.env.OMNI_PROBE_OUTPUT, 'utf8')) : null
      const args = [process.env.OMNI_PROBE_PROJECT, process.env.OMNI_PROBE_URL, previous]
      const script = '(' + rendererProbe.toString() + ')(...' + JSON.stringify(args) + ')'
      const evidence = await win.webContents.executeJavaScript(script)
      require('node:fs').writeFileSync(process.env.OMNI_PROBE_OUTPUT, JSON.stringify({ ...evidence, electron: process.versions.electron }, null, 2))
      require('electron').app.quit()
    } catch (error) {
      require('node:fs').writeFileSync(process.env.OMNI_PROBE_OUTPUT, JSON.stringify({ status: 'failed', error: String(error), stack: error.stack, electron: process.versions.electron }, null, 2))
      require('electron').app.quit()
    }
  })
}
replaceOnce('const electron = require("electron");', 'const electron = require("electron");\nelectron.app.setPath("userData", process.env.OMNI_PROBE_PROFILE);')
function synthetic(req) {
  const last = req.messages.findLast((m) => m.role === 'user');
  const text = typeof last?.content === 'string' ? last.content : '';
  const cancelling = JSON.stringify(req.messages).includes('CANCEL_CASE') || text.includes('Goodbye')
  const finishedTool = req.messages.at(-1)?.role === 'tool';
  const section = (goal, outcome) => ['## 任务目标', goal, '## 预期结果', outcome, '## 主要步骤', '- 修改问候', '## 预计文件或模块', '- greeting.txt', '## 技术假设', '- 保持单行', '## 不确定性', '- 无已知问题'].join('\n');
  let patch;
  if (text.startsWith('The user explicitly corrected')) {
    patch = '*** Begin Patch\n*** Update File: plan.md\n@@\n-' + section('更新问候', 'Hello there').split('\n').join('\n-') + '\n+' + (section('更新问候', 'Welcome') + '\n## 前次理解错误\n此前误解了目标问候语。\n## 纠错类别\noutcome-change').split('\n').join('\n+') + '\n*** End Patch';
  } else if (text.startsWith('Build approved proposal')) {
    patch = '*** Begin Patch\n*** Update File: greeting.txt\n@@\n-Hello\n+Welcome\n*** End Patch';
  } else if (text.includes('GOLDEN_INITIAL')) {
    patch = '*** Begin Patch\n*** Add File: plan.md\n+---\n+name: Golden Probe\n+---\n+' + section('更新问候', 'Hello there').split('\n').join('\n+') + '\n*** End Patch';
  }
  if (cancelling && patch) patch = patch.replace('Hello there', 'Goodbye').replace('-Hello\n+Welcome', '-Welcome\n+Goodbye')
  const call = patch && !finishedTool ? { id: 'probe-edit', type: 'function', function: { name: 'Edit', arguments: JSON.stringify({ patch }) } } : null;
  return call ? { tool_calls: [{ index: 0, ...call }] } : { content: 'Synthetic probe completed.' }
}
let memoryReceived = false
let cancelPatch = false
const server = createServer(async (req, res) => {
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'golden' }] }))
  if (req.url !== '/v1/chat/completions') {
    res.writeHead(404).end()
    return
  }
  let body = ''
  for await (const chunk of req) body += chunk
  const request = JSON.parse(body)
  memoryReceived ||= body.includes('Golden memory 75B')
  const delta = synthetic(request)
  if (delta.tool_calls) {
    const { patch } = JSON.parse(delta.tool_calls[0].function.arguments)
    cancelPatch ||= patch.includes('-Welcome\n+Goodbye')
  }

  const chunk = JSON.stringify({ choices: [{ index: 0, delta, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }] })
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  res.end('data: ' + chunk + '\n\ndata: [DONE]\n\n')
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
// Stub only the three expected native memory dialogs in the disposable Main copy.
const memoryDialog = 'const confirmMemoryAction = async (message, detail2) => {'
replaceOnce(memoryDialog, memoryDialog + `
    const allowed = new Map([
      ['Confirm project memory change', 'Golden memory 75B'],
      ['Allow project memory sharing', 'Runtime: galaxy-native'],
      ['Share project memory with galaxy-native', 'Golden memory 75B']
    ])
    if (allowed.has(message) && detail2.includes(allowed.get(message))) return
    throw new Error('Unexpected memory prompt')
`)
replaceOnce('async function generateTitle(firstMessage) {', 'async function generateTitle(firstMessage) { return "Golden probe";')
replaceOnce('windows.set(win.id, win);', 'windows.set(win.id, win);\n  (' + probeHook.toString() + ')(win, ' + rendererProbe.toString() + ');')
writeFileSync(copy, source)
mkdirSync(resolve(output, '..'), { recursive: true })
if (existsSync(output)) rmSync(output)
function launch(restart) {
  const child = spawn(electron, [copy], {
    env: {
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: tmpdir(),
      OMNI_PROBE_URL: 'http://127.0.0.1:' + server.address().port + '/v1',
      OMNI_PROBE_RESTART: restart ? '1' : '', OMNI_PROBE_PROFILE: profile,
      OMNI_PROBE_PROJECT: project, OMNI_PROBE_OUTPUT: output
    },
    stdio: 'inherit'
  })
  const timeout = setTimeout(() => child.kill('SIGKILL'), 90000)
  child.on('exit', (code, signal) => {
    clearTimeout(timeout)
    if (existsSync(output)) {
      const result = JSON.parse(readFileSync(output, 'utf8'))
      result.workspace = { expected: 'Welcome\n', actual: readFileSync(join(project, 'greeting.txt'), 'utf8') }
      if (!restart && code === 0 && !result.error) return launch(true)
      result.cancelPatch = cancelPatch
      result.memoryReceived = memoryReceived
      result.status ??= result.restart === 'passed' && cancelPatch && memoryReceived && code === 0 && result.workspace.actual === 'Welcome\n' ? 'passed' : 'failed'
      writeFileSync(output, JSON.stringify(result, null, 2))
      process.exitCode = result.status === 'passed' ? 0 : 1
    } else {
      writeFileSync(output, JSON.stringify({ status: 'failed', code, signal, error: 'Electron exited without probe evidence' }, null, 2))
      process.exitCode = 1
    }
    server.close()
    rmSync(copy, { force: true })
    rmSync(root, { recursive: true, force: true, maxRetries: 6 })
  })
}
launch(false)
