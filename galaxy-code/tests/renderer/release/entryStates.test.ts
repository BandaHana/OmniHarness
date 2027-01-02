import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { RuntimeHandoffPanel } from '../../../src/renderer/src/components/execution/RuntimeHandoffPanel'
import { ScopeVerificationPanel } from '../../../src/renderer/src/components/execution/ScopeVerificationPanel'
import { BuildButton } from '../../../src/renderer/src/components/PlanReview'

describe('release entry states', () => {
  it('does not enable memory sharing before the project view loads', () => {
    const html = renderToStaticMarkup(createElement(ProjectMemoryDialog, { chatId: 'chat', close: () => {} }))
    expect(html).toContain('Loading project memory')
    for (const label of ['Allow runtime', 'Share selected next turn', 'Revoke chat sharing']) {
      const button = html.match(new RegExp('<button[^>]*>' + label + '</button>'))
      expect(button?.[0]).toContain('disabled')
    }
    expect(html).not.toContain('Confirm change')
  })
  it('starts handoff and scope without presenting unverified evidence', () => {
    const handoff = renderToStaticMarkup(createElement(RuntimeHandoffPanel, { chatId: 'chat', taskId: 'task', runtimeId: 'galaxy-native' }))
    expect(handoff).toContain('跨 Runtime 交接')
    expect(handoff).not.toContain('确认交接')
    const scope = renderToStaticMarkup(createElement(ScopeVerificationPanel, { chatId: 'chat', taskId: 'task' }))
    expect(scope).toContain('正在读取证据')
  })
  it('starts plan review without a cached approval', () => {
    const html = renderToStaticMarkup(createElement(BuildButton, { path: '/plan.md', root: null }))
    expect(html).toContain('Review &amp; Build')
    expect(html).not.toContain('Approved')
  })
})
