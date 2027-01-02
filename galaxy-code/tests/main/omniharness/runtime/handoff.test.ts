import { describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { HandoffBrief } from '@shared/runtimeHandoff'
import { RuntimeHandoffService } from '../../../../src/main/omniharness/collaboration/runtimeHandoff'

function fixture() {
  const taskId = randomUUID()
  const request = { taskId, targetChatId: 'target', memory: [], permission: 'read-only' as const, targetTask: 'Inspect', expectedResult: 'Report' }
  const brief: HandoffBrief = {
    permission: 'read-only', targetTask: 'Inspect', expectedResult: 'Report',
    source: { taskId, chatId: 'source', projectId: 'project', runtimeId: 'galaxy-native', status: 'completed',
      proposal: { proposalId: 'old', version: 1, contentHash: 'a'.repeat(64) }, workspace: '/project' },
    target: { chatId: 'target', runtimeId: 'opencode-acp', label: 'target', workspace: 'worktree', configuration: 'config', needsWorkspacePreparation: false },
    proposalContent: 'frozen', context: '', observations: [], coverage: 'unknown', memory: [], limitations: []
  }
  const read = vi.fn(async () => structuredClone(brief))
  const deliver = vi.fn(async () => ({ proposalId: 'new', version: 1, contentHash: 'b'.repeat(64) }))
  return { request, brief, read, deliver, service: new RuntimeHandoffService(read, deliver) }
}
describe('Main handoff preview', () => {
  it('cancellation and foreign tokens never deliver', async () => {
    const { service, request, deliver } = fixture()
    const { token } = await service.preview('source', request)
    await expect(service.confirm('other', token)).rejects.toThrow()
    service.cancel('source', token)
    await expect(service.confirm('source', token)).rejects.toThrow()
    expect(deliver).not.toHaveBeenCalled()
  })
  it('rejects changed source, target, memory or evidence on re-read', async () => {
    const { service, request, brief, deliver } = fixture()
    const { token } = await service.preview('source', request)
    brief.target.configuration = 'changed'
    await expect(service.confirm('source', token)).rejects.toThrow('变化')
    await expect(service.confirm('source', token)).rejects.toThrow('失效')
    expect(deliver).not.toHaveBeenCalled()
  })
  it('consumes a token before asynchronous delivery and rejects concurrent replay', async () => {
    const { service, request, deliver } = fixture()
    const { token } = await service.preview('source', request)
    const results = await Promise.allSettled([service.confirm('source', token), service.confirm('source', token)])
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected'])
    expect(deliver).toHaveBeenCalledTimes(1)
  })
  it('rejects unavailable source evidence and invalid references before delivery', async () => {
    const { service, request, read, deliver } = fixture()
    read.mockRejectedValueOnce(new Error('source still running'))
    await expect(service.preview('source', request)).rejects.toThrow('running')
    await expect(service.preview('source', { ...request, taskId: '../escape' })).rejects.toThrow()
    expect(deliver).not.toHaveBeenCalled()
  })
})
