import type { ExecutionEventDTO, ExecutionTask } from '@shared/execution'
import type { TaskEstimate } from '@shared/executionExperience'

export function estimateTask(task: ExecutionTask, events: readonly ExecutionEventDTO[],
  history: readonly ExecutionTask[], now: number): TaskEstimate {
  const base: TaskEstimate = { taskId: task.taskId, generation: task.executionGeneration,
    observedAt: new Date(now).toISOString(), expiresAt: new Date(now + 15000).toISOString(),
    kind: 'unknown', confidence: 'unknown', remaining: null, sampleCount: 0, reason: '可信历史数据不足。' }
  if (task.status !== 'running') {
    const reasons = {
      created: '任务尚未开始。', validating: '正在校验任务。', queued: '任务正在排队。', starting: '正在启动任务。',
      cancelling: '正在取消任务。', cancelled: '任务已取消。', completed: '任务已完成。', failed: '任务已失败。',
      interrupted: '任务已中断。', recovery_required: '任务需要恢复。'
    }
    return { ...base, reason: reasons[task.status] }
  }
  if (!task.projectId) return { ...base, reason: '项目身份未知。' }
  const start = task.startedAt ? Date.parse(task.startedAt) : NaN
  const host = events.filter((e) => e.taskId === task.taskId && e.runtimeId === task.runtimeId &&
    e.source === 'host' && e.evidence === 'host-recorded' &&
    (e.metadata.generation === undefined || e.metadata.generation === task.executionGeneration))
  const running = [...host].reverse().find((e) => e.operation === 'task.lifecycle' &&
    e.status === 'running' && e.metadata.generation === task.executionGeneration)
  if (!running || !Number.isFinite(start) || start > now) return { ...base, reason: '当前代次的运行时间无法验证。' }
  const last = [...host].reverse().find((e) => e.sequence >= running.sequence)
  const lastTime = last ? Date.parse(last.timestamp) : NaN
  if (!Number.isFinite(lastTime) || lastTime > now || now - lastTime > 120000) return { ...base, reason: '宿主事件已过期。' }
  const durations = history.filter((t) => t.taskId !== task.taskId && t.projectId === task.projectId &&
    t.runtimeId === task.runtimeId && t.status === 'completed' && t.startedAt && t.completedAt)
    .map((t) => Date.parse(t.completedAt!) - Date.parse(t.startedAt!))
    .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 24 * 3600000).sort((a, b) => a - b)
  base.sampleCount = durations.length
  if (durations.length < 3) return base
  const elapsed = now - start
  const median = durations[Math.floor(durations.length / 2)]
  const lower = Math.min(durations[Math.floor((durations.length - 1) * 0.25)], median * 0.75)
  const upper = Math.max(durations[Math.ceil((durations.length - 1) * 0.75)], median * 1.5)
  if (elapsed >= upper) return { ...base, reason: '已超过可比较历史区间。' }
  return { ...base, kind: 'historical', confidence: 'low', remaining: {
    minMs: Math.max(0, Math.round(lower - elapsed)), maxMs: Math.max(1000, Math.round(upper - elapsed))
  }, reason: '同项目、同 Runtime 的已完成任务耗时区间，低可信度。' }
}
