# OmniHarness B7-C01 共享数据契约

**C01 v1.1 已修订，待第二轮签收和实施批准。** 源码声明集中在 [b7C01.ts](../../galaxy-code/src/shared/b7C01.ts)。原有业务路由原样保留。四条 C01 proposal route 未注册，C03 的只读字段也未接线。 [IPC 状态表](B7_C01_IPC_REFERENCE.md)

## 权威与兼容

- Main 管理版本、批准、任务、绑定目录、能力快照和任务事件。Renderer 发送校验用引用、具体用户决定或纠错意见。它无法直接写入 Main 的领域状态。显示投影和合成 fixture 都不授予执行权限。
- 内容存为冻结版本的 UTF-8 Markdown。Main 只规范化行末，SHA-256 包含其余全部正文字符。ApprovalRecord 用 proposalId/version/contentHash 关联固定版本，既有 proposalVersion 必须等于 version。ExecutionTask 使用 Main 验证的 approvalId/ProposalBuildBinding；创建时快照和实际启动快照分开。
- IPC 值采用 JSON-safe structured clone。时间为 ISO UTC，ID 为字符串。字段省略为 host 未提供，null 为已知无值或不能核验，空数组为来源明确无项。未知不应被当成允许。订阅解除函数留在 Preload，未增加持久化 schema。
- 写入继续依靠 Main 实际操作处对项目、会话、版本、哈希、批准、scope 与代次的校验。readonly 约束静态消费，运行时验证由 Main 执行。三种事件各保留其证据来源。

## 首批预览与纠错

冻结 Markdown 使用六个二级标题 **任务目标、预期结果、主要步骤、预计文件或模块、技术假设、不确定性**。只读预览按固定标题提取；缺项、重复冲突或无法解释时返回 null，且仍通过 Markdown 展示同一冻结正文。优先使用实际项目相对文件路径，例如 src/components/Dashboard.tsx、src/components/DashboardHeader.tsx、src/styles/dashboard.css。模块只能标作模块；不能确定则标“未知：原因”。

复用 SidePanel、Markdown.tsx、PlanReview 与既有 proposal diff。C01 UI 使用待接线的精确比较契约，既有 proposals 数字比较入口保持。首批静态预览只用 GFM 表格、步骤清单、标题、文件路径和列表形式的组件层级。不把裸 Mermaid 作为可渲染图。预览投影禁止原始 HTML 与自动加载远端图片，冻结正文回退仍遵守现有安全渲染限制。简单任务不强制复杂预览。

| CorrectionCategory | 中文入口 |
| --- | --- |
| misunderstanding | Agent 理解错了 |
| goal-mismatch | 目标不是我想要的 |
| missing-requirement | 缺少某项要求 |
| outcome-change | 修改预期结果 |

修订完成后展示完整 v2 及相邻 v1→v2 差异。v1 可回看，v2 必须独立批准。旧字段未知时显示“未知”。`getReviewState.versions` 从 Main 已保存历史返回原始 ProposalRef、父版本与历史状态，按 version 升序排列；已提供列表且为空时表示无冻结版本。用列表中的原始哈希发起历史预览与比较，历史查询不打开或捕获草稿。

## Batch 2 约束

M1/M2 由 TS Main 按 projectId 隔离。Native 更新先通过受控操作与用户确认。可以从任务结果提炼候选记忆，复核后才能保存，仍保留来源、更新时间与过时状态。项目级按 Runtime 的分享白名单默认拒绝，允许项仍需确切上下文授权。内容/修订、陈旧状态、白名单、Runtime、项目或代次改变后重新核对。记录实际附送的来源、版本与发送状态。Restricted ACP 仅接收明确授权的只读投影；原先的文件/Bridge 安全边界不变。

保留后续扩展位置 `GalaxyApi.memory`（M1/M2）和 `execution.getScopeCheck(taskId)`（S1）。版本、项目和任务关系均由 Main 校验。本轮未为其添加 TypeScript 方法、handler 或权限。

