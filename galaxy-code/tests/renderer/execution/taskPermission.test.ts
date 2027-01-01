import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { TaskPermissionInfo, TaskPermissionRevision } from '../../../src/renderer/src/components/TaskPermissionControl'
import { mapTimelineEvent, mapTaskSummary } from '../../../src/renderer/src/execution/viewModels'
import { FIXTURE_EVENTS, FIXTURE_TASKS } from '../../../src/renderer/src/execution/fixtures'
import { FIXTURE_PREVIEW_V1 } from '../../../src/renderer/src/lib/proposalFixtures'
import { canBuildDisplayedVersion } from '../../../src/renderer/src/lib/revisionController'
import type { ExecutionEventDTO } from '@shared/execution'
import type { ProposalReview } from '@shared/proposals'

describe('task permission presentation', () => {
  it('describes restrictions and explicitly requires review for legacy permissions', () => {
    const read = renderToStaticMarkup(createElement(TaskPermissionInfo, { permission: 'read-only' }))
    expect(read).toContain('只读')
    expect(read).toContain('Shell')
    expect(read).toContain('禁止')
    const legacy = renderToStaticMarkup(createElement(TaskPermissionInfo, { permission: 'read-only', unconfirmed: true }))
    expect(legacy).toContain('未确认')
    expect(legacy).not.toContain('允许 ·')
    const revision = renderToStaticMarkup(createElement(TaskPermissionRevision, {
      permission: 'read-only', unconfirmed: true, disabled: false, onRevise: vi.fn()
    }))
    expect(revision).toContain('生成新版本并重新审阅')
    expect(revision).not.toMatch(/disabled=""/)
  })

  it('prevents building an unconfirmed version even with a stale approval', () => {
    const preview = { ...FIXTURE_PREVIEW_V1, version: { ...FIXTURE_PREVIEW_V1.version, permissionUnconfirmed: true as const } }
    const freshReview = {
      canBuild: true, latestApproval: preview.version,
      document: { proposal: { latestVersion: preview.version.version }, versions: [preview.version] }
    } as unknown as ProposalReview
    expect(canBuildDisplayedVersion({ source: 'ipc', isLatest: true, preview, freshReview, freshReviewBusy: false, actionBusy: false })).toBe(false)
  })

  it('propagates bound permission into the monitor', () => {
    expect(mapTaskSummary({ ...FIXTURE_TASKS[0], permission: 'controlled-edit' }).permission).toBe('controlled-edit')
    expect(mapTaskSummary({ ...FIXTURE_TASKS[0], permission: null }).permission).toBeNull()
  })

  it('only attributes enforcement to independently recorded authority', () => {
    const events = FIXTURE_EVENTS['task-fx-001']
    const host = events.find((event) => event.eventType === 'HostExecutionEvent')!
    const agent = events.find((event) => event.eventType === 'AgentActivity')!
    const workspace = events.find((event) => event.eventType === 'WorkspaceChangeEvent')!
    const denial = (event: ExecutionEventDTO) => mapTimelineEvent({
      ...event, operation: 'permission.deny', status: 'denied',
      metadata: { authority: 'host', reason: 'task-permission', permission: 'read-only', generation: 2 }
    })
    expect(denial(host).denialAuthority).toBe('host')
    expect(denial(agent).denialAuthority).toBe('reported')
    expect(denial(agent).operationLabel).toBe('Reported denial')
    expect(denial(workspace).denialAuthority).toBe('observed')
    expect(mapTimelineEvent({ ...host, status: 'denied', metadata: { authority: 'os' } }).denialAuthority).toBe('os')
    expect(mapTimelineEvent({ ...host, status: 'denied', metadata: {} }).denialAuthority).toBe('reported')
  })
})
