import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ProjectMemoryDialog } from '../../../src/renderer/src/components/ProjectMemoryDialog'
import { ACCENTS } from '../../../src/renderer/src/components/Settings'
import { TaskList } from '../../../src/renderer/src/components/execution/TaskList'

const rendererRoot = resolve(import.meta.dirname, '../../../src/renderer/src')

describe('B7.5-A unified UI & feature integration regression', () => {
  it('uses Antigravity Blue as the default accent while preserving token swatch', () => {
    expect(ACCENTS[0].id).toBe('default')
    expect(ACCENTS[0].label).toBe('Default (Antigravity Blue)')
    expect(ACCENTS[0].swatch).toBe('var(--accent-default)')
  })

  it('retains Antigravity Blue design tokens and Dec 30 skeleton rules without legacy rails', () => {
    const styles = readFileSync(resolve(rendererRoot, 'styles.css'), 'utf8')
    expect(styles).toContain('#8ab4f8')
    expect(styles).toContain('#1a73e8')
    expect(styles).toContain('.omni-composer-dock')
    expect(styles).toContain('.skeleton')
    expect(styles).not.toContain('.omni-tl-')
    expect(styles).not.toContain('.omni-lifecycle-step')
  })

  it('preserves full Custom API capabilities with zh-CN localization and zero nested Modals in Settings', () => {
    const settingsSource = readFileSync(resolve(rendererRoot, 'components/Settings.tsx'), 'utf8')
    expect(settingsSource).not.toMatch(/<Modal\b/)
    expect(settingsSource).toContain('discoverCustomModels')
    expect(settingsSource).toContain("t('Add custom API', '添加自定义 API')")
    expect(settingsSource).toContain("t('Find models', '发现模型')")
    expect(settingsSource).toContain("t('Save models', '保存模型')")
    expect(settingsSource).toContain("t('Add provider', '添加服务商')")
    expect(settingsSource).toContain('Base URL')
    expect(settingsSource).toContain('API Key')
    expect(settingsSource).toContain('Model ID')
    expect(settingsSource).toContain('refreshAccounts()')
  })

  it('preserves Codex mode restrictions alongside Chinese UI dock in Composer', () => {
    const composerSource = readFileSync(resolve(rendererRoot, 'components/Composer.tsx'), 'utf8')
    expect(composerSource).toContain("codexReadOnly ? ['plan', 'ask']")
    expect(composerSource).toContain("supportedModes.includes('multitask')")
    expect(composerSource).toContain('omni-composer-dock')
    expect(composerSource).toContain("t('Plan a new idea', '制定实施计划')")
    expect(composerSource).toContain("t('Multitask', '并行多任务')")
    expect(composerSource).toContain("t('Continue', '继续执行')")
  })

  it('exposes all four runtimes in TaskList and ProjectMemoryDialog', () => {
    const taskListSource = readFileSync(resolve(rendererRoot, 'components/execution/TaskList.tsx'), 'utf8')
    const memoryHtml = renderToStaticMarkup(
      createElement(ProjectMemoryDialog, { chatId: 'chat-unified', close: vi.fn() })
    )
    const listHtml = renderToStaticMarkup(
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

    for (const runtimeId of ['galaxy-native', 'opencode-acp', 'codex-app-server', 'claude-agent-sdk']) {
      expect(taskListSource).toContain(runtimeId)
      expect(memoryHtml).toContain(`value="${runtimeId}"`)
    }
    expect(listHtml).toContain('No execution tasks yet')
  })
})
