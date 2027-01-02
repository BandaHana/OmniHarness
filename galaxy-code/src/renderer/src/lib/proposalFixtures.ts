import type {
  C01Result,
  CorrectionCategory,
  CorrectionReceipt,
  CorrectionRequest,
  IntentPreview,
  ProposalComparison,
  ProposalComparisonRequest,
  ProposalReviewState
} from '@shared/b7C01'
import type { ProposalRef } from '@shared/proposals'
import type { C01ProposalAdapter } from './proposalAdapter'

/**
 * TEST / OFFLINE-AUDIT FIXTURES ONLY.
 *
 * Strictly adheres to frozen C01 v1.1 (`7b82b716957c6a1414732bd3cbba80dabf9d332c`).
 * NEVER imported by production adapter or production runtime code.
 */

export const FIXTURE_CHAT_ID = 'chat-fixture-gp01'
export const FIXTURE_PROPOSAL_ID = 'proposal-fixture-gp01'

export const FIXTURE_V1_REF: ProposalRef = {
  proposalId: FIXTURE_PROPOSAL_ID,
  version: 1,
  contentHash: '1111111111111111111111111111111111111111111111111111111111111111'
}

export const FIXTURE_V2_REF: ProposalRef = {
  proposalId: FIXTURE_PROPOSAL_ID,
  version: 2,
  contentHash: '2222222222222222222222222222222222222222222222222222222222222222'
}

export const FIXTURE_LEGACY_REF: ProposalRef = {
  proposalId: 'proposal-fixture-legacy',
  version: 1,
  contentHash: '3333333333333333333333333333333333333333333333333333333333333333'
}

export const FIXTURE_V1_MARKDOWN = `## 任务目标
将仓库中 \`greeting.txt\` 的问候语更新为英文欢迎文本，保持其他文件不变。

## 预期结果
打开 \`greeting.txt\` 可以看到新的欢迎语 \`Hello, OmniHarness!\`。

## 主要步骤
1. 读取现有 \`greeting.txt\` 内容确认格式。
2. 将文件内容替换为 \`Hello, OmniHarness!\`。
3. 检查 Git diff，确认仅修改目标文件。

## 预计文件或模块
| 路径 / 模块 | 类型 | 预计变更 |
| --- | --- | --- |
| \`greeting.txt\` | 文件 | 替换问候语文本 |

## 技术假设
- \`greeting.txt\` 为 UTF-8 编码纯文本文件。
- 不需要修改任何构建配置或依赖。

## 不确定性
- 未知：用户是否希望保留文件末尾换行符。
`

export const FIXTURE_V2_MARKDOWN = `## 任务目标
将仓库中 \`greeting.txt\` 的问候语更新为中文欢迎文本“你好，OmniHarness！”，保持其他文件不变。

## 预期结果
打开 \`greeting.txt\` 可以看到新的欢迎语 \`你好，OmniHarness！\`，并保留末尾换行符。

## 主要步骤
1. 读取现有 \`greeting.txt\` 内容确认格式。
2. 将文件内容替换为 \`你好，OmniHarness！\\n\`。
3. 检查 Git diff，确认仅修改 \`greeting.txt\`。

## 预计文件或模块
| 路径 / 模块 | 类型 | 预计变更 |
| --- | --- | --- |
| \`greeting.txt\` | 文件 | 替换为中文欢迎语并保留换行 |

## 技术假设
- \`greeting.txt\` 为 UTF-8 编码纯文本文件。
- 目标文本采用中文全角标点。

## 不确定性
- 暂无其他不确定项。
`

export const FIXTURE_PREVIEW_V1: IntentPreview = {
  version: {
    ...FIXTURE_V1_REF,
    permission: 'controlled-edit',
    content: FIXTURE_V1_MARKDOWN,
    parentVersion: null,
    createdAt: '2026-12-25T08:00:00.000Z',
    createdByRuntime: 'galaxy-native',
    taskContext: {
      sourceUserItemId: 'item-user-1',
      userGoal: '更新 greeting.txt 的问候语'
    }
  },
  summary: {
    goal: '将 greeting.txt 的问候语更新为英文欢迎文本。',
    expectedOutcome: 'greeting.txt 内容变为 Hello, OmniHarness!。',
    steps: ['读取现有 greeting.txt', '替换为英文欢迎语', '检查 Git diff'],
    expectedFiles: [{ kind: 'path', relativePath: 'greeting.txt' }],
    assumptions: ['greeting.txt 为 UTF-8 纯文本文件', '无需修改构建配置'],
    uncertainties: ['未知：用户是否希望保留文件末尾换行符']
  },
  previewMarkdown: FIXTURE_V1_MARKDOWN
}

export const FIXTURE_PREVIEW_V2: IntentPreview = {
  version: {
    ...FIXTURE_V2_REF,
    permission: 'controlled-edit',
    content: FIXTURE_V2_MARKDOWN,
    parentVersion: 1,
    createdAt: '2026-12-25T08:05:00.000Z',
    createdByRuntime: 'galaxy-native',
    taskContext: {
      sourceUserItemId: 'item-user-1',
      userGoal: '更新 greeting.txt 的问候语'
    }
  },
  summary: {
    goal: '将 greeting.txt 的问候语更新为中文欢迎文本“你好，OmniHarness！”。',
    expectedOutcome: 'greeting.txt 内容变为“你好，OmniHarness！”，并保留末尾换行符。',
    steps: ['读取现有 greeting.txt', '替换为中文欢迎语并保留换行', '检查 Git diff'],
    expectedFiles: [{ kind: 'path', relativePath: 'greeting.txt' }],
    assumptions: ['greeting.txt 为 UTF-8 纯文本文件', '目标文本采用中文全角标点'],
    uncertainties: [],
    previousMisunderstanding: '上一版误将欢迎语理解为英文文本，且未确认末尾换行符。',
    correctionCategory: 'outcome-change'
  },
  previewMarkdown: FIXTURE_V2_MARKDOWN
}

