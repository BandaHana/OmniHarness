import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { store } from '../../../src/main/store'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import { resetPersistentFingerprintCache } from '../../../src/main/omniharness/runtime/persistentFingerprint'
import { ExecutionGovernance } from '../../../src/main/omniharness/governance/executionGovernance'
import { ExecutionTaskRepository } from '../../../src/main/omniharness/governance/taskRepository'
import { runtimeCapabilityRegistry } from '../../../src/main/omniharness/runtime/capabilityRegistry'
import { ALL_TOOLS, mcpTools } from '../../../src/main/tools'

const fixture = vi.hoisted(() => ({ root: '' }))

vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => (fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-c6-fp')
}))

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

let repo = ''
let wt = ''

async function seedAndApprove(chatId: string) {
  const path = planDraftPath(chatId)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, '## 任务目标\n验证配置指纹稳定性\n', 'utf8')
  const review = (await manager.reviewProposal(chatId, path))!
  const v = review.document.versions.at(-1)!
  const approval = await manager.decideProposal(chatId, {
    proposal: { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash },
    decision: 'approve',
    expectedApprovalId: review.latestApproval?.approvalId ?? null,
    scope: review.scope!
  })
  return { review, v, approval }
}

function simulateRestart() {
  resetPersistentFingerprintCache()
}

beforeAll(async () => {
  fixture.root = await realpath(await mkdtemp(join(tmpdir(), 'omni-c6-fp-')))
  repo = join(fixture.root, 'repo')
  wt = join(fixture.root, 'wt')
  await mkdir(repo, { recursive: true })
  await mkdir(join(fixture.root, 'home'), { recursive: true })
  await writeFile(join(repo, 'a.txt'), 'fp test\n', 'utf8')
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo })
  execFileSync('git', ['add', 'a.txt'], { cwd: repo })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repo })
  execFileSync('git', ['worktree', 'add', '-b', 'wt-fp', wt], { cwd: repo })

  store.init()
  store.projects.push({ id: 'c6-fp-project', name: 'C6 FP Project', path: repo, createdAt: Date.now(), isGit: true })
  store.saveProjects()
})