S1 以任务绑定的批准版本和宿主实际观察为基准。普通用户看到“在方案预计范围内”“方案未明确提到”“暂时无法判断”“未观察到变化”。范围不明确或证据不充足时保持 Uncertain，AgentActivity 不当作变化证据。“范围核对基于已观察到的变化，不能阻止写入”。

## 类型与字段字典

| 概念 | 源码定义或别名 |
| --- | --- |
| Proposal | IntentProposal |
| ProposalContent | ProposalVersion.content |
| ProposalRevision | ProposalVersion.parentVersion and CorrectionRequest/Receipt |
| ApprovedVersionHash | ApprovalRecord.contentHash |
| ExecutionStatus | TaskStatus |
| ExecutionEvent | ExecutionEventDTO |
| RuntimeReference | RuntimeId |
| WorkspaceChangeSummary | TaskWorkspaceReview + WorkspaceChangeObservation |

### ProposalRef

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 冻结版本引用或 Renderer 提交的期望值。
- **可信语义** 保存的引用是事实；传入引用只是比较条件。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| proposalId | string | 必填 | 不可空 |
| version | number 正整数 | 必填 | 不可空 |
| contentHash | string，64 个小写十六进制字符 | 必填 | 不可空 |

### IntentProposal

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 现有 proposal document 的 proposal。
- **可信语义** 经存储校验的方案身份及当前状态。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| proposalId / chatId | string | 必填 | 不可空 |
| projectId | string \| null | 必填 | null 为无项目 |
| createdAt | ISO UTC string | 必填 | 不可空 |
| latestVersion | number 正整数 | 必填 | 不可空 |
| status | ProposalStatus | 必填 | 不可空 |

### ProposalVersion

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 版本库中冻结的正文字节与引用。
- **可信语义** 经 schema 与哈希校验；正文的主张仍是 Agent 或用户陈述。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ProposalRef | ProposalRef 三字段 | 必填 | 不可空 |
| content | string，现有 UTF-8 Markdown，CRLF/CR 转 LF | 必填 | 不可空 |
| parentVersion | number \| null | 必填 | null 为初版 |
| createdAt | ISO UTC string | 必填 | 不可空 |
| createdByRuntime | RuntimeId \| 'user' \| 'legacy' | 必填 | 不可空 |
| taskContext.sourceUserItemId | string \| null | 必填 | null 为未关联消息 |
| taskContext.userGoal | string | 必填 | 空字符串为缺少历史目标 |

### ProposalDocument

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 每聊天 schema v1 聚合。
- **可信语义** 经版本链、批准链和 hash 校验。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| schemaVersion | 1 | 必填 | 不可空 |
| proposal | IntentProposal | 必填 | 不可空 |
| versions | readonly ProposalVersion[] | 必填 | 不可空 |
| approvals | readonly ApprovalRecord[] | 必填 | 空数组为无决策 |

### ProposalReview

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 既有 proposals.review 返回；可能捕获合法草稿。
- **可信语义** Main 判断仅表示该次查询时状态。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| document | ProposalDocument | 必填 | 不可空；整个响应可 null |
| scope | ApprovalScope \| null | 必填 | null 为所选配置无有效 scope |
| draftMatches / canBuild | boolean | 必填 | 不可空 |
| draftError | string | 可选 | 省略为无草稿检查错误 |
| latestApproval | ApprovalRecord \| null | 必填 | null 为当前版本无决策 |

### ApprovalScope

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 运行时、聊天和项目的批准范围。
- **可信语义** 以 Main 当前配置重新核验；来自 Renderer 的回传不授予权限。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| projectId | string \| null | 必填 | null 为无项目 |
| chatId | string | 必填 | 不可空 |
| runtimeId | RuntimeId | 必填 | 不可空 |
| workspace | 'local' \| 'worktree' | 必填 | 不可空 |
| worktreeId | string \| null | 必填 | null 为无已绑定工作树 |
| configurationFingerprint | string 哈希 | 可选 | 缺省为旧记录 |

