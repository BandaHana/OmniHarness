import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { manager } from '../../../src/main/agent/manager'
import { store } from '../../../src/main/store'
import { planDraftPath } from '../../../src/main/omniharness/collaboration/planDraft'
import { createHash } from 'node:crypto'
import type { ProposalReview } from '@shared/proposals'
import type { Chat } from '@shared/types'

const fixture = vi.hoisted(() => ({ root: '' }))

vi.mock('node:os', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => (fixture.root ? join(fixture.root, 'home') : '/nonexistent/omni-c6-ws')
}))

vi.mock('electron', () => ({
  app: { getPath: () => join(fixture.root, 'data'), getAppPath: () => process.cwd() },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}, BrowserWindow: {}, dialog: {}, nativeImage: {}, session: {}, WebContentsView: {},
  net: {}, desktopCapturer: {}, globalShortcut: {}, screen: {},
  systemPreferences: { isTrustedAccessibilityClient: () => false, getMediaAccessStatus: () => 'denied' }
}))

let repo = ''
let wtA = ''
let wtB = ''
let otherRepo = ''

const digestPath = (p: string) => createHash('sha256').update(p).digest('hex').slice(0, 12)

async function seedPlanAndApprove(chatId: string) {
  const path = planDraftPath(chatId)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, '## 任务目标\n验证工作区绑定\n', 'utf8')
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

beforeAll(async () => {
  fixture.root = await realpath(await mkdtemp(join(tmpdir(), 'omni-c6-ws-')))
  repo = join(fixture.root, 'repo')
  wtA = join(fixture.root, 'wt-a')
  wtB = join(fixture.root, 'wt-b')
  otherRepo = join(fixture.root, 'other-repo')
  await mkdir(repo, { recursive: true })
  await mkdir(otherRepo, { recursive: true })
  await mkdir(join(fixture.root, 'home'), { recursive: true })
  await writeFile(join(repo, 'README.md'), 'workspace binding test\n', 'utf8')
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo })
  execFileSync('git', ['add', 'README.md'], { cwd: repo })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repo })
  execFileSync('git', ['worktree', 'add', '-b', 'branch-a', wtA], { cwd: repo })
  execFileSync('git', ['worktree', 'add', '-b', 'branch-b', wtB], { cwd: repo })

  store.init()
  store.projects.push(
    { id: 'c6-ws-main', name: 'C6 WS Main', path: repo, createdAt: Date.now(), isGit: true },
    { id: 'c6-ws-other', name: 'C6 WS Other', path: otherRepo, createdAt: Date.now(), isGit: false }
  )
  store.saveProjects()
})

afterAll(async () => {
  if (fixture.root) await rm(fixture.root, { recursive: true, force: true })
})

