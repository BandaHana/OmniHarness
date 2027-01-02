import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ProposalManager } from '../../../src/main/omniharness/collaboration/proposalManager'
import { ProposalRepository } from '../../../src/main/omniharness/collaboration/proposalRepository'
import { parseProposalDocument, sameScope } from '../../../src/main/omniharness/collaboration/proposalModel'
import type { ApprovalScope, TaskPermission } from '@shared/proposals'

let root: string
let manager: ProposalManager
const scope: ApprovalScope = { permission: 'read-only', chatId: 'chat', projectId: 'project',
  runtimeId: 'galaxy-native', workspace: 'local', worktreeId: null }
const context = { chatId: 'chat', projectId: 'project', scope }
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'omni-permission-'))
  manager = new ProposalManager(new ProposalRepository(root), undefined, async () => '# Inspect files')
})
afterEach(async () => rm(root, { recursive: true, force: true }))

it('requires a new immutable version and approval to elevate permission', async () => {
  const first = await manager.capturePlan(context, { createdByRuntime: 'user', taskContext: { sourceUserItemId: null, userGoal: 'Inspect' } })
  expect(first.permission).toBe('read-only')
  const approval = await manager.decide(context, { proposal: first, decision: 'approve', expectedApprovalId: null, scope })
  await expect(manager.decide(context, { proposal: first, decision: 'approve', expectedApprovalId: approval.approvalId,
    scope: { ...scope, permission: 'controlled-edit' } })).rejects.toThrow('selection changed')
  const next = await manager.revisePermission(context, first, 'controlled-edit')
  expect(next).toMatchObject({ version: 2, permission: 'controlled-edit', contentHash: first.contentHash })
  await expect(manager.withApproved(context, { ...next, approvalId: approval.approvalId }, () => true)).rejects.toThrow()
  await expect(manager.withApproved(context, { ...first, approvalId: approval.approvalId }, () => true)).rejects.toThrow('stale')
  const elevated = await manager.decide(context, { proposal: next, decision: 'approve', expectedApprovalId: null,
    scope: { ...scope, permission: 'controlled-edit' } })
  expect(elevated.approvalScope.permission).toBe('controlled-edit')
  expect((await manager.withApproved(context, { ...next, approvalId: elevated.approvalId }, b => b.binding)).approvalScope.permission).toBe('controlled-edit')
  expect(sameScope(scope, { ...scope, permission: 'controlled-edit' })).toBe(false)
  expect(sameScope(scope, { ...scope, runtimeId: 'opencode-acp' })).toBe(false)
  expect(sameScope(scope, { ...scope, workspace: 'worktree', worktreeId: 'other' })).toBe(false)
})

it('rejects invalid and missing permissions and requires explicit review of legacy records', async () => {
  const first = await manager.capturePlan(context, { createdByRuntime: 'user', taskContext: { sourceUserItemId: null, userGoal: '' } })
  await expect(manager.revisePermission(context, first, 'full' as TaskPermission)).rejects.toThrow('Invalid task permission')
  await expect(manager.revisePermission(context, first, undefined as unknown as TaskPermission)).rejects.toThrow()
  await manager.decide(context, { proposal: first, decision: 'approve', expectedApprovalId: null, scope })
  const doc = (await manager.getDocument('chat'))!
  const partial = structuredClone(doc) as any
  delete partial.approvals[0].approvalScope.permission
  expect(() => parseProposalDocument(partial, 'chat')).toThrow('permission is missing')
  delete partial.versions[0].permission
  const legacy = parseProposalDocument(partial, 'chat')
  expect(legacy.versions[0]).toMatchObject({ permission: 'read-only', permissionUnconfirmed: true })
})
