import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getLocale, pickLocale, setLocale } from '../../../src/renderer/src/lib/i18n'
import {
  formatCorrectionCategoryBadge,
  formatRelativeDisplayPath,
  formatSearchItemTitle,
  parseCorrectionPrompt,
  stripYamlFrontmatter
} from '../../../src/renderer/src/lib/textFormat'
import { TaskList } from '../../../src/renderer/src/components/execution/TaskList'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { RuntimeHandoffPanel } from '../../../src/renderer/src/components/execution/RuntimeHandoffPanel'
import { ScopeVerificationPanel } from '../../../src/renderer/src/components/execution/ScopeVerificationPanel'

describe('UI-01 i18n and display formatting helpers', () => {
  afterEach(() => {
    setLocale('en')
  })

  it('defaults to en in Node SSR and supports switching to zh-CN', () => {
    expect(getLocale()).toBe('en')
    expect(pickLocale('en', 'Execution Monitor', '执行监控')).toBe('Execution Monitor')
    expect(pickLocale('zh-CN', 'Execution Monitor', '执行监控')).toBe('执行监控')

    setLocale('zh-CN')
    expect(getLocale()).toBe('zh-CN')
    setLocale('en')
    expect(getLocale()).toBe('en')
  })

  it('strips leading YAML frontmatter cleanly without touching regular Markdown', () => {
    expect(stripYamlFrontmatter('---\nname: Golden Probe\n---\n## Goal\nHello')).toBe('## Goal\nHello')
    expect(stripYamlFrontmatter('## Goal\nHello')).toBe('## Goal\nHello')
  })

  it('parses internal correction prompts into human-readable summaries', () => {
    const raw =
      'The user explicitly corrected the previous understanding (outcome-change). Preserve the original user goal. User correction: Use Welcome instead of Hello there.'
    const parsed = parseCorrectionPrompt(raw)
    expect(parsed).toEqual({
      category: 'outcome-change',
      userCorrection: 'Use Welcome instead of Hello there.'
    })
    expect(formatCorrectionCategoryBadge('outcome-change', true)).toBe('修改预期结果')
    expect(formatCorrectionCategoryBadge('outcome-change', false)).toBe('Outcome change')
    expect(formatSearchItemTitle(raw, 'task', true)).toBe('修订方案（修改预期结果）· Use Welcome instead of Hello there.')
    expect(formatSearchItemTitle(raw, 'task', false)).toBe('Proposal revision (Outcome change) · Use Welcome instead of Hello there.')
    expect(parseCorrectionPrompt('Regular user request')).toBeNull()
  })

  it('formats long workspace paths relative to root', () => {
    expect(formatRelativeDisplayPath('/tmp/proj-a/src/app.ts', '/tmp/proj-a')).toBe('src/app.ts')
    expect(formatRelativeDisplayPath('/private/tmp/ui01/project-a/greeting.txt')).toBe('project-a/greeting.txt')
  })

  it('renders key UI-01 components cleanly with honest states in SSR', () => {
    const taskListHtml = renderToStaticMarkup(
      createElement(TaskList, {
        tasks: [],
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
    expect(taskListHtml).toContain('No execution tasks yet')

    const memHtml = renderToStaticMarkup(
      createElement(ProjectMemoryDialog, { chatId: 'chat-test', close: vi.fn() })
    )
    expect(memHtml).toContain('Loading project memory')
    expect(memHtml).toContain('Pending suggestions')
    expect(memHtml).toContain('Unapproved')

    const handoffHtml = renderToStaticMarkup(
      createElement(RuntimeHandoffPanel, { chatId: 'chat-test', taskId: 'task-1', runtimeId: 'galaxy-native' })
    )
    expect(handoffHtml).toContain('跨 Runtime 交接')
    expect(handoffHtml).toContain('Independent approval required')

    const scopeHtml = renderToStaticMarkup(
      createElement(ScopeVerificationPanel, { chatId: 'chat-test', taskId: 'task-1' })
    )
    expect(scopeHtml).toContain('正在读取证据')
    expect(scopeHtml).toContain('Post-hoc read-only')
  })
})