### ApprovalRecord

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 版本聚合内追加式审批决定。
- **可信语义** 保存批准事实；当前能否使用另由 Main 重验。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ProposalRef | ProposalRef 三字段 | 必填 | 不可空 |
| approvalId | string | 必填 | 不可空 |
| proposalVersion | number 正整数 | 必填 | 既有别名，必须等于 version |
| decision | 'approve' \| 'reject' \| 'revoke' \| 'supersede' | 必填 | 不可空 |
| status | ApprovalStatus | 必填 | 不可空 |
| decidedAt | ISO UTC string | 必填 | 不可空 |
| approvedAt | ISO UTC string \| null | 必填 | null 为非批准决定 |
| approvedBy | 'local-user' \| 'system' | 必填 | 不可空 |
| approvalScope | ApprovalScope | 必填 | 不可空 |
| previousApprovalId | string \| null | 必填 | null 为无前序决策 |

### ApprovalStatus / ProposalStatus

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 历史决策与聚合状态。
- **可信语义** 历史状态与当前准入分开。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ApprovalStatus | 'approved' \| 'rejected' \| 'revoked' \| 'superseded' | 必填 | 不可空 |
| ProposalStatus | ApprovalStatus \| 'awaiting-approval' | 必填 | 不可空 |

### ProposalDecisionInput

- **分类与权威** request，Electron Main / ProposalManager + ProposalRepository。
- **来源** Renderer 转达用户对明确版本的决定。
- **可信语义** 整个请求不可信；Main 检查最新版本、所有者、前次批准、草稿及 scope。
- **Renderer** 可提交 请求字段，以 Main 核验为准。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| proposal | ProposalRef | 必填 | 不可空 |
| decision | 'approve' \| 'reject' \| 'revoke' | 必填 | 不可空 |
| expectedApprovalId | string \| null | 必填 | null 表示用户确认时没有前一批准 |
| scope | ApprovalScope | 必填 | 不可空 |

### ProposalBuildRequest / ProposalBuildBinding

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 前者为 Renderer 经 chats.send 提交的请求；后者由 Main 派发。
- **可信语义** 请求不可信；Main 发出的 binding 是受管任务绑定。
- **Renderer** 可提交 proposalId, version, contentHash, approvalId，以 Main 核验为准。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ProposalRef | ProposalRef 三字段 | 必填 | 不可空 |
| approvalId | string | 必填 | 不可空 |
| approvalScope | ApprovalScope | 绑定必填 | 不可空；请求不接受该字段 |
| executionWorktreeId | string \| null | 绑定可选 | null 为无单独绑定；请求不接受该字段 |

### ProposalComparison

- **分类与权威** 复用，Electron Main / ProposalManager + ProposalRepository。
- **来源** 既有 proposals.compare 按 from 与 to 的冻结正文逐行比较。
- **可信语义** 比对结果是内容差异；不授予执行权限。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| item.type | 'removed' \| 'added' \| 'unchanged' | 必填 | 不可空 |
| item.text | string | 必填 | 不可空 |

### ProposalComparisonRequest

- **来源与权威** Renderer 提交选择，Main 在同一只读聚合内核对 chatId/项目及两份精确 ProposalRef，再复用现有逐行 diff。
- **兼容** `proposals.compare(chatId, fromNumber, toNumber)` 保留原行为。待接线 `compareRefs` 是 C01 受审阅流程的精确请求，不回退到数字编号请求。未匹配版本号或哈希不得返回替代版本的差异。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| chatId | string | 必填 | 不可空 |
| from / to | ProposalRef | 必填 | 两边均含 proposalId、version、contentHash，且 proposalId 必须相同并归属该聊天 |

### IntentSummary

