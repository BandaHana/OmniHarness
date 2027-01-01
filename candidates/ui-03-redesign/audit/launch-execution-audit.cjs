const { app } = require('electron')
const { createHash, randomUUID } = require('node:crypto')
const { mkdirSync, realpathSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const fixture = realpathSync(process.env.OMNI_GUI_FIXTURE)
const source = realpathSync(process.env.OMNI_GALAXY_SOURCE)
const profile = join(fixture, 'execution-profile')
const root = join(profile, 'omniharness')
const tasksDir = join(root, 'tasks')
const capabilitiesDir = join(root, 'capabilities')
for (const path of [tasksDir, capabilitiesDir]) mkdirSync(path, { recursive: true })
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ appContext: false, acpAgents: [] }))

function digest(value) {
  const canonical = JSON.stringify(value, (_key, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    }
    return item
  })
  return createHash('sha256').update(canonical).digest('hex')
}

const now = new Date().toISOString()
const taskId = randomUUID()
const capabilitySnapshotId = randomUUID()
const runtimeId = 'galaxy-native'
const capabilityConfig = { runtimeId, implementationVersion: 'audit-fixture', policyVersion: 'audit-fixture',
  hostConfiguration: {}, protocolReport: null }
const snapshot = { ...capabilityConfig, capabilitySnapshotId, runtimeType: 'native', profile: 'managed',
  policyStatus: 'baseline', configurationFingerprint: digest(capabilityConfig), observedAt: now, evidence: [],
  fileReadCapability: [], fileWriteCapability: [], hostApprovalCapability: [], externalToolControl: [],
  eventReportingCapability: [], sessionResumeCapability: [], workspaceIsolationCapability: [] }
writeFileSync(join(capabilitiesDir, capabilitySnapshotId + '.json'),
  JSON.stringify({ schemaVersion: 1, snapshot, checksum: digest(snapshot) }))
const chatId = 'missing-audit-fixture-chat'
const projectId = 'audit-fixture-project'
const task = {
  taskId, chatId, projectId, runtimeId, runtimeType: 'native', capabilitySnapshotId,
  capabilityFingerprint: snapshot.configurationFingerprint, executionCapabilitySnapshotId: null, executionCapabilityFingerprint: null,
  proposal: { proposalId: randomUUID(), version: 1, contentHash: 'a'.repeat(64), approvalId: randomUUID(),
    approvalScope: { chatId, projectId, runtimeId, workspace: 'local', worktreeId: null } },
  runtimeSessionId: null, workspace: null, status: 'queued', executionGeneration: 1, revision: 2,
  createdAt: now, updatedAt: now, startedAt: null, completedAt: null, cancellationReason: null, failureReason: null,
  history: ['created', 'queued'].map((status) => ({ status, at: now, generation: 1, reason: null }))
}
const events = task.history.map(({ status }, index) => ({
  eventId: randomUUID(), taskId, runtimeId, sequence: index + 1, timestamp: now, operation: 'task.lifecycle',
  eventType: 'HostExecutionEvent', source: 'host', evidence: 'host-recorded', status, result: null, filePath: null, metadata: { generation: 1 }
}))
writeFileSync(join(tasksDir, taskId + '.json'), JSON.stringify({ schemaVersion: 1, task, events, checksum: digest({ task, events }) }))

app.setPath('userData', profile)
app.setAppPath(source)
const timer = setTimeout(() => { console.error('Execution IPC probe timed out'); app.exit(1) }, 30_000)
app.once('browser-window-created', (_, window) => {
  window.webContents.once('did-finish-load', async () => {
    try {
      const result = await window.webContents.executeJavaScript(`(async () => {
        const api = window.galaxy.execution;
        const id = ${JSON.stringify(taskId)};
        const list = await api.listTasks({projectId:${JSON.stringify(projectId)}});
        const detail = await api.getTask(id);
        const first = await api.listEvents(id, {limit:2});
        const tail = await api.listEvents(id, {cursor:first.data.nextCursor});
        const cancelled = await api.cancelTask(id);
        const invalid = await api.getTask('invalid');
        return { listed:list.ok && list.data.items.length === 1, recovered:detail.ok &&
          detail.data.status === 'recovery_required' && detail.data.startedAt === null && detail.data.executionGeneration === 2,
          historical:first.ok && first.data.items.every(e => e.source === 'host'),
          paginated:tail.ok && tail.data.items.length === 1 && tail.data.items[0].status === 'recovery_required',
          terminal:cancelled.ok && cancelled.data.status === 'recovery_required',
          error:!invalid.ok && invalid.error.code === 'INVALID_ARGUMENT' };
      })()`)
      console.log('EXECUTION_IPC_PROBE', JSON.stringify(result))
      if (Object.values(result).some((value) => value !== true)) throw new Error('Execution IPC probe failed.')
      clearTimeout(timer)
      app.quit()
    } catch (error) { console.error(error); clearTimeout(timer); app.exit(1) }
  })
})
require(join(source, 'out/main/index.js'))
