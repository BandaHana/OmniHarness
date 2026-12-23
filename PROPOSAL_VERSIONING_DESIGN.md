# OmniHarness B3 Proposal Versioning

日期 2026-12-23。基线为已验收 B2 提交 `7fe27ee`。B3 复用现有 Plan artifact、PlanReview、ChatManager、Session、Turn、Electron IPC、Store JSON 与既有 Runtime。

## 1. 源码现状与接入点

| 原版实现 | B3 实施 |
|---|---|
| `main/tools/index.ts` 的 artifactOnly / PLAN_FILE，Plan 修改同一 `~/.galaxy/<chatId>/artifacts/plan.md` | 保留该文件作为可变草稿；成功写出 Plan（或 Ask 修改计划）时由 Main 冻结完整版本 |
| `main/agent/manager.ts` runTurn 的 Plan 完成卡片 | 先持久化 ProposalVersion，再生成原有卡片，保存失败显示错误 |
| `renderer/components/PlanReview.tsx` 与 SidePanel 的 BuildButton | 两个入口共用版本审阅、历史、差异、批准、拒绝、撤销和 Build |
| `renderer/lib/plan.ts` buildPlan 原来重新读取文件、把正文交给 chats.send | 发送 ProposalRef 与 approvalId，正文由 Main 取已批准版本生成 |
| `main/agent/manager.ts` send / runTurn、排队和事件入口 | 拒绝裸 plan 路径，入队前及真实引擎启动前验证。未关联方案的普通 Native 对话保持原版入口 |
| `main/store.ts` 聊天异步 flush 与 `util.ts` writeJsonAtomic | 方案和审批单独聚合，串行原子持久化；修正临时文件名在并发写入时的冲突风险 |

原版 Build 不存在方案级审批。B3 的批准记录与 Galaxy 原有工具级 approval.ts/gate 并存。B2 Restricted ACP 的直接写拒绝、受限读取、白名单及 Worktree 校验保持生效。

## 2. 数据模型及核心类关系

```mermaid
classDiagram
    class IntentProposal {
      proposalId
      projectId
      chatId
      createdAt
      latestVersion
      status
    }
    class ProposalVersion {
      version
      content
      contentHash
      parentVersion
      createdAt
      createdByRuntime
      taskContext
    }
    class ApprovalRecord {
      approvalId
      proposalId
      proposalVersion
      contentHash
      decision
      status
      approvalScope
    }
    class ProposalRepository {
      transaction()
      get()
    }
    class ProposalManager {
      review()
      beginRevision()
      capturePlan()
      decide()
      getVersion()
      compare()
      withApproved()
    }
    class ProposalBuildBinding {
      proposalId
      version
      contentHash
      approvalId
      approvalScope
      executionWorktreeId
    }
    IntentProposal "1" *-- "1..*" ProposalVersion
    ProposalVersion "1" <-- "0..*" ApprovalRecord
    ProposalManager --> ProposalRepository
    ProposalRepository --> IntentProposal
    ProposalManager --> ProposalBuildBinding
    ApprovalRecord <-- ProposalBuildBinding
```

本阶段以聊天作为用户目标集合的稳定标识，一条聊天持有一个 proposalId，并在其内创建递增版本。新的独立用户目标可以新建聊天。实际实现类型定义于 `src/shared/proposals.ts`。Plan 生成来源保存为 galaxy-native，用户修改并审阅的草稿为 user，旧聊天初次导入为 legacy。

方案正文 content 为完整 Markdown（包含 front matter），不是摘要或 Diff。内容规范化只把 CRLF/CR 变为 LF，保留 Unicode、空格、BOM 和尾换行。以 UTF-8 字节计算 SHA-256；读取时检查所有历史版本内容、版本号、父版本以及审批关联。

taskContext 保存来源用户消息 ID 和用户目标，以便后续任务治理追溯。批准所审阅的正文以完整 Markdown 为准，结构化 Intent Preview 及 scope 的文件级范围待后续实现。

## 3. 方案生命周期

```mermaid
flowchart TD
  P[Native Plan writes draft] --> V[Main captures complete v1]
  L[Legacy plan open / saved manual draft review] --> V
  V --> R[Awaiting approval]
  R -->|Approve exact ref| A[Approved]
  R -->|Reject| X[Rejected]
  A -->|Revoke| D[Revoked]
  A -->|Start Build| B[Validate approval and frozen hash]
  B --> E[Run immutable version]
  A -->|Revision starts| D
  X --> N[New full revision]
  D --> N
  E --> N
  R --> N
  N --> S[Append v2 and supersede old approval]
  S --> R
```