- **分类与权威** 只读 DTO，Electron Main / ProposalManager + ProposalRepository。
- **来源** 从同一冻结 content 的指定标题段确定性提取。
- **可信语义** 展示数据；无审批权威与范围完整性声明。
- **Renderer** 只读消费。
- **序列化与兼容** C01 v1 展示投影；旧版始终返回存在的字段或 null。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| goal / expectedOutcome | string \| null | 必填 | null 为未声明或无法解释 |
| steps | readonly string[] \| null | 必填 | null 为未知，[] 为明确无步骤 |
| expectedFiles | readonly ExpectedFile[] \| null | 必填 | null 为未知，[] 为明确未预计文件 |
| assumptions / uncertainties | readonly string[] \| null | 必填 | null 为未知，[] 为明确无此项 |
| previousMisunderstanding | string \| null | 可选 | 缺省为 host 未提供；null 为该版本无可验证的误解摘要 |
| correctionCategory | CorrectionCategory \| null | 可选 | 缺省为 host 未提供；null 为该版本未绑定可验证纠正类别 |

### ExpectedFile

- **分类与权威** 只读 DTO，Electron Main / ProposalManager + ProposalRepository。
- **来源** 冻结正文预计文件段的单项。
- **可信语义** 仅为计划预测；不证明读写、覆盖或权限。
- **Renderer** 只读消费。
- **序列化与兼容** C01 v1 可判别联合。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| kind | 'path' \| 'module' \| 'unknown' | 必填 | 不可空 |
| relativePath | string，项目相对路径 | kind=path 时必填 | 不可空 |
| label | string | kind=module 时必填 | 不可空 |
| reason | string | kind=unknown 时必填 | 不可空 |

### IntentPreview

- **分类与权威** 只读 DTO，Electron Main / ProposalManager + ProposalRepository。
- **来源** proposals.getPreview 读取已有版本，不运行模型。
- **可信语义** 正文和身份源于版本库；摘要与预览为其只读投影。
- **Renderer** 只读消费。
- **序列化与兼容** 新 route；缺接口不能由旧 UI 假设已接通。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| version | ProposalVersion | 必填 | 不可空 |
| summary | IntentSummary | 必填 | 不可空 |
| previewMarkdown | string \| null | 必填 | null 为没有可安全展示的静态说明 |

### CorrectionRequest / CorrectionReceipt

- **分类与权威** request，Electron Main / ProposalManager + ProposalRepository。
- **来源** 用户明确选择纠正，Main 确认接收。
- **可信语义** 输入不可信；ack 不是已生成版本或批准。
- **Renderer** 可提交 chatId, expected, category, text，以 Main 核验为准。
- **序列化与兼容** 新 route；版本、Runtime 与忙状态由 Main 检查。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| chatId | string | 必填 | 不可空 |
| expected | ProposalRef | 必填 | 不可空 |
| category | CorrectionCategory | 必填 | 不可空 |
| text | string，去首尾空白后 1–4000 字符 | 必填 | 不可空 |
| accepted | true | 仅成功回执必填 | 不可空；Renderer 不能作为请求提交 |

### CorrectionCategory

- **分类与权威** request，Electron Main / ProposalManager + ProposalRepository。
- **来源** Renderer 选项与 Main 白名单一致。
- **可信语义** 用户意图分类，不授权。
- **Renderer** 可提交 请求字段，以 Main 核验为准。
- **序列化与兼容** C01 v1 枚举；扩展须同步前后端。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| value | 'misunderstanding' \| 'goal-mismatch' \| 'missing-requirement' \| 'outcome-change' | 必填 | 不可空 |

### ProposalReviewState

- **分类与权威** 只读 DTO，Electron Main / ProposalManager + ProposalRepository。
- **来源** proposals.getReviewState 的无副作用查询。
- **可信语义** Main 当时的提示；Build 仍经实时准入。
- **Renderer** 只读消费。
- **序列化与兼容** 新增只读 route；不替代 review 生成历史初次捕获。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| governed | boolean | 必填 | 不可空；可能无最新版本仍受治理 |
| latest | {ref: ProposalRef, status: ProposalStatus, buildBlocker: BuildBlocker \| null} \| null | 必填 | null 为无最新版本；blocker null 为未发现方案级阻塞 |
| correctionMode | 'native-plan' \| 'switch-to-native' \| 'unavailable' | 必填 | 不可空 |
| versions | readonly ProposalVersionSummary[] | 可选 | 缺省为历史未提供；[] 为无已保存版本 |
| planPath | string \| null | 可选 | 缺省为 host 未提供；null 为 Main 没有可供显式审阅的当前计划路径 |

