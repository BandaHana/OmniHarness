const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdirSync, realpathSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { app, ipcMain } = require('electron')

const root = realpathSync(process.env.OMNI_GUI_FIXTURE)
const source = realpathSync(process.env.OMNI_GALAXY_SOURCE)
const profile = join(root, 'profile')
const home = join(root, 'home')
require('node:os').homedir = () => home
process.env.HOME = home
mkdirSync(join(profile, 'chats'), { recursive: true })
const now = Date.now()
const inputs = ['A', 'B'].map((suffix) => {
  const cwd = join(root, 'workspace-' + suffix)
  const chatId = 'c_execution_smoke_' + suffix
  const projectId = 'project-' + suffix
  const plan = join(home, '.galaxy', chatId, 'artifacts', 'plan.md')
  mkdirSync(join(plan, '..'), { recursive: true })
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'tracked.txt'), 'workspace ' + suffix + '\n')
  for (const args of [['init', '-q'], ['add', '.'], ['-c', 'user.name=Smoke', '-c', 'user.email=smoke@example.invalid', 'commit', '-qm', 'base']]) {
    execFileSync('git', args, { cwd })
  }
  writeFileSync(plan, '---\nname: Execution smoke ' + suffix + '\n---\nInspect workspace ' + suffix + '.\n')
  writeFileSync(join(profile, 'chats', chatId + '.json'), JSON.stringify({ engine: {}, items: [
    { kind: 'user', id: 'user-' + suffix, ts: now, text: 'Review a proposal', attachments: [], mode: 'plan' },
    { kind: 'tool', id: 'plan-' + suffix, ts: now, endedAt: now, status: 'done', tool: 'create', name: 'Edit',
      title: 'Create plan', input: {}, meta: { diffs: [{ path: plan, added: 4, removed: 0, created: true, patch: '@@ -0,0 +1 @@\n+Plan\n' }] } }
  ] }))
  return { cwd, chatId, projectId, plan, suffix }
})
writeFileSync(join(profile, 'projects.json'), JSON.stringify(inputs.map(({ cwd, suffix, projectId }) =>
  ({ id: projectId, name: 'Smoke workspace ' + suffix, path: cwd, createdAt: now, isGit: true }))))
writeFileSync(join(profile, 'chats.json'), JSON.stringify(inputs.map(({ chatId, projectId, suffix }) => ({
  id: chatId, projectId, title: 'Smoke chat ' + suffix, createdAt: now, updatedAt: now, status: 'idle', unread: false,
  modelKey: 'Default:custom/smoke/model', initialSubscription: 'Default', effort: null, ultra: false, fast: false,
  ultrafast: false, permissionMode: 'ask', workspace: 'local', worktree: null, queued: [],
  usage: { inputTokens: 0, outputTokens: 0, cost: 0, contextTokens: 0 }
}))))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ appContext: false, acpAgents: [],
  customProviders: [{ id: 'smoke', name: 'Smoke provider', baseUrl: 'http://127.0.0.1:1/v1', models: ['model'], enabled: true }],
  accounts: { claude: { enabled: false, binaryPath: '/nonexistent/smoke-claude' }, codex: { enabled: false, binaryPath: '/nonexistent/smoke-codex' } } }))

// Keep the runtime deterministic and offline. Production chat, tool dispatch, Main persistence,
// IPC, preload and the renderer all run normally. No task or event records are seeded.
global.fetch = async (url, options) => {
  if (!String(url).endsWith('/chat/completions')) return new Response('{}', { status: 404 })
  const body = JSON.parse(options.body)
  if (!body.stream) return Response.json({ choices: [{ message: { content: 'Smoke run' } }] })
  const lastUser = body.messages.findLast((message) => message.role === 'user')
  const isSecond = JSON.stringify(lastUser).includes('Inspect workspace B.')
  if (isSecond) {
    return new Promise((_, reject) => {
      const abort = () => reject(new DOMException('Smoke runtime cancelled', 'AbortError'))
      if (options.signal.aborted) abort()
      else options.signal.addEventListener('abort', abort, { once: true })
    })
  }
  const toolResult = body.messages.at(-1)?.role === 'tool'
  if (!toolResult) writeFileSync(join(inputs[0].cwd, 'tracked.txt'), 'workspace A changed during execution\n')
  const delta = toolResult ? { content: 'Inspection finished.' } : { tool_calls: Array.from({ length: 12 }, (_, index) => ({
    index, id: 'smoke-read-' + index, function: { name: 'Read', arguments: JSON.stringify({ path: 'tracked.txt', offset: 1, limit: index + 1 }) }
  })) }
  return new Response('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: toolResult ? 'stop' : 'tool_calls' }] }) +
    '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
}

let failList = false
const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) => handle(channel, (event, method, ...args) => {
  if (failList && method === 'execution.listTasks') throw new Error('Execution smoke transport failure')
  return listener(event, method, ...args)
})

