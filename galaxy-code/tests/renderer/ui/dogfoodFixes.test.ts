import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Item, ToolItem } from '@shared/types'
import { resolveContextSize } from '../../../src/renderer/src/components/Composer'
import { planWritePath } from '../../../src/renderer/src/components/PlanReview'

const srcRoot = resolve(import.meta.dirname, '../../../src')

describe('Renderer & alignment dogfood fixes', () => {
  it('resolves context window from runtime usage before configured or fallback sizes', () => {
    expect(resolveContextSize(1_000_000, 200_000, 238_037)).toBe(1_000_000)
    expect(resolveContextSize(undefined, 512_000, 238_037)).toBe(512_000)
    expect(resolveContextSize(undefined, null, 238_037)).toBeNull()
    expect(resolveContextSize(undefined, null, 458_000)).toBeNull()
    expect(resolveContextSize(undefined, null, 120_000)).toBe(200_000)
  })

  it('extracts plan.md path from both edit/create diffs and present files', () => {
    const editPlan: ToolItem = {
      id: 't1',
      ts: 1,
      kind: 'tool',
      tool: 'create',
      name: 'Edit',
      title: 'Create plan.md',
      input: {},
      status: 'done',
      meta: { diffs: [{ path: '/tmp/.galaxy/c1/artifacts/plan.md', patch: '', added: 1, removed: 0, created: true }] }
    }
    const presentPlan: ToolItem = {
      id: 't2',
      ts: 2,
      kind: 'tool',
      tool: 'present',
      name: 'Present',
      title: 'Created Plan',
      input: {},
      status: 'done',
      meta: { files: [{ path: '/tmp/.galaxy/c1/artifacts/plan.md', name: 'Plan', mime: 'text/markdown', size: 42 }] }
    }
    const otherArtifact: ToolItem = {
      ...presentPlan,
      id: 't3',
      meta: { files: [{ path: '/tmp/.galaxy/c1/artifacts/report.md', name: 'Report', mime: 'text/markdown', size: 42 }] }
    }
    const runningPlan: ToolItem = { ...editPlan, id: 't4', status: 'running' }

    expect(planWritePath(editPlan)).toBe('/tmp/.galaxy/c1/artifacts/plan.md')
    expect(planWritePath(presentPlan)).toBe('/tmp/.galaxy/c1/artifacts/plan.md')
    expect(planWritePath(otherArtifact)).toBeNull()
    expect(planWritePath(runningPlan)).toBeNull()
    expect(planWritePath({ id: 'u1', ts: 1, kind: 'user', text: 'hi', attachments: [] } satisfies Item)).toBeNull()
  })

  it('keeps pre-work alignment entrypoints prominent and wires ACP Plan mode into gatherContext', () => {
    const composer = readFileSync(resolve(srcRoot, 'renderer/src/components/Composer.tsx'), 'utf8')
    expect(composer).toContain("t('Align plan', '先对齐方案')")
    expect(composer).toContain('工作前对齐已开启')
    expect(composer).toContain("resolveContextSize(chat.usage.contextWindow, runConfig.context, chat.usage.contextTokens)")

    const planReview = readFileSync(resolve(srcRoot, 'renderer/src/components/PlanReview.tsx'), 'utf8')
    expect(planReview).toContain('工作前对齐 · 待审阅方案')

    const acp = readFileSync(resolve(srcRoot, 'main/engines/acp.ts'), 'utf8')
    expect(acp).toContain('ultra: turn.ultra && !turn.mode, mode: turn.mode')
  })
})