### ProposalVersionSummary

- **权威与来源** Main 读取已保存聚合。ref 保留该历史版本的原始 contentHash；status 表示该版本的历史状态，不授予当前 Build。
- **兼容** 只读加法投影；不写入历史，也不持有 approvalId。planPath 只在 Main 核实为本聊天的当前计划入口后给出，不能用于读取历史正文或作为批准。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ref | ProposalRef | 必填 | 不可空 |
| parentVersion | number \| null | 必填 | null 为初版 |
| createdAt | ISO UTC string | 必填 | 不可空 |
| status | ProposalStatus | 必填 | 不可空；历史状态与当前准入分开 |

### BuildBlocker

- **分类与权威** 只读 DTO，Electron Main / ProposalManager + ProposalRepository。
- **来源** Main 汇总的当前阻塞原因。
- **可信语义** 用户提示，不是批准或拒绝记录。
- **Renderer** 只读消费。
- **序列化与兼容** C01 v1，遇未知字段或未来值应退回未知状态。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| value | 'approval-required' \| 'approval-consumed' \| 'rejected' \| 'revoked' \| 'superseded' \| 'scope-changed' \| 'draft-changed' \| 'busy' \| 'unknown' | 必填 | 枚举不可空；由 latest.buildBlocker 容器用 null |

### ExecutionTask

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 受管 Build 的 TaskRepository v1 记录。
- **可信语义** Main 存储审计事实；历史记录无法重建活跃授权。
- **Renderer** 只读消费。
- **序列化与兼容** 不改 v1 持久化格式；只暴露任务投影。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| taskId / chatId | string | 必填 | 不可空 |
| projectId | string \| null | 必填 | null 为无项目 |
| proposal | ProposalBuildBinding | 必填 | 不可空，引用批准版本与 approvalId |
| runtimeId | RuntimeId | 必填 | 不可空 |
| runtimeType | 'native' \| 'acp' | 必填 | 不可空 |
| capabilitySnapshotId / capabilityFingerprint | string | 必填 | 不可空，创建时快照与配置指纹 |
| executionCapabilitySnapshotId / executionCapabilityFingerprint / runtimeSessionId | string \| null | 必填 | null 为尚无对应启动绑定 |
| workspace | TaskWorkspace \| null | 必填 | null 为尚未准备 |
| status | TaskStatus | 必填 | 不可空 |
| executionGeneration / revision | number 正整数 | 必填 | 不可空 |
| createdAt / updatedAt | ISO UTC string | 必填 | 不可空 |
| startedAt / completedAt | ISO UTC string \| null | 必填 | null 为未启动或未达终态 |
| cancellationReason / failureReason | string \| null | 必填 | null 为无记录原因 |
| history | readonly {status, at: ISO UTC string, generation: number, reason: string \| null}[] | 必填 | reason null 为无记录原因 |

### TaskWorkspace

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 经复核的 Main 任务目录身份和基准。
- **可信语义** 供 Main 验证，不接受 Renderer 指定为信任根。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| workspaceId / worktreePath / device / inode | string | 必填 | 不可空 |
| baseCommit | string \| null | 必填 | null 为无已知 Git 基准 |

### TaskStatus

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** TaskRepository 状态迁移。
- **可信语义** 宿主任务状态；不能推断进程树终止或预算。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| value | 'created' \| 'validating' \| 'queued' \| 'starting' \| 'running' \| 'cancelling' \| 'cancelled' \| 'completed' \| 'failed' \| 'interrupted' \| 'recovery_required' | 必填 | 不可空 |