app.setPath('userData', profile)
app.setAppPath(source)
const timeout = setTimeout(() => { console.error('Execution UI audit timed out'); app.exit(1) }, 45000)
app.once('browser-window-created', (_, window) => {
  window.setSize(1510, 980)
  window.webContents.once('did-finish-load', async () => {
    const screenshot = async (name) => {
      await new Promise((resolve) => setTimeout(resolve, 250))
      writeFileSync(join(root, name + '.png'), (await window.webContents.capturePage()).toPNG())
    }
    const evaluate = (code, data) => window.webContents.executeJavaScript(`(${code})(${JSON.stringify(data ?? null)})`)
    try {
      const tasks = await evaluate(async (inputs) => {
        const g = window.galaxy
        window.executionAudit = {
          find: (label) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === label && el.getClientRects().length),
          async wait(probe, label) {
            for (let i = 0; i < 130; i++) {
              const result = await probe()
              if (result) return result
              await new Promise((resolve) => setTimeout(resolve, 75))
            }
            throw new Error('Timed out waiting for ' + label)
          }
        }
        const { wait } = window.executionAudit
        const ids = []
        for (const { chatId, plan, suffix } of inputs) {
          const review = await g.proposals.review(chatId, plan)
          if (!review?.scope) throw new Error('Missing review scope for ' + chatId)
          const { proposalId, version, contentHash } = review.document.versions.at(-1)
          const proposal = { proposalId, version, contentHash }
          const approval = await g.proposals.decide(chatId, { proposal, scope: review.scope, decision: 'approve', expectedApprovalId: null })
          await g.chats.send({ chatId, text: '', attachments: [], plan, proposal: { ...proposal, approvalId: approval.approvalId } })
          const status = suffix === 'A' ? 'completed' : 'running'
          const id = await wait(async () => {
            const result = await g.execution.listTasks({ chatId })
            if (result.ok) {
              const task = result.data.items[0]
              if (task?.status === 'failed') throw new Error(task.failureReason)
              return task?.status === status && task.taskId
            }
          }, 'Main task ' + suffix + ' reaching ' + status)
          ids.push(id)
        }
        return ids
      }, inputs)

      const ui = await evaluate(async ({ tasks, workspace }) => {
        const [first, second] = tasks
        const { find, wait } = window.executionAudit
        const click = async (label) => (await wait(() => find(label), label)).click()
        const taskRow = (id) => document.querySelector(`[data-task-id="${id}"] button`)
        const select = async (id) => {
          if (!taskRow(id)?.getClientRects().length) {
            document.querySelector('button[aria-label="Back to task list"]')?.click()
          }
          ;(await wait(() => taskRow(id), 'task ' + id)).click()
        }
        await click('Smoke chat B')
        await click('Execution Monitor')
        await wait(() => taskRow(first) && taskRow(second), 'both real task rows')
        await select(second)
        await wait(() => document.body.innerText.includes('workspace-B'), 'task B workspace')
        await select(first)
        await wait(() => document.body.innerText.includes('workspace-A'), 'task A workspace in chat B')
        const detailTab = async (pattern) => {
          const control = await wait(() => [...document.querySelectorAll('button')].findLast((el) =>
            pattern.test(el.textContent.trim()) && el.getClientRects().length), String(pattern))
          control.click()
        }
        await detailTab(/^Execution$/)
        await wait(() => document.querySelector('[data-event-source="host"]'), 'host events')
        const count = document.querySelectorAll('[data-event-id]').length
        await click('Load more events')
        await wait(() => document.querySelectorAll('[data-event-id]').length > count, 'second timeline page')
        const types = [...new Set([...document.querySelectorAll('[data-event-type]')].map((el) => el.dataset.eventType))]
        if (!types.includes('AgentActivity') || !types.includes('WorkspaceChangeEvent')) throw new Error('Missing event types: ' + types)
        await detailTab(/^Changes(?: \(\d+\))?$/)
        await click('Open Git Diff')
        const changes = await wait(() => document.querySelector('[aria-label="Task workspace Git diff"]')?.innerText.includes(workspace), 'task A git diff')
        const resolvedFile = await window.galaxy.execution.resolveWorkspaceFile(first, 'tracked.txt')
        if (!resolvedFile.ok || resolvedFile.data !== workspace + '/tracked.txt') throw new Error('Wrong task file')

        const runtimes = await window.galaxy.execution.listRuntimes()
        if (!runtimes.ok || !runtimes.data.some((runtime) => runtime.runtimeId === 'opencode-acp' && runtime.policy === 'restricted'))
          throw new Error('Missing Restricted ACP policy evidence')
        if (document.querySelector('[data-fixture-banner]')) throw new Error('Unexpected Fixture data')
        window.executionAudit.detailTab = detailTab
        window.executionAudit.select = select
        window.executionAudit.click = click
        return { changes, types, firstPageRendered: count, pagination: true, taskFileResolved: true, runtimePolicy: true }
      }, { tasks, workspace: inputs[0].cwd })
      await screenshot('task-workspace-diff')
      await evaluate(async () => {
        await window.executionAudit.detailTab(/^Execution$/)
        await window.executionAudit.wait(() => document.querySelector('[aria-label="Execution timeline"]'), 'visible timeline')
      })
      await screenshot('execution-timeline')
      await evaluate(async () => {
        const { wait, click, detailTab } = window.executionAudit
        await detailTab(/^Changes(?: \(\d+\))?$/)
        await wait(() => document.querySelector('[aria-label="Workspace-observed file changes"]'), 'visible Changes')
        await click('View')
        await wait(() => [...document.querySelectorAll('[title]')].some((el) => el.title.endsWith('/workspace-A/tracked.txt')),
          'file A opened from its workspace event')
        await click('Execution Monitor')
      })
      const cancelled = await evaluate(async (id) => {
        const { select, click, wait } = window.executionAudit
        await select(id)
        await click('Cancel Task')
        await click('Confirm Cancel')
        await wait(async () => {
          const result = await window.galaxy.execution.getTask(id)
          return result.ok && result.data.status === 'cancelled'
        }, 'Main cancellation')
        return !!await wait(() => /Cancelled/.test(document.body.innerText), 'cancelled UI')
      }, tasks[1])
      assert(cancelled)
      await screenshot('task-cancelled')
      failList = true
      const failure = await evaluate(async () => {
        const { wait } = window.executionAudit
        document.querySelector('button[aria-label="Back to task list"]')?.click()
        document.querySelector('button[aria-label="Refresh execution monitor"]').click()
        await wait(() => document.body.innerText.includes('Execution smoke transport failure'), 'visible IPC error')
        return !document.querySelector('[data-fixture-banner], [data-task-id]')
      })
      assert(failure)
      await screenshot('ipc-error')
      console.log('EXECUTION_UI_ACCEPTANCE', JSON.stringify({ tasks, ...ui, cancelled, failure, screenshots: root }))
      clearTimeout(timeout)
      app.quit()
    } catch (error) {
      console.error(error)
      const dom = await window.webContents.executeJavaScript('document.body.innerText').catch(() => '')
      console.error(dom.slice(-3500))
      await screenshot('audit-failure')
      clearTimeout(timeout)
      app.exit(1)
    }
  })
})
require(join(source, 'out/main/index.js'))
