import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExecutionTaskDetailView } from '@shared/b7C01'
import { RecoveryPanel } from '../../../src/renderer/src/components/execution/RecoveryPanel'

describe('recovery panel', () => {
  it('shows only projected actions and warns about uncertain termination', () => {
    const task = { status: 'recovery_required', recovery: { termination: 'unconfirmed', actions: ['inspect-workspace'] } } as unknown as ExecutionTaskDetailView
    const html = renderToStaticMarkup(createElement(RecoveryPanel, { task, onInspect() {}, onOpenChat() {} }))
    expect(html).toContain('termination is unconfirmed')
    expect(html).toContain('Inspect workspace')
    expect(html).not.toContain('Review bound proposal')
    expect(html).not.toContain('Open chat to correct')
    expect(html).toContain('This task cannot resume')
  })
})