### TaskSummary / TaskDetail

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** executionApi 对 TaskRepository 的查询投影。
- **可信语义** 可信记录投影，字段不是 Renderer 写入入口。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| summary.taskId / chatId | string | 必填 | 不可空 |
| summary.projectId | string \| null | 必填 | null 为无项目 |
| summary.proposalVersion | number 正整数 | 必填 | 不可空 |
| summary.runtimeId / status | RuntimeId / TaskStatus | 必填 | 不可空 |
| summary.progress | number \| null | 必填 | 当前 null，未提供进度百分比 |
| summary.createdAt / updatedAt | ISO UTC string | 必填 | 不可空 |
| summary.startedAt / completedAt | ISO UTC string \| null | 必填 | 未启动或未达终态 |
| summary.failureReason | string \| null | 必填 | 无原因可显示 |
| detail.proposalId / proposalContentHash / approvalId / capabilitySnapshotId | string | 详情必填 | 不可空；capabilitySnapshotId 是创建时快照 |
| detail.runtimeSessionId / workspaceId / worktreePath / baseCommit / cancellationReason | string \| null | 详情必填 | 无会话、目录、基准或原因的对应值 |
| detail.executionGeneration | number 正整数 | 详情必填 | 不可空 |

### ExecutionTaskSummaryView / ExecutionTaskDetailView

- **分类与权威** 只读 DTO，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 现有任务投影及项目/历史/恢复查询。
- **可信语义** UI 标签及历史证据可读，能力/恢复对象无授权。
- **Renderer** 只读消费。
- **序列化与兼容** 旧 ExecutionApi 应答可直接读；可选增强不改分页、返回封套或既有字段。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| TaskSummary / TaskDetail | 既有完整对应字段 | 必填 | 按现有 TaskSummary / TaskDetail |
| projectName / chatTitle / userGoal | string \| null | 可选 | null 为已读未找到；省略为旧 host 未提供 |
| failureCode | ExecutionFailureCode \| null | 可选 | 缺省为旧 host 未提供；null 为无失败原因可分类；UNKNOWN 为发生失败但无可靠分类 |
| proposalState | {boundApproval: confirmed\|unavailable, versionRelation: current\|superseded\|unknown, currentStateForBoundVersion: ProposalStatus \| null} \| null | 详情可选 | null 无法核对；嵌套状态 null 无版本状态证据 |
| executionCapabilitySnapshotId | CapabilitySnapshotReference \| null | 详情可选 | null 为尚无实际启动快照引用 |
| admissionCapability / executionCapability | CapabilityObservation \| null | 详情可选 | null 为缺对应可核验归档；关联 ID 保留在顶层 |
| recovery | RecoveryState \| null | 详情可选 | null 为已知无需恢复；省略为 host 未提供 |

Main 在 C03 通过受控映射发出 `PROPOSAL_CHANGED`、`RUNTIME_UNAVAILABLE`、`WORKSPACE_UNAVAILABLE`、`TERMINATION_UNCONFIRMED` 或 `UNKNOWN`。Renderer 用本地化文案，不解析旧 failureReason，也不暴露原始错误细节。此字段仅是展示投影。

### RecoveryState

- **分类与权威** 只读 DTO，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** Main 对任务终止和可操作路径的投影。
- **可信语义** 显示用；任何后续动作需单独权限验证。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| termination | 'confirmed' \| 'unconfirmed' \| 'unknown' | 必填 | 不可空 |
| actions | readonly (inspect-workspace\|review-proposal\|revise-proposal)[] | 必填 | 空表示无可用动作；没有 resume/retry |

### ProgressSnapshot

- **分类与权威** 只读 DTO，Renderer 显示投影。
- **来源** TaskSummary 的 status/startedAt/completedAt。
- **可信语义** 只派生阶段和耗时。
- **Renderer** 只读消费。
- **序列化与兼容** 非新 IPC。不得用 fixture 或 absence 推断百分比/ETA。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| status | TaskStatus | 必填 | 不可空 |
| startedAt / completedAt | ISO UTC string \| null | 必填 | 空时间表示阶段未知或尚未进入 |