Plan 修订开始即撤销已有有效批准，避免失败或取消的修订继续自动使用旧批准。成功 Plan/Ask 修改计划时保存新完整版本，父版本为前一版本。人工保存草稿在下一次 Main 审阅时，若正文变化则形成新版本；连续打开相同草稿不重复创建版本。正在运行的 Build 中审阅新草稿也会形成新版本并取消旧授权，Plan/Ask 生成过程中暂缓捕获中间草稿。旧计划首次显式审阅可导入 v1，但需明确审批。被拒绝版本要求新版本；撤销后允许用户再次明确批准同一内容，生成新的 approvalId。

## 4. UI 与执行绑定

复用现有 PlanReview 卡片和文件 tab 的 BuildButton。审阅框显示当前版本、完整快照、SHA-256、历史版本选择、逐行差异、审批状态以及对应 Runtime。只有当前有效批准可以点击 Build vN。运行中可撤销批准。历史 Build 消息显示当时 version，正文来自已批准快照；打开原文件仍进入可变草稿。

真实引擎启动时 `Turn.proposalBinding` 和 `UserItem.proposal` 记录 proposalId/version/contentHash/approvalId/approvalScope 与实际 worktree ID，供 B4 的 ExecutionTask 使用。运行中版本不会替换为其他内容。批准撤销后当前 Native 受控工具入口拒绝新的操作，当前 turn 和子 Agent 收到取消。既有开始的操作和外部进程可能继续产生副作用，完整的逐操作范围和任务代次治理留待 B4/B5。

## 5. 兼容策略

- 原版未关联 plan 的普通请求、文件管理、Terminal、Git 和既有 Native 工具审批继续使用原入口。
- 任意带裸 plan 路径的 Build 拒绝；历史聊天从现存 plan.md 中显式导入并经过新审批。
- 已存在 proposal 或同聊天 plan.md 的聊天进入受保护流程，使用 Native Plan/Ask 作修订/研究，实际执行使用明确批准的 Build。无版本引用的普通执行、自动 Event 续跑不取得方案批准。其他独立目标新建聊天。
- Fork/Side Chat 若继承有方案的上下文，需要建立自己的 Proposal，并再次批准。主进程设置 requiresOwnProposal 标记，侧边聊天同时检查父聊天的实际方案状态，复制历史无权继承旧授权。
- 首发执行 Runtime 为 Galaxy Native 或 OpenCode Restricted ACP。OpenCode 仍要求实际 Worktree，Ask/Plan/Multitask 模式继续拒绝。切换 Runtime 或工作区策略需重新批准当前版本。
- 同一 OS 用户下的外部进程不受方案哈希的物理隔离约束，方案记录损坏在读取时阻断执行；哈希验证属于数据完整性检查。

## 6. 文件清单

新增（11 个）

- PROPOSAL_VERSIONING_DESIGN.md
- APPROVAL_LIFECYCLE.md
- PROPOSAL_STORAGE_SCHEMA.md
- B3_TEST_REPORT.md
- galaxy-code/src/shared/proposals.ts
- galaxy-code/src/main/omniharness/collaboration/planDraft.ts
- galaxy-code/src/main/omniharness/collaboration/proposalModel.ts
- galaxy-code/src/main/omniharness/collaboration/proposalRepository.ts
- galaxy-code/src/main/omniharness/collaboration/proposalManager.ts
- galaxy-code/tests/main/omniharness/proposalManager.test.ts
- galaxy-code/tests/main/omniharness/proposalIntegration.test.ts

修改（20 个）

- OMNIHARNESS_ARCHITECTURE.md、TECHNICAL_DECISIONS.md、ROADMAP.md、README.md、audit/README.md、audit/launch-audit.cjs
- galaxy-code/src/main/agent/manager.ts、session.ts
- galaxy-code/src/main/engines/native.ts
- galaxy-code/src/main/ipc.ts、util.ts
- galaxy-code/src/main/tools/index.ts、types.ts
- galaxy-code/src/preload/index.ts
- galaxy-code/src/shared/api.ts、types.ts
- galaxy-code/src/renderer/src/components/Composer.tsx、PlanReview.tsx、timeline/Timeline.tsx
- galaxy-code/src/renderer/src/lib/plan.ts

持久化详见 [PROPOSAL_STORAGE_SCHEMA.md](PROPOSAL_STORAGE_SCHEMA.md)，审批调用链见 [APPROVAL_LIFECYCLE.md](APPROVAL_LIFECYCLE.md)，测试见 [B3_TEST_REPORT.md](B3_TEST_REPORT.md)。
