import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TaskWorkspaceReview } from '@shared/execution'
import { TaskWorkspaceReviewSummary } from '../../../src/renderer/src/components/execution/TaskWorkspaceReviewSummary'

const render = (input: Partial<TaskWorkspaceReview> = {}) => renderToStaticMarkup(createElement(TaskWorkspaceReviewSummary, {
  review: { worktreePath: '/task', baseCommit: 'base', isRepo: true, diffs: [], ...input }
}))
describe('workspace review evidence display', () => {
  it('confirms clean only with complete evidence and no unpreviewed paths', () => {
    expect(render({ evidence: { status: 'complete', comparison: 'task-base', unpreviewedPaths: [] } })).toContain('No Git changes')
  })
  it('shows filtered paths and does not claim clean', () => {
    const html = render({ evidence: { status: 'complete', comparison: 'task-base', unpreviewedPaths: ['asset.png'] } })
    expect(html).toContain('Git changes without a text preview (1)')
    expect(html).toContain('asset.png')
    expect(html).not.toContain('No Git changes')
  })
  it('treats missing and incomplete evidence as unknown', () => {
    for (const html of [render(), render({ evidence: { status: 'incomplete', comparison: 'empty-tree', unpreviewedPaths: [] } })]) {
      expect(html).toContain('incomplete or unknown')
      expect(html).not.toContain('No Git changes')
    }
  })
  it('distinguishes non-Git and unavailable', () => {
    expect(render({ isRepo: false, evidence: { status: 'not-git', comparison: 'unknown', unpreviewedPaths: [] } })).toContain('not a Git repository')
    expect(render({ isRepo: false, evidence: { status: 'unavailable', comparison: 'unknown', unpreviewedPaths: [] } })).toContain('workspace is unavailable')
  })
  it('labels current HEAD as not the task baseline and displays mixed evidence', () => {
    const html = render({ diffs: [{ path: '/task/new.txt', patch: '+new', added: 1, removed: 0 }],
      evidence: { status: 'incomplete', comparison: 'current-head', unpreviewedPaths: ['image.png'] } })
    expect(html).toContain('not the task baseline')
    expect(html).toContain('1 text preview(s)')
    expect(html).toContain('image.png')
    expect(html).not.toContain('No Git changes')
  })
})