### RuntimeId / CapabilitySnapshotReference

- **分类与权威** 复用，Electron Main / CapabilityRegistry。
- **来源** 既有 Runtime 枚举与快照 id。
- **可信语义** ID 不表示可用、权限或 live 结果。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| runtimeId | 'galaxy-native' \| 'opencode-acp' | 必填 | 不可空 |
| snapshotId | string | 必填 | 不可空；无引用在容器上为 null |

### CapabilitySnapshot

- **分类与权威** 复用，Electron Main / CapabilityRegistry。
- **来源** Main 观察、归档和受控配置证据。
- **可信语义** 有来源区分；协议报告只是声明。
- **Renderer** 只读消费。
- **序列化与兼容** Main 私有归档，不直接透传给 Renderer。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| runtimeId / runtimeType / profile / policyStatus | RuntimeId / native\|acp / managed\|restricted / baseline\|restricted | 必填 | 不可空 |
| capabilitySnapshotId / policyVersion / implementationVersion / configurationFingerprint | string | 必填 | 不可空 |
| observedAt | ISO UTC string | 必填 | 不可空 |
| fileReadCapability / fileWriteCapability / hostApprovalCapability / externalToolControl / eventReportingCapability / sessionResumeCapability / workspaceIsolationCapability | readonly CapabilityRoute[] | 必填 | 空数组表示未列出该组条目 |
| evidence | readonly CapabilityEvidence[] | 必填 | 空数组表示无证据条目 |
| hostConfiguration | HostConfiguration | 必填 | 嵌套 null 代表未观察 |
| protocolReport | ProtocolReport \| null | 必填 | null 为无协议报告 |

### CapabilityObservation / CapabilityRouteSummary

- **分类与权威** 只读 DTO，Electron Main / CapabilityRegistry。
- **来源** 归档或当前快照的白名单字段。
- **可信语义** 宿主观察，verification 必须来自记录而非 Renderer 提升。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| observation.observedAt | ISO UTC string | 必填 | 不可空 |
| observation.routes | readonly CapabilityRouteSummary[] | 必填 | 空没有该摘要中的被披露项 |
| route.route | string | 必填 | 不可空 |
| route.category | keyof CapabilityRoutes | 必填 | 不可空；来自 Registry 的七组键 |
| route.phase | CapabilityRoute['phase'] | 必填 | analysis / execution / both；来自该 route 记录 |
| route.classification | CapabilityClass | 必填 | 不可空 |
| route.executionOwner | ExecutionOwner | 必填 | 不可空 |
| route.enforcementAuthority | EnforcementAuthority | 必填 | 不可空 |
| route.availability | enabled \| disabled \| unknown | 必填 | 不可空 |
| route.enforcement | pre-operation \| runtime-policy \| post-observation \| none | 必填 | 不可空 |
| route.verification | Verification | 必填 | 不可空 |
| route.limitations | readonly string[] | 必填 | 空为无附加说明 |

### RuntimeStatus

- **分类与权威** 只读 DTO，Electron Main / CapabilityRegistry。
- **来源** execution.listRuntimes 的现有摘要加可选控件与当前快照摘要。
- **可信语义** 配置和实际证据分别解释；并非执行授权。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| runtimeId / policy | RuntimeId / managed\|restricted | 必填 | 不可空 |
| observedAt | ISO UTC string \| null | 必填 | null 为未观察到 |
| activeTaskCount | number 非负整数 | 必填 | 不可空 |
| controls | {modes: readonly AgentMode[], permissionModes: readonly PermissionMode[]} \| null | 可选 | null 为未知，空数组为已知无可用值 |
| currentCapability | {snapshotId: CapabilitySnapshotReference, routes: readonly CapabilityRouteSummary[]} \| null | 可选 | null 为无可核对的当前快照 |