export const FIXTURE_PREVIEW_LEGACY: IntentPreview = {
  version: {
    ...FIXTURE_LEGACY_REF,
    permission: 'read-only',
    permissionUnconfirmed: true,
    content: '# 旧版方案\n\n仅包含自由文本说明，缺少六个标准章节。',
    parentVersion: null,
    createdAt: '2026-12-20T08:00:00.000Z',
    createdByRuntime: 'legacy',
    taskContext: {
      sourceUserItemId: null,
      userGoal: '旧版计划'
    }
  },
  summary: {
    goal: null,
    expectedOutcome: null,
    steps: null,
    expectedFiles: null,
    assumptions: null,
    uncertainties: null
  },
  previewMarkdown: null
}

export const FIXTURE_REVIEW_STATE_V1: ProposalReviewState = {
  governed: true,
  latest: {
    ref: FIXTURE_V1_REF,
    status: 'awaiting-approval',
    buildBlocker: 'approval-required'
  },
  versions: [
    {
      ref: FIXTURE_V1_REF,
      parentVersion: null,
      createdAt: '2026-12-25T08:00:00.000Z',
      status: 'awaiting-approval'
    }
  ],
  planPath: '/tmp/fixture/.galaxy/chat-fixture-gp01/artifacts/plan.md',
  correctionMode: 'native-plan'
}

export const FIXTURE_REVIEW_STATE_V2: ProposalReviewState = {
  governed: true,
  latest: {
    ref: FIXTURE_V2_REF,
    status: 'awaiting-approval',
    buildBlocker: 'approval-required'
  },
  versions: [
    {
      ref: FIXTURE_V1_REF,
      parentVersion: null,
      createdAt: '2026-12-25T08:00:00.000Z',
      status: 'approved'
    },
    {
      ref: FIXTURE_V2_REF,
      parentVersion: 1,
      createdAt: '2026-12-25T08:05:00.000Z',
      status: 'awaiting-approval'
    }
  ],
  planPath: '/tmp/fixture/.galaxy/chat-fixture-gp01/artifacts/plan.md',
  correctionMode: 'native-plan'
}

export const FIXTURE_COMPARE_V1_V2: ProposalComparison = [
  { type: 'unchanged', text: '## 任务目标\n将仓库中 `greeting.txt` 的问候语更新为' },
  { type: 'removed', text: '英文欢迎文本，保持其他文件不变。\n' },
  { type: 'added', text: '中文欢迎文本“你好，OmniHarness！”，保持其他文件不变。\n' },
  { type: 'unchanged', text: '\n## 预期结果\n打开 `greeting.txt` 可以看到新的欢迎语 ' },
  { type: 'removed', text: '`Hello, OmniHarness!`。\n' },
  { type: 'added', text: '`你好，OmniHarness！`，并保留末尾换行符。\n' }
]

export interface FixtureAdapterOptions {
  state?: ProposalReviewState
  previews?: Record<string, IntentPreview>
  compareResult?: C01Result<ProposalComparison>
  reviseHandler?: (input: CorrectionRequest) => Promise<C01Result<CorrectionReceipt>>
}

export function createFixtureProposalAdapter(options: FixtureAdapterOptions = {}): C01ProposalAdapter {
  const keyOf = (ref: ProposalRef): string => `${ref.proposalId}@${ref.version}:${ref.contentHash}`
  const previews: Record<string, IntentPreview> = options.previews ?? {
    [keyOf(FIXTURE_V1_REF)]: FIXTURE_PREVIEW_V1,
    [keyOf(FIXTURE_V2_REF)]: FIXTURE_PREVIEW_V2,
    [keyOf(FIXTURE_LEGACY_REF)]: FIXTURE_PREVIEW_LEGACY
  }
  const currentState = options.state ?? FIXTURE_REVIEW_STATE_V2

  return {
    isProductionBridgeAvailable: false,
    source: 'fixture',
    async getPreview(_chatId: string, proposal: ProposalRef): Promise<C01Result<IntentPreview>> {
      const found = previews[keyOf(proposal)]
      if (!found) {
        return { ok: false, error: { code: 'NOT_FOUND', message: '未找到指定版本。' } }
      }
      return { ok: true, data: found }
    },
    async getReviewState(): Promise<C01Result<ProposalReviewState>> {
      return { ok: true, data: currentState }
    },
    async compareRefs(input: ProposalComparisonRequest): Promise<C01Result<ProposalComparison>> {
      if (options.compareResult) return options.compareResult
      if (input.from.proposalId !== input.to.proposalId) {
        return { ok: false, error: { code: 'CONFLICT', message: '两端方案 ID 不一致。' } }
      }
      return { ok: true, data: FIXTURE_COMPARE_V1_V2 }
    },
    async revise(input: CorrectionRequest): Promise<C01Result<CorrectionReceipt>> {
      if (options.reviseHandler) return options.reviseHandler(input)
      return { ok: true, data: { accepted: true } }
    }
  }
}

export function createCorrectionRequestFixture(
  category: CorrectionCategory,
  text: string,
  expected: ProposalRef = FIXTURE_V1_REF,
  chatId: string = FIXTURE_CHAT_ID
): CorrectionRequest {
  return { chatId, expected, category, text }
}
