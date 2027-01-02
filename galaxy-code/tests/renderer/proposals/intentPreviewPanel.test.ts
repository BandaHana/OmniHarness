import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  IntentPreviewView,
  type IntentPreviewViewProps
} from '../../../src/renderer/src/components/IntentPreviewPanel'
import { Markdown } from '../../../src/renderer/src/components/Markdown'
import {
  FIXTURE_COMPARE_V1_V2,
  FIXTURE_LEGACY_REF,
  FIXTURE_PREVIEW_LEGACY,
  FIXTURE_PREVIEW_V1,
  FIXTURE_PREVIEW_V2,
  FIXTURE_REVIEW_STATE_V1,
  FIXTURE_REVIEW_STATE_V2,
  FIXTURE_V1_REF,
  FIXTURE_V2_REF
} from '../../../src/renderer/src/lib/proposalFixtures'

function baseProps(overrides: Partial<IntentPreviewViewProps> = {}): IntentPreviewViewProps {
  return {
    source: 'fixture',
    loading: false,
    loadError: null,
    reviewState: FIXTURE_REVIEW_STATE_V1,
    preview: FIXTURE_PREVIEW_V1,
    selectedRef: FIXTURE_V1_REF,
    root: '/tmp/fixture',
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
    onBuild: vi.fn(),
    onSwitchToDraft: vi.fn(),
    ...overrides
  }
}

describe('GP-01-B IntentPreviewView', () => {
  it('renders frozen v1 with all 6 sections, GFM table, and frozen Markdown body', () => {
    const html = renderToStaticMarkup(createElement(IntentPreviewView, baseProps()))
    expect(html).toContain('Fixture 演示数据')
    expect(html).toContain('尚未审批')
    expect(html).toContain('任务目标')
    expect(html).toContain('预期结果')
    expect(html).toContain('主要步骤')
    expect(html).toContain('预计文件/模块')
    expect(html).toContain('技术假设')
    expect(html).toContain('不确定性')
    expect(html).toContain('greeting.txt')
    expect(html).toContain('<table')
    expect(html).toContain('Hello, OmniHarness!')
    expect(html).toContain('指出理解偏差')
    expect(html).toContain('Build v1')
  })

  it('shows 未知 for legacy proposals with missing summary fields while keeping full frozen text', () => {
    const html = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          preview: FIXTURE_PREVIEW_LEGACY,
          selectedRef: FIXTURE_LEGACY_REF,
          reviewState: {
            governed: true,
            latest: { ref: FIXTURE_LEGACY_REF, status: 'awaiting-approval', buildBlocker: 'approval-required' },
            versions: [
              { ref: FIXTURE_LEGACY_REF, parentVersion: null, createdAt: '2026-12-20T08:00:00.000Z', status: 'awaiting-approval' }
            ],
            correctionMode: 'native-plan'
          }
        })
      )
    )
    expect(html).toContain('未知')
    expect(html).toContain('仅包含自由文本说明，缺少六个标准章节。')
  })

  it('renders v2 misunderstanding note, historical v1 selector option, and disabled Build when unapproved', () => {
    const html = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          reviewState: FIXTURE_REVIEW_STATE_V2,
          preview: FIXTURE_PREVIEW_V2,
          selectedRef: FIXTURE_V2_REF
        })
      )
    )
    expect(html).toContain('上一版理解偏差说明')
    expect(html).toContain('修改预期结果')
    expect(html).toContain('v1 · 历史版本（曾审批）')
    expect(html).toContain('v2 · 当前版本')
    expect(html).toContain('比较 v1 → v2')
    expect(html).toMatch(/disabled=""[^>]*>Build v2/)
  })

  it('renders historical v1 as read-only without Build or Approve buttons', () => {
    const html = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          reviewState: FIXTURE_REVIEW_STATE_V2,
          preview: FIXTURE_PREVIEW_V1,
          selectedRef: FIXTURE_V1_REF
        })
      )
    )
    expect(html).toContain('历史版本 · 曾获审批')
    expect(html).toContain('返回最新版本 v2')
    expect(html).not.toContain('Build v1')
    expect(html).not.toContain('批准当前版本')
  })

  it('renders exact compareRefs diff and shows error without fallback when compare fails', () => {
    const diffHtml = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          reviewState: FIXTURE_REVIEW_STATE_V2,
          preview: FIXTURE_PREVIEW_V2,
          selectedRef: FIXTURE_V2_REF,
          showCompare: true,
          compareParts: FIXTURE_COMPARE_V1_V2
        })
      )
    )
    expect(diffHtml).toContain('精确差异对比：v1 → v2')
    expect(diffHtml).toContain('英文欢迎文本')
    expect(diffHtml).toContain('中文欢迎文本')

    const errHtml = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          reviewState: FIXTURE_REVIEW_STATE_V2,
          preview: FIXTURE_PREVIEW_V2,
          selectedRef: FIXTURE_V2_REF,
          showCompare: true,
          compareError: '未找到对应的方案版本或记录。'
        })
      )
    )
    expect(errHtml).toContain('未找到对应的方案版本或记录。')
  })

  it('renders correction panel with 4 categories, accepted-waiting state, and STALE_PROPOSAL preservation', () => {
    const waitingHtml = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          correction: {
            open: true,
            category: 'outcome-change',
            text: '请把问候语改成中文',
            expectedRef: FIXTURE_V1_REF,
            phase: 'accepted-waiting',
            message: '已接收修订请求，正在等待同一对话生成新版方案（尚未完成或批准）。',
            error: null
          }
        })
      )
    )
    expect(waitingHtml).toContain('Agent 理解错了')
    expect(waitingHtml).toContain('目标不是我想要的')
    expect(waitingHtml).toContain('缺少某项要求')
    expect(waitingHtml).toContain('修改预期结果')
    expect(waitingHtml).toContain('停止生成')
    expect(waitingHtml).toContain('尚未完成或批准')

    const staleHtml = renderToStaticMarkup(
      createElement(
        IntentPreviewView,
        baseProps({
          reviewState: FIXTURE_REVIEW_STATE_V2,
          preview: FIXTURE_PREVIEW_V2,
          selectedRef: FIXTURE_V2_REF,
          onResubmitOnLatest: vi.fn(),
          correction: {
            open: true,
            category: 'missing-requirement',
            text: '保留原来的用户输入文本',
            expectedRef: FIXTURE_V1_REF,
            phase: 'stale',
            message: null,
            error: '方案版本已更新，你基于旧版本编写的纠错已保留。'
          }
        })
      )
    )
    expect(staleHtml).toContain('保留原来的用户输入文本')
    expect(staleHtml).toContain('基于最新版本 v2 重新提交')
    expect(staleHtml).toContain('不会自动重发或改绑')
  })

  it('renders honest unavailable notice when C01 IPC routes are not wired', () => {
    const html = renderToStaticMarkup(
      createElement(IntentPreviewView, baseProps({ source: 'unavailable' }))
    )
    expect(html).toContain('正式方案预览接口暂未接线')
    expect(html).toContain('查看草稿文件')
    expect(html).not.toContain('Fixture 演示数据')
  })

  it('does not auto-load remote images in Markdown when allowRemoteImages is false', () => {
    const html = renderToStaticMarkup(
      createElement(Markdown, {
        text: '![diagram](https://example.com/secret.png)',
        html: false,
        allowRemoteImages: false
      })
    )
    expect(html).not.toContain('<img')
    expect(html).toContain('diagram')
  })
})