describe('C6-03 Workspace and worktree authorization binding', () => {
  it('rejects mutating workspace, worktree, or projectId on an existing approved chat', async () => {
    const codex = manager.models().find((m) => m.subscription === 'Codex')!
    const chat = manager.create({
      projectId: 'c6-ws-main',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    const { approval } = await seedPlanAndApprove(chat.id)
    expect(approval.approvalScope.workspace).toBe('local')

    await expect(manager.update(chat.id, { workspace: 'worktree' })).rejects.toThrow('Workspace cannot be changed')
    await expect(manager.update(chat.id, { worktree: { path: wtA, branch: 'branch-a', baseBranch: 'main' } })).rejects.toThrow('Worktree cannot be changed')
    await expect(manager.update(chat.id, { projectId: 'c6-ws-other' })).rejects.toThrow('cannot be moved')

    const after = (await manager.reviewProposal(chat.id, planDraftPath(chat.id)))!
    expect(after.scope?.workspace).toBe('local')
    expect(after.scope?.worktreeId).toBeNull()
    expect(after.scope?.projectId).toBe('c6-ws-main')
    expect(after.canBuild).toBe(true)
  })

  it('produces distinct configurationFingerprints and rejects cross-worktree approval reuse', async () => {
    const codex = manager.models().find((m) => m.subscription === 'Codex')!
    const makeWorktreeChat = (path: string, branch: string): Chat => {
      const chat = manager.create({
        projectId: 'c6-ws-main',
        modelKey: codex.key,
        effort: null,
        ultra: false,
        fast: false,
        ultrafast: false,
        permissionMode: 'ask',
        workspace: 'worktree'
      })
      chat.worktree = { path, branch, baseBranch: 'main' }
      store.saveChat(chat)
      return chat
    }
    const chatLocal = manager.create({
      projectId: 'c6-ws-main',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    const chatA = makeWorktreeChat(wtA, 'branch-a')
    const chatB = makeWorktreeChat(wtB, 'branch-b')

    const resLocal = await seedPlanAndApprove(chatLocal.id)
    const resA = await seedPlanAndApprove(chatA.id)
    const resB = await seedPlanAndApprove(chatB.id)

    // Compare distinct workspace identities (redacted path digests only)
    expect(digestPath(repo)).not.toBe(digestPath(wtA))
    expect(digestPath(wtA)).not.toBe(digestPath(wtB))
    expect(resA.approval.approvalScope.worktreeId).toBe('branch-a')
    expect(resB.approval.approvalScope.worktreeId).toBe('branch-b')
    expect(resLocal.approval.approvalScope.worktreeId).toBeNull()
    expect(resA.approval.approvalScope.configurationFingerprint).not.toBe(resB.approval.approvalScope.configurationFingerprint)
    expect(resA.approval.approvalScope.configurationFingerprint).not.toBe(resLocal.approval.approvalScope.configurationFingerprint)

    // Cross-worktree approval reuse must fail closed at Build admission
    await expect(manager.send({
      chatId: chatB.id,
      text: 'build',
      attachments: [],
      plan: planDraftPath(chatB.id),
      proposal: {
        proposalId: resA.v.proposalId,
        version: resA.v.version,
        contentHash: resA.v.contentHash,
        approvalId: resA.approval.approvalId
      }
    })).rejects.toThrow()

    // Even if worktree path is tampered in-place on chatA to point to wtB, fingerprint fails closed
    chatA.worktree = { path: wtB, branch: 'branch-a', baseBranch: 'main' }
    const tamperedReview = (await manager.reviewProposal(chatA.id, planDraftPath(chatA.id)))!
    expect(tamperedReview.canBuild).toBe(false)
    await expect(manager.send({
      chatId: chatA.id,
      text: 'build',
      attachments: [],
      plan: planDraftPath(chatA.id),
      proposal: {
        proposalId: resA.v.proposalId,
        version: resA.v.version,
        contentHash: resA.v.contentHash,
        approvalId: resA.approval.approvalId
      }
    })).rejects.toThrow('approval')
  })

  it('keeps chat permissionMode separate from Codex task permission while invalidating OpenCode/Native scopes', async () => {
    const codex = manager.models().find((m) => m.subscription === 'Codex')!
    const native = manager.models().find((m) => m.subscription === 'Default')!

    const codexChat = manager.create({
      projectId: 'c6-ws-main',
      modelKey: codex.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    await seedPlanAndApprove(codexChat.id)
    await manager.update(codexChat.id, { permissionMode: 'auto' })
    const codexAfter = (await manager.reviewProposal(codexChat.id, planDraftPath(codexChat.id)))!
    // Codex hostEditFingerprint decouples chat.permissionMode from immutable ApprovalScope.permission;
    // controlled edits still enforce requireUser: true at the host tool gate.
    expect(codexAfter.canBuild).toBe(true)
    expect(codexAfter.latestApproval?.approvalScope.permission).toBe('read-only')

    const nativeChat = manager.create({
      projectId: 'c6-ws-main',
      modelKey: native.key,
      effort: null,
      ultra: false,
      fast: false,
      ultrafast: false,
      permissionMode: 'ask',
      workspace: 'local'
    })
    await seedPlanAndApprove(nativeChat.id)
    await manager.update(nativeChat.id, { permissionMode: 'auto' })
    const nativeAfter = (await manager.reviewProposal(nativeChat.id, planDraftPath(nativeChat.id)))!
    expect(nativeAfter.canBuild).toBe(false)
    expect(nativeAfter.latestApproval?.status).toBe('approved')
  })
})
