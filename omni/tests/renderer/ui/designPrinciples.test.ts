import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { IntentPreviewView } from '../../../src/renderer/src/components/IntentPreviewPanel'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { TaskList } from '../../../src/renderer/src/components/execution/TaskList'
import { FIXTURE_TASK_TITLES, FIXTURE_TASKS } from '../../../src/renderer/src/execution/fixtures'
import { mapTaskSummary } from '../../../src/renderer/src/execution/viewModels'

const rendererRoot = resolve(import.meta.dirname, '../../../src/renderer/src')

describe('UI design principles regression guards', () => {
  it('#1 removes colored left-border rail classes from styles and execution components', () => {
    const styles = readFileSync(resolve(rendererRoot, 'styles.css'), 'utf8')
    expect(styles).not.toContain('.omni-tl-')
    expect(styles).not.toContain('.omni-lifecycle-step')

    const files = [
      'components/execution/ExecutionTimeline.tsx',
      'components/execution/TaskDetail.tsx',
      'components/execution/RecoveryPanel.tsx'
    ]
    for (const rel of files) {
      const content = readFileSync(resolve(rendererRoot, rel), 'utf8')
      expect(content, `${rel} should not contain omni-tl-`).not.toContain('omni-tl-')
      expect(content, `${rel} should not contain border-left: 3px`).not.toContain('border-left: 3px')
    }
  })

  it('#3 eliminates all nested Modal elements inside Settings', () => {
    const settingsSource = readFileSync(resolve(rendererRoot, 'components/Settings.tsx'), 'utf8')
    expect(settingsSource).not.toMatch(/<Modal\b/)
  })

  it('#6 & #8 TaskList uses abnormal-only badges and full-row clickable buttons', () => {
    const tasks = FIXTURE_TASKS.map((task) =>
      mapTaskSummary(task, { title: FIXTURE_TASK_TITLES[task.taskId], isFixture: true })
    )
    const html = renderToStaticMarkup(
      createElement(TaskList, {
        tasks,
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(html).toContain('cursor-pointer')
    expect(html).toContain('w-full')
    expect(html).toContain('Recovery')

    const completedTask = tasks.find((task) => task.status === 'completed')
    if (completedTask) {
      const completedHtml = renderToStaticMarkup(
        createElement(TaskList, {
          tasks: [completedTask],
          selectedTaskId: null,
          statusFilter: 'all',
          runtimeFilter: 'all',
          searchQuery: '',
          showTaskIds: false,
          onSelectTask: vi.fn(),
          onStatusFilterChange: vi.fn(),
          onRuntimeFilterChange: vi.fn(),
          onSearchQueryChange: vi.fn(),
          onToggleTaskIds: vi.fn()
        })
      )
      expect(completedHtml).not.toContain('border-ok/30')
    }
  })

  it('#7 & #10 TaskList loading state renders structural skeleton rows', () => {
    const html = renderToStaticMarkup(
      createElement(TaskList, {
        tasks: [],
        selectedTaskId: null,
        statusFilter: 'all',
        runtimeFilter: 'all',
        searchQuery: '',
        showTaskIds: false,
        loading: true,
        onSelectTask: vi.fn(),
        onStatusFilterChange: vi.fn(),
        onRuntimeFilterChange: vi.fn(),
        onSearchQueryChange: vi.fn(),
        onToggleTaskIds: vi.fn()
      })
    )
    expect(html).toContain('skeleton')
    expect(html).toContain('aria-busy="true"')
  })

  it('#7 & #10 IntentPreviewView loading state renders structural skeleton rows', () => {
    const html = renderToStaticMarkup(
      createElement(IntentPreviewView, {
        source: 'ipc',
        loading: true,
        loadError: null,
        reviewState: null,
        preview: null,
        selectedRef: null,
        freshReview: null,
        freshReviewBusy: false,
        freshReviewError: null,
        chatRunning: false,
        showCompare: false,
        compareBusy: false,
        compareError: null,
        compareParts: null,
        correction: {
          open: false,
          category: 'misunderstanding',
          text: '',
          expectedRef: null,
          phase: 'idle',
          message: null,
          error: null
        },
        actionBusy: false,
        actionError: null,
        onRefresh: vi.fn(),
        onSelectVersion: vi.fn(),
        onToggleCompare: vi.fn(),
        onOpenCorrection: vi.fn(),
        onCancelCorrection: vi.fn(),
        onCorrectionCategoryChange: vi.fn(),
        onCorrectionTextChange: vi.fn(),
        onSubmitCorrection: vi.fn(),
        onStopGeneration: vi.fn(),
        onApprove: vi.fn(),
        onReject: vi.fn(),
        onRevoke: vi.fn(),
        onBuild: vi.fn()
      })
    )
    expect(html).toContain('skeleton')
    expect(html).toContain('grid-cols-[88px_minmax(0,1fr)]')
  })

  it('#7 & #10 ProjectMemoryDialog loading state renders skeletons and keeps sharing disabled', () => {
    const html = renderToStaticMarkup(
      createElement(ProjectMemoryDialog, { chatId: 'chat-loading', close: vi.fn() })
    )
    expect(html).toContain('skeleton')
    expect(html).toContain('Loading project memory')
    expect(html).toContain('Unapproved')
    for (const label of ['Allow runtime', 'Share selected next turn', 'Revoke chat sharing']) {
      const button = html.match(new RegExp('<button[^>]*>' + label + '</button>'))
      expect(button?.[0]).toContain('disabled')
    }
  })
})