### ExecutionEventDTO

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 任务事件日志；Main 记录三类来源。
- **可信语义** AgentActivity 是自述；宿主记录与工作区观察也只证明所记录部分。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| eventType / source / evidence | ExecutionEventOrigin 可判别联合 | 必填 | 不可空 |
| eventId / taskId | UUID string | 必填 | 不可空 |
| sequence | number 正整数 | 必填 | 不可空；在 task 内递增 |
| runtimeId | RuntimeId | 必填 | 不可空 |
| timestamp | ISO UTC string | 必填 | 不可空 |
| operation / status | string | 必填 | 不可空 |
| filePath / result | string \| null | 必填 | 无路径或结果信息 |
| metadata | Readonly<Record<string, string \| number \| boolean \| null>> | 必填 | 各值 null 为未知或无值 |

### EvidenceReference / WorkspaceChangeObservation

- **分类与权威** 只读 DTO，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 复用日志的 taskId/eventId 和 WorkspaceChangeEvent 分支。
- **可信语义** 证据引用及宿主观察，不属于执行令牌。
- **Renderer** 只读消费。
- **序列化与兼容** 没有新增 IPC；只读对照 DTO 留给后续 S1。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| reference.taskId / eventId | UUID string | 必填 | 不可空 |
| observation | ExecutionEventDTO 中 eventType=WorkspaceChangeEvent | 必填 | 嵌套语义同事件 DTO |

### TaskWorkspaceReview

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** reviewWorkspace 按任务目录身份和基准返回。
- **可信语义** 宿主 Git Diff 观察，不代表完整工作区覆盖。
- **Renderer** 只读消费。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| worktreePath | string | 必填 | 不可空 |
| baseCommit | string \| null | 必填 | 无可核对 Git 基准 |
| isRepo | boolean | 必填 | 不可空 |
| diffs | FileDiff[] | 必填 | 空为该次 Git Diff 无已跟踪差异 |

### PageQuery / TaskListQuery / ExecutionPage

- **分类与权威** 复用，Electron Main / ExecutionGovernance + ExecutionTaskRepository。
- **来源** 现有 execution list 查询与页封套。
- **可信语义** 查询输入未信任；响应是当时的持久化读取。
- **Renderer** 可提交 cursor, limit, projectId, chatId，以 Main 核验为准。
- **序列化与兼容** 保持既有结构与语义；只做兼容新增。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| cursor | UUID string | 可选 | 省略为首批；不接受显式 null |
| limit | integer 1..100 | 可选 | 默认 30 |
| projectId / chatId | string 1..200 | 任务查询可选 | 省略为不按此字段过滤；不接受显式 null |
| items | T[] | 响应必填 | 空为该页无匹配 |
| nextCursor | UUID string \| null | 响应必填 | null 为该次响应无更多页 |

### ExecutionResult / C01Result

- **分类与权威** 只读 DTO，Electron Main。
- **来源** execution API 及三个后续 proposals 路由。
- **可信语义** Main 结果；推荐对传输错误另作脱敏。
- **Renderer** 只读消费。
- **序列化与兼容** 旧 proposal 路由抛错语义保留；C01Result 仅用于三个新增路由。

| 字段 | 类型 | 传输 | 空值/未提供语义 |
| --- | --- | --- | --- |
| ok | true \| false | 必填 | 不可空 |
| data | T | ok=true 时必填 | 按方法响应类型 |
| error.code | INVALID_ARGUMENT \| NOT_FOUND \| CONFLICT \| UNAVAILABLE，C01 新 route 另有 STALE_PROPOSAL \| BUSY \| RUNTIME_UNSUPPORTED | ok=false 时必填 | 不可空 |
| error.message | string | ok=false 时必填 | 不可空 |

[结构化契约与样例](B7_C01_CONTRACT.json) · [IPC 参考](B7_C01_IPC_REFERENCE.md) · [文件边界](B7_C01_AGENT_BOUNDARIES.md)
