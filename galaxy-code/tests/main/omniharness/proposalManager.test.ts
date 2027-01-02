import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { ApprovalScope, ProposalDecisionInput, ProposalVersion } from '@shared/proposals'
import { ProposalRepository } from '../../../src/main/omniharness/collaboration/proposalRepository'
import { ProposalManager, type ProposalContext } from '../../../src/main/omniharness/collaboration/proposalManager'
import { proposalContentHash } from '../../../src/main/omniharness/collaboration/proposalModel'
import { writeJsonAtomic } from '../../../src/main/util'

const fault = vi.hoisted(() => ({ rename: false }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return { ...fs, rename: async (...args: Parameters<typeof fs.rename>) => {
    if (fault.rename) throw new Error('simulated rename failure')
    return fs.rename(...args)
  } }
})

describe('Proposal lifecycle and storage', () => {
  let root: string
  let draft: string | null
  let repo: ProposalRepository
  let manager: ProposalManager
  const scope: ApprovalScope = { permission: 'read-only', chatId: 'chat', projectId: 'project', runtimeId: 'galaxy-native', workspace: 'local', worktreeId: null }
  const context: ProposalContext = { chatId: 'chat', projectId: 'project', scope }
  const origin = { createdByRuntime: 'galaxy-native' as const, taskContext: { sourceUserItemId: 'user', userGoal: 'Create fixture' } }
  let invalidations: number
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'omni-proposal-'))
    draft = '---\nname: Test\n---\n# v1\n'
    invalidations = 0
    repo = new ProposalRepository(root)
    manager = new ProposalManager(repo, () => { invalidations++ }, async () => draft)
  })
  afterEach(async () => { fault.rename = false; await rm(root, { recursive: true, force: true }) })

  function decision(v: ProposalVersion, type: ProposalDecisionInput['decision'] = 'approve', prior: string | null = null): ProposalDecisionInput {
    return { proposal: { proposalId: v.proposalId, version: v.version, contentHash: v.contentHash },
      decision: type, expectedApprovalId: prior, scope }
  }

  it('hashes deterministic UTF-8, normalizes newlines but keeps other characters and whitespace', () => {
    expect(proposalContentHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(proposalContentHash('汉字\r\ntext\r')).toBe(proposalContentHash('汉字\ntext\n'))
    expect(proposalContentHash('abc ')).not.toBe(proposalContentHash('abc'))
  })

  it('creates complete versions with parent links and immutable historical content after restart', async () => {
    const v1 = await manager.capturePlan(context, origin)
    draft = '# revised\nFull new plan\n'
    const v2 = await manager.capturePlan(context, origin)
    expect(v2.parentVersion).toBe(1)
    expect(v2.version).toBe(2)
    expect(v2.proposalId).toBe(v1.proposalId)
    const restarted = new ProposalManager(new ProposalRepository(root), undefined, async () => draft)
    expect(await restarted.getVersion('chat', 1)).toEqual(v1)
    expect((await restarted.review(context))?.document.versions).toEqual([v1, v2])
    expect(Object.isFrozen(v1.taskContext)).toBe(true)
    expect((await restarted.compare('chat', 1, 2)).some((part) => part.type === 'added' && part.text.includes('Full new plan'))).toBe(true)
  })

  it('imports a legacy plan on explicit review, and repeated reads do not create versions', async () => {
    const first = await manager.review(context)
    expect(first?.document.versions[0].createdByRuntime).toBe('legacy')
    expect((await manager.review(context))?.document.versions).toHaveLength(1)
    expect(first?.canBuild).toBe(false)
  })

  it('reads and compares persisted history without capturing a changed draft or changing approval', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const approved = await manager.decide(context, decision(v1))
    draft = '# Changed outcome\n'
    const v2 = await manager.capturePlan(context, origin)
    const file = repo.file(context.chatId)
    const saved = await readFile(file, 'utf8')

    draft = '# Unsaved third draft\n'
    const readDraft = vi.fn(async () => draft)
    const reader = new ProposalManager(repo, undefined, readDraft)
    const historical = await reader.getVersion(context.chatId, 1)
    expect(historical).toEqual(v1)
    expect(historical?.contentHash).toBe(proposalContentHash(v1.content))
    expect(Object.isFrozen(historical)).toBe(true)
    expect(await reader.compare(context.chatId, 1, 2)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'added', text: v2.content })
    ]))
    await expect(reader.compare(context.chatId, 1, 3)).rejects.toThrow('Proposal version not found')
    await expect(reader.compare('another-chat', 1, 2)).rejects.toThrow('Proposal version not found')
    expect(readDraft).not.toHaveBeenCalled()
    expect(await readFile(file, 'utf8')).toBe(saved)
    expect((await repo.get(context.chatId))?.approvals.map(({ status }) => status)).toEqual(['approved', 'superseded'])

    await expect(reader.withApproved(context, { ...v2, approvalId: approved.approvalId }, (value) => value)).rejects.toThrow('active approval')
  })

  it('projects a frozen preview and compares exact references without reading or writing the draft', async () => {
    draft = '## 任务目标\n修正目标\n\n## 预期结果\n完整结果\n\n## 主要步骤\n- 一步\n\n## 预计文件或模块\n- 未知：尚未分析\n\n## 技术假设\n- 假设一\n\n## 不确定性\n- 不确定一\n'
    const v1 = await manager.capturePlan(context, origin)
    const preview = await manager.getPreview(context, v1)
    expect(preview?.summary).toMatchObject({ goal: '修正目标', expectedOutcome: '完整结果', steps: ['一步'], assumptions: ['假设一'] })
    expect(preview?.version).toEqual(v1)
    const before = await readFile(repo.file('chat'), 'utf8')
    draft = 'unsaved changed draft'
    const from = { proposalId: v1.proposalId, version: 1, contentHash: v1.contentHash }
    await expect(manager.compareRefs({ chatId: 'chat', from, to: { ...from, contentHash: 'bad' } })).rejects.toThrow(/hash/i)
    await expect(manager.getPreview({ ...context, chatId: 'other' }, v1)).resolves.toBeNull()
    expect(await readFile(repo.file('chat'), 'utf8')).toBe(before)
  })

  it('requires an approval and returns precisely the frozen complete content', async () => {
    const v1 = await manager.capturePlan(context, origin)
    await expect(manager.withApproved(context, { ...v1, approvalId: 'missing' }, (build) => build)).rejects.toThrow('active approval')
    const approved = await manager.decide(context, decision(v1))
    const build = await manager.withApproved(context, { ...v1, approvalId: approved.approvalId }, (value) => value)
    expect(build.content).toBe(v1.content)
    expect(build.binding).toMatchObject({ proposalId: v1.proposalId, contentHash: v1.contentHash, approvalId: approved.approvalId })
    expect((await manager.review(context))?.canBuild).toBe(true)
    await expect(manager.withApproved(context, { ...v1, contentHash: 'bad', approvalId: approved.approvalId }, (value) => value)).rejects.toThrow()
  })

  it('rejects a rejected version, and requires a new version before approval', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const rejected = await manager.decide(context, decision(v1, 'reject'))
    await expect(manager.withApproved(context, { ...v1, approvalId: rejected.approvalId }, (value) => value)).rejects.toThrow()
    await expect(manager.decide(context, decision(v1, 'approve', rejected.approvalId))).rejects.toThrow('new version')
  })

  it('supersedes old approval and cannot transfer it to the new version', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const a1 = await manager.decide(context, decision(v1))
    draft = 'v2'
    const v2 = await manager.capturePlan(context, origin)
    const doc = await repo.get('chat')
    expect(doc?.approvals.map((entry) => entry.status)).toEqual(['approved', 'superseded'])
    expect(doc?.proposal.status).toBe('awaiting-approval')
    await expect(manager.withApproved(context, { ...v1, approvalId: a1.approvalId }, (value) => value)).rejects.toThrow('stale')
    await expect(manager.withApproved(context, { ...v2, approvalId: a1.approvalId }, (value) => value)).rejects.toThrow('active approval')
    expect(invalidations).toBe(1)
  })

  it('revokes by exact approval ID, invalidates active admission and rejects stale repetitions', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const a1 = await manager.decide(context, decision(v1))
    const revoked = await manager.decide(context, decision(v1, 'revoke', a1.approvalId))
    expect(revoked.status).toBe('revoked')
    expect(invalidations).toBe(1)
    await expect(manager.withApproved(context, { ...v1, approvalId: a1.approvalId }, (value) => value)).rejects.toThrow()
    await expect(manager.decide(context, decision(v1, 'revoke', a1.approvalId))).rejects.toThrow('changed')
    const a2 = await manager.decide(context, decision(v1, 'approve', revoked.approvalId))
    expect(a2.approvalId).not.toBe(a1.approvalId)
  })

  it('rejects draft changes both before approval and after approval; review creates new version', async () => {
    const v1 = await manager.capturePlan(context, origin)
    draft = 'changed before approval'
    await expect(manager.decide(context, decision(v1))).rejects.toThrow('changed')
    draft = v1.content
    const a1 = await manager.decide(context, decision(v1))
    draft = 'changed after approval'
    await expect(manager.withApproved(context, { ...v1, approvalId: a1.approvalId }, (value) => value)).rejects.toThrow('changed')
    expect((await manager.review(context))?.document.proposal.latestVersion).toBe(2)
  })

  it('revokes approval as soon as a revision begins, even when the new draft is unchanged', async () => {
    const v1 = await manager.capturePlan(context, origin)
    await manager.decide(context, decision(v1))
    await manager.beginRevision(context)
    expect((await repo.get('chat'))?.proposal.status).toBe('revoked')
    const v2 = await manager.capturePlan(context, origin)
    expect(v2.contentHash).toBe(v1.contentHash)
    expect(v2.version).toBe(2)
  })

  it('rejects an approval in a different project or runtime scope', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const a1 = await manager.decide(context, decision(v1))
    const other = { ...context, scope: { ...scope, runtimeId: 'opencode-acp' as const, workspace: 'worktree' as const } }
    await expect(manager.withApproved(other, { ...v1, approvalId: a1.approvalId }, (value) => value)).rejects.toThrow()
    await expect(manager.review({ ...context, projectId: 'other' })).rejects.toThrow('different')
  })

  it('serializes concurrent version creation without duplicate numbers', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => manager.capturePlan(context, origin)))
    expect(results.map((entry) => entry.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect((await repo.get('chat'))?.versions).toHaveLength(10)
  })

  it('serializes racing approval and revision, so neither grants the newer version automatically', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const [revision, approved] = await Promise.allSettled([manager.capturePlan(context, origin), manager.decide(context, decision(v1))])
    expect(revision.status).toBe('fulfilled')
    expect(approved.status).toBe('rejected')
    expect((await repo.get('chat'))?.proposal.status).toBe('awaiting-approval')
  })

  it('supersedes an approval that commits just before a racing revision', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const [approved, v2] = await Promise.all([manager.decide(context, decision(v1)), manager.capturePlan(context, origin)])
    expect(v2.version).toBe(2)
    expect((await repo.get('chat'))?.approvals.at(-1)?.status).toBe('superseded')
    await expect(manager.withApproved(context, { ...v2, approvalId: approved.approvalId }, (value) => value)).rejects.toThrow()
  })

  it('fails closed on changed historical content and never silently overwrites it', async () => {
    await manager.capturePlan(context, origin)
    const file = repo.file('chat')
    const data = JSON.parse(await readFile(file, 'utf8'))
    data.versions[0].content = 'tampered'
    const corrupt = JSON.stringify(data)
    await writeFile(file, corrupt)
    await expect(manager.getVersion('chat', 1)).rejects.toThrow('corrupt')
    await expect(manager.capturePlan(context, origin)).rejects.toThrow('corrupt')
    expect(await readFile(file, 'utf8')).toBe(corrupt)
  })

  it('preserves prior history when atomic persistence fails', async () => {
    await manager.capturePlan(context, origin)
    const original = await readFile(repo.file('chat'), 'utf8')
    const failing = new ProposalManager(new ProposalRepository(root, async () => { throw new Error('simulated write failure') }), undefined, async () => 'v2')
    await expect(failing.capturePlan(context, origin)).rejects.toThrow('write failure')
    expect(await readFile(repo.file('chat'), 'utf8')).toEqual(original)
  })

  it('preserves the aggregate and removes its temporary file when the real atomic rename fails', async () => {
    await manager.capturePlan(context, origin)
    const original = await readFile(repo.file('chat'), 'utf8')
    fault.rename = true
    await expect(manager.capturePlan(context, origin)).rejects.toThrow('rename failure')
    fault.rename = false
    expect(await readFile(repo.file('chat'), 'utf8')).toBe(original)
    expect(await readdir(root)).toHaveLength(1)
    expect((await repo.get('chat'))?.versions).toHaveLength(1)
  })

  it('uses unique temporary files even for simultaneous atomic writes to the same path', async () => {
    const file = join(root, 'atomic.json')
    const values = Array.from({ length: 20 }, (_, index) => ({ index, text: 'x'.repeat(index + 1) }))
    await Promise.all(values.map((value) => writeJsonAtomic(file, value)))
    expect(values).toContainEqual(JSON.parse(await readFile(file, 'utf8')))
  })

  it('does not recreate missing history when the chat already references a proposal', async () => {
    const v = await manager.capturePlan(context, origin)
    await rm(repo.file('chat'))
    await expect(manager.review({ ...context, knownProposalId: v.proposalId })).rejects.toThrow('history is missing')
    await expect(readFile(repo.file('chat'))).rejects.toThrow()
  })

  it('keeps history available for review and revocation if the mutable draft cannot be read', async () => {
    const v1 = await manager.capturePlan(context, origin)
    const a1 = await manager.decide(context, decision(v1))
    const unreadable = new ProposalManager(repo, undefined, async () => { throw new Error('Invalid draft') })
    const review = await unreadable.review(context)
    expect(review?.document.versions[0]).toEqual(v1)
    expect(review?.draftError).toBe('Invalid draft')
    expect(review?.canBuild).toBe(false)
    expect((await unreadable.decide(context, decision(v1, 'revoke', a1.approvalId))).status).toBe('revoked')
  })
})
