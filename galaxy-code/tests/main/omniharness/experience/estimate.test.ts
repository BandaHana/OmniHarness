import { describe, expect, it } from 'vitest'
import type { ExecutionTask, ExecutionEventDTO } from '@shared/execution'
import { estimateTask } from '../../../../src/main/omniharness/experience/estimate'

const now = Date.parse('2026-12-26T00:00:10.000Z')
const task = { taskId: 'current', projectId: 'p', runtimeId: 'galaxy-native', status: 'running',
  executionGeneration: 2, startedAt: '2026-12-26T00:00:00.000Z', completedAt: null } as ExecutionTask
const event = { taskId: 'current', runtimeId: 'galaxy-native', eventType: 'HostExecutionEvent', source: 'host',
  evidence: 'host-recorded', operation: 'task.lifecycle', status: 'running', sequence: 1,
  timestamp: task.startedAt, metadata: { generation: 2 } } as ExecutionEventDTO
const sample = (id: string, ms: number) => ({ ...task, taskId: id, status: 'completed',
  startedAt: '2026-12-25T00:00:00.000Z', completedAt: new Date(Date.parse('2026-12-25T00:00:00.000Z') + ms).toISOString() }) as ExecutionTask
const history = [sample('a', 60000), sample('b', 90000), sample('c', 120000)]

describe('Main historical estimate', () => {
  it('returns a low-confidence range from comparable history', () => {
    const result = estimateTask(task, [event], history, now)
    expect(result).toMatchObject({ taskId: 'current', generation: 2, kind: 'historical', confidence: 'low', sampleCount: 3 })
    expect(result.remaining!.minMs).toBeLessThan(result.remaining!.maxMs)
    expect(Date.parse(result.expiresAt)).toBeGreaterThan(now)
  })
  it('rejects insufficient, foreign project/runtime and current-task samples', () => {
    const foreign = [{ ...history[0], projectId: 'other' }, { ...history[1], runtimeId: 'opencode-acp' }, task]
    expect(estimateTask(task, [event], foreign, now)).toMatchObject({ kind: 'unknown', remaining: null, sampleCount: 0 })
    expect(estimateTask(task, [event], history.slice(0, 2), now).kind).toBe('unknown')
  })
  it('requires current-generation host evidence and rejects stale or agent events', () => {
    expect(estimateTask(task, [{ ...event, metadata: { generation: 1 } }], history, now).kind).toBe('unknown')
    const reported: ExecutionEventDTO = { ...event, eventType: 'AgentActivity', source: 'native-agent', evidence: 'reported' }
    expect(estimateTask(task, [reported], history, now).kind).toBe('unknown')
    expect(estimateTask(task, [event], history, now + 130000).reason).toContain('过期')
    expect(estimateTask(task, [{ ...event, taskId: 'other' }], history, now).kind).toBe('unknown')
  })
  it('does not estimate cancellation, terminal tasks or elapsed history', () => {
    expect(estimateTask({ ...task, status: 'completed' }, [], [], now).reason).toBe('任务已完成。')
    expect(estimateTask({ ...task, status: 'cancelled' }, [], [], now).reason).toBe('任务已取消。')
    for (const status of ['cancelling', 'cancelled', 'completed', 'recovery_required'] as const) {
      expect(estimateTask({ ...task, status }, [event], history, now).remaining).toBeNull()
    }
    expect(estimateTask(task, [event], history, now + 130000).remaining).toBeNull()
    expect(estimateTask({ ...task, projectId: null }, [event], history, now).kind).toBe('unknown')
  })
})