afterAll(async () => {
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

describe('C6-04 Cross-restart configuration fingerprint stability', () => {
  it('keeps an unused approval fingerprint identical and buildable across simulated restarts and stores key with 0600 permissions', async () => {
    const codex = manager.models().find((m) => m.subscription === 'Codex')!
    const chat = manager.create({
      projectId: 'c6-fp-project',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    const { approval } = await seedAndApprove(chat.id)
    const fpBefore = approval.approvalScope.configurationFingerprint
    expect(fpBefore).toMatch(/^[a-f0-9]{64}$/)

    const keyStat = await stat(join(store.dataDir, 'omniharness', 'fingerprint.key'))
    expect(keyStat.mode & 0o777).toBe(0o600)

    simulateRestart()
    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.scope?.configurationFingerprint).toBe(fpBefore)
    expect(after.latestApproval?.status).toBe('approved')
    expect(after.canBuild).toBe(true)
  })

  it('invalidates fingerprint on model change, runtime account config change, or actual workspace change', async () => {
    const natives = manager.models().filter((m) => m.subscription === 'Default')
    const codex = manager.models().find((m) => m.subscription === 'Codex')!
    expect(natives.length).toBeGreaterThanOrEqual(2)

    // Native model change
    const nativeChat = manager.create({
      projectId: 'c6-fp-project',
      modelKey: natives[0].key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    const nativeApproved = await seedAndApprove(nativeChat.id)
    await manager.update(nativeChat.id, { modelKey: natives[1].key })
    const afterModel = (await manager.reviewProposal(nativeChat.id, planDraftPath(nativeChat.id)))!
    expect(afterModel.scope?.configurationFingerprint).not.toBe(nativeApproved.approval.approvalScope.configurationFingerprint)
    expect(afterModel.canBuild).toBe(false)

    // Codex account config change
    const codexChat = manager.create({
      projectId: 'c6-fp-project',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    const codexApproved = await seedAndApprove(codexChat.id)
    const prevBinary = store.settings.accounts.codex.binaryPath
    store.settings.accounts.codex = { ...store.settings.accounts.codex, binaryPath: '/custom/codex-bin' }
    try {
      simulateRestart()
      const afterAccount = (await manager.reviewProposal(codexChat.id, planDraftPath(codexChat.id)))!
      expect(afterAccount.scope?.configurationFingerprint).not.toBe(codexApproved.approval.approvalScope.configurationFingerprint)
      expect(afterAccount.canBuild).toBe(false)
    } finally {
      store.settings.accounts.codex = { ...store.settings.accounts.codex, binaryPath: prevBinary }
    }

    // Actual workspace path change
    const wtChat = manager.create({
      projectId: 'c6-fp-project',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'worktree'
    })
    wtChat.worktree = { path: wt, branch: 'wt-fp', baseBranch: 'main' }
    const wtApproved = await seedAndApprove(wtChat.id)
    wtChat.worktree = { path: repo, branch: 'wt-fp', baseBranch: 'main' }
    const afterWs = (await manager.reviewProposal(wtChat.id, planDraftPath(wtChat.id)))!
    expect(afterWs.scope?.configurationFingerprint).not.toBe(wtApproved.approval.approvalScope.configurationFingerprint)
    expect(afterWs.canBuild).toBe(false)
  })

  it('keeps explicitly revoked, runtime-switch revoked, and consumed approvals non-buildable after restart', async () => {
    const native = manager.models().find((m) => m.subscription === 'Default')!
    const codex = manager.models().find((m) => m.subscription === 'Codex')!

    // Explicit revoke + restart
    const c1 = manager.create({ projectId: 'c6-fp-project', modelKey: codex.key, effort: null, ultra: false, fast: false, ultrafast: false, permissionMode: 'ask', workspace: 'local' })
    const r1 = await seedAndApprove(c1.id)
    await manager.decideProposal(c1.id, {
      proposal: { proposalId: r1.v.proposalId, version: r1.v.version, contentHash: r1.v.contentHash },
      decision: 'revoke',
      expectedApprovalId: r1.approval.approvalId,
      scope: r1.approval.approvalScope
    })

    // Runtime-switch revoke + restart
    const c2 = manager.create({ projectId: 'c6-fp-project', modelKey: native.key, effort: null, ultra: false, fast: false, ultrafast: false, permissionMode: 'ask', workspace: 'local' })
    await seedAndApprove(c2.id)
    await manager.update(c2.id, { modelKey: codex.key })
    await manager.update(c2.id, { modelKey: native.key })

    // Consumed approval + restart
    const c3 = manager.create({ projectId: 'c6-fp-project', modelKey: native.key, effort: null, ultra: false, fast: false, ultrafast: false, permissionMode: 'ask', workspace: 'local' })
    const r3 = await seedAndApprove(c3.id)
    const gov = new ExecutionGovernance(new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks')), runtimeCapabilityRegistry)
    const snap = runtimeCapabilityRegistry.observe('galaxy-native', {
      session: { id: c3.id, chat: c3, agentId: 'main', projectPath: repo, doc: { engine: {} } } as never,
      turn: { permissionMode: 'ask' }, cwd: repo, tools: [...ALL_TOOLS, ...mcpTools()]
    })
    await gov.createTask({
      proposalId: r3.v.proposalId, version: r3.v.version, contentHash: r3.v.contentHash,
      approvalId: r3.approval.approvalId, approvalScope: r3.approval.approvalScope
    }, snap)

    simulateRestart()
    const a1 = (await manager.reviewProposal(c1.id, planDraftPath(c1.id)))!
    const a2 = (await manager.reviewProposal(c2.id, planDraftPath(c2.id)))!
    const a3 = (await manager.reviewProposal(c3.id, planDraftPath(c3.id)))!
    expect(a1.latestApproval?.status).toBe('revoked')
    expect(a1.canBuild).toBe(false)
    expect(a2.latestApproval?.status).toBe('revoked')
    expect(a2.latestApproval?.reason).toBe('runtime_changed')
    expect(a2.canBuild).toBe(false)
    expect(a3.latestApproval?.status).toBe('approved')
    expect(a3.canBuild).toBe(false)
  })
})
