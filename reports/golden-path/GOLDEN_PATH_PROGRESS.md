# OmniHarness Golden Path v1.0 真实进度与 B7 Batch 1 审查报告

**审查日期**：`2026-12-25`  
**审查分支**：`agent-b-golden-path-establishment`（基于 `integration/phase-b7-3-scope-reduction` 提交 `c49fadebfa74e8f3a170737c6fb6e406bce9f3c0`）  
**总体结论**：`not_accepted`（**不满足** `omniharness-golden-path-v1.0` 打标条件）

---

## 1. 执行摘要（B7 Batch 1 真实状态）

- **`B7 Batch 1` 编码完成度为 `0 / 6`**：`B7-C02`、`B7-C03`、`B7-U01`、`B7-U02`、`B7-U03`、`B7-I01` 均**尚未开始实施**。
- **最新生产代码提交**：`7b82b716957c6a1414732bd3cbba80dabf9d332c`（`agent-a-b7-c01-contract`），该提交仅包含 C01 v1.1 共享类型声明（`galaxy-code/src/shared/b7C01.ts`）与契约测试（`tests/shared/b7C01Contract.test.ts`），**未注册任何新 IPC route**，也**未修改任何生产运行时行为**。
- **代码一致性核对**：`git diff b74f20d c49fade -- galaxy-code/ audit/` 为空，说明 B7.3（`0c8f80b` / `c49fade`）仅更新了范围决策文档，未产生业务代码变更。
- **契约签收状态**：Antigravity 上一次审阅（`agent-b-b7-c01-review` / `a32b49e`）针对的是 C01 v1.0（`95497ac`），**尚未对 C01 v1.1（`7b82b71`）完成第二轮签收**。
- **主分支状态**：`main` 仍停留在 `13507b650e883a4e349ec1f131ec8c3b71dfa446`（B4/B5 之前），保留用户本地 `AGENTS.md` 修改，未合并 B4–B7.3。
- **Baseline Tag 状态**：`git tag -l` 为空，**未创建** `omniharness-golden-path-v1.0`。

---

## 2. 针对 Section 7 六个问题的直接回答

### 1）Golden Path 哪些步骤已经实现？

- **基础/核心后端已实现（3 步：Step 1 基础聊天、Step 6 审批校验核心、Step 7 受管 Build 核心）**：
  - **Step 1（User Intent，基础部分）**：`Composer` 与 `chats.create` / `chats.send` 可用，`ChatManager.guardOrdinaryTurn()` 已能拦截受治理聊天上的普通发送。
  - **Step 6（Independent Approval，核心逻辑）**：`ProposalManager.decide()` 与 `withApproved()` 已绑定 `proposalId`、`version`、`contentHash`、`approvalId` 与 `ApprovalScope`，拒绝旧版本/旧哈希/未批准/已撤销或范围不匹配的请求。
  - **Step 7（Governed Build，核心逻辑）**：`ChatManager.send` → `withApproved()` → `CapabilityRegistry` → `ExecutionGovernance` 完整验证并创建受管 `ExecutionTask`。
- **部分实现（3 步：Step 2、Step 5、Step 8）**：
  - **Step 2（Proposal v1）**：Main `ProposalManager.capturePlan()` 已冻结不可变 v1 与 SHA-256；但缺少 C01 六标题 Prompt 约束与真实 Native 生成验证。
  - **Step 5（Proposal v2）**：Main 已支持不可变追加 v2、保留 v1、作废旧批准，并接通旧版数字 `proposals.compare`；但缺少精确引用 `compareRefs` 与 SidePanel 对比 UI。
  - **Step 8（Execution Monitor）**：7 个基础 `execution.*` IPC 已接通并渲染三层证据、任务绑定 Git Diff 与幂等取消；但缺少活跃轮询、真实能力/方案实时状态投影、人类可读标签、时间线映射修复与可操作 Recovery 按钮。
- **端到端完整达到 Golden Path v1.0 标准**：**0 / 8 步**。

### 2）哪些步骤只有接口或 Fixture？

- **Step 3（Intent Preview）—— 仅契约类型**：`IntentSummary`、`IntentPreview`、`ExpectedFile`、`ProposalReviewState`、`C01ProposalApi.getPreview` / `getReviewState` 仅存在于 `galaxy-code/src/shared/b7C01.ts` 和契约测试中，未接入 Main/Preload/Renderer；现有 `PlanReview.tsx` 仍只是 `480px × 38vh` 原始 Markdown `<pre>` 弹层（带 YAML frontmatter）。
- **Step 4（User Correction）—— 仅契约类型 + 存储层作废逻辑**：`CorrectionCategory`、`CorrectionRequest`、`CorrectionReceipt`、`C01ProposalApi.revise` 仅存在于 `b7C01.ts` 和契约测试中；`PlanReview.tsx` 在 Reject 后仅显示静态提示文字，没有 4 类纠错表单或误解复述说明。
- **Step 5（`compareRefs` 子项）与 Step 8（C03 增强字段）**：`proposals.compareRefs`、`ExecutionTaskSummaryView` / `ExecutionTaskDetailView` 增强字段（`projectName`、`chatTitle`、`userGoal`、`failureCode`、`proposalState`、`admissionCapability`、`executionCapability`、`recovery`）均仅在 `b7C01.ts` 中冻结。

### 3）哪些步骤已连接真实 IPC？

- **已完整连接当前步骤核心 IPC（3 步）**：
  - Step 1：`chats.create`、`chats.send`
  - Step 6：`proposals.review`、`proposals.decide`（注：无副作用只读 `proposals.getReviewState` 仍待接线）
  - Step 7：`chats.send`（携带 `proposal` 引用进入 Main 准入）
- **部分连接真实 IPC（3 步）**：
  - Step 2：`chats.send`、`proposals.review`
  - Step 5：仅旧数字版 `proposals.compare` 已接线；精确引用 `proposals.compareRefs` 未接线
  - Step 8：`execution.listRuntimes`、`execution.listTasks`、`execution.getTask`、`execution.listEvents`、`execution.reviewWorkspace`、`execution.resolveWorkspaceFile`、`execution.cancelTask` 全部已接线；但 `adapter.ts` 的 `listRuntimes()` 硬编码 `capabilitySnapshot: null` 与 Native `unverified`，`getProposalStatus()` 恒返回 `null`
- **未连接 Golden Path 目标 IPC（2 步）**：
  - Step 3：`proposals.getReviewState`、`proposals.getPreview` 均未注册
  - Step 4：`proposals.revise` 未注册

### 4）哪些步骤已经通过 Electron 验收？

- **真实 Native Runtime Electron 端到端验收**：**0 / 8 步（`not_run`）**。
- **隔离 Electron + 本地合成模型流 / 预置持久化探针（非真实 Native）**：
  - **Step 6（部分，仅 v1 脚本调用）**：`launch-execution-ui-audit.cjs` 通过真实 `proposals.review` / `decide` 完成 v1 批准，但未覆盖 UI 交互与 v2 独立批准。
  - **Step 7（合成模型流）**：`launch-execution-ui-audit.cjs` 在 Electron 内通过真实 Main 准入创建 2 个受管 `ExecutionTask`。
  - **Step 8（核心功能，合成流 + 预置恢复探针）**：`launch-execution-ui-audit.cjs` 验证任务列表/详情、分页（首页 30 + 下一页）、三层证据、跨聊天打开任务 A 的 Git Diff 与文件、幂等取消及 IPC 失败不回退 Fixture；`launch-execution-audit.cjs` 使用预置记录验证启动 `recovery_required` 与终态取消幂等。

### 5）哪些步骤仍然缺失？

1. **Step 1**：首轮后的清晰规划入口；清理受治理聊天上会报错的 `Continue`、`Ask the agent to resolve`、`Fix with Agent` 快捷入口。
2. **Step 2**：`planMode()` 的六标题结构化输出约束；真实 Native Runtime 生成 v1 实测。
3. **Step 3**：Main 只读投影 `getReviewState` / `getPreview` 注册；正式 `SidePanel` + `Markdown.tsx` 六项 Intent Preview 界面。
4. **Step 4**：Main `proposals.revise` 注册；4 类纠错交互表单与 `STALE_PROPOSAL` 草稿保留；Agent 输出并展示 `previousMisunderstanding`。
5. **Step 5**：Main `proposals.compareRefs` 注册；正式 `SidePanel` 相邻 `v1 → v2` 精确对比与请求代次隔离；完整 v1→纠错→v2 Electron 验证。
6. **Step 6**：区分 `approval-consumed` 与 `scope-changed` 等 `BuildBlocker` 文案；v2 独立批准与拒绝旧 v1 批准的 Electron 端到端验证。
7. **Step 7**：真实 Native Runtime Build 端到端验证。
8. **Step 8**：活跃任务有界自动轮询；C03 增强字段投影（项目名/标题/目标/失败码/能力快照/方案实时状态/恢复状态）；`task.lifecycle` 与 `tool.Read` 映射修复；可操作 Recovery UI 按钮；真实中断重启恢复 E2E 场景。

### 6）当前距离 Golden Path v1.0 还差什么？

1. **前置门禁**：Antigravity 完成 C01 v1.1（`7b82b71`）第二轮签收 + 用户批准启动 Batch 1。
2. **Core（Codex）**：`B7-C02`（纠错/六标题 Prompt/`proposals.revise`/`compareRefs`/`getPreview`）与 `B7-C03`（`getReviewState`/只读增强投影、能力快照、方案实时状态、脱敏 `failureCode`、`recovery`）。
3. **UI（Antigravity）**：`B7-U01`（正式 SidePanel Intent Preview + 4 类纠错 + `v1 → v2` 对比 + 独立批准）、`B7-U02`（治理快捷入口修复与 Restricted 选择边界）、`B7-U03`（Monitor 活跃轮询、真实状态/能力投影、标签修复、Recovery 操作入口）。
4. **集成与真实端到端验收（`B7-I01` + Native Live 验收）**：自动化 Golden Path E2E（含可重复 Cancel / Recovery 场景）、授权后的真实 Native Runtime（指定 Provider/模型/预算）端到端演示、12 项证据归档与关键截图。
5. **基线锁定**：全部通过后才创建 Git Tag `omniharness-golden-path-v1.0`。

---

## 3. 8 步全景状态表

| 步骤 | 代码实现 | 仅接口 / Fixture 部分 | 真实 IPC | Electron 合成流 / 探针 | Electron 真实 Native | 关键缺口 |
| --- | --- | --- | --- | --- | --- | --- |
| **Step 1** User Intent | 基础已实现 | 无 | 已接线 | 未单独覆盖 | `not_run` | 治理聊天快捷入口报错、首轮后入口 |
| **Step 2** Proposal v1 | 部分实现 | 无 | 部分接线 | 未覆盖 | `not_run` | 六标题 Prompt 约束、真实生成验证 |
| **Step 3** Intent Preview | 仅契约 | `getReviewState`、`getPreview`、`IntentPreview` | 未接线 | `not_run` | `not_run` | Main 只读路由、SidePanel `Markdown.tsx` 预览 |
| **Step 4** User Correction | 仅契约 | `revise`、`CorrectionRequest`、4 类枚举 | 未接线 | `not_run` | `not_run` | `revise` 路由、4 类纠错 UI、误解复述 |
| **Step 5** Proposal v2 | 部分实现 | `compareRefs`、`ProposalComparisonRequest` | 仅旧数字版 | `not_run` | `not_run` | `compareRefs` 路由、SidePanel 对比 UI |
| **Step 6** Independent Approval | 核心已实现 | `BuildBlocker` 细分投影 | 核心已接线 | 部分通过（v1 脚本） | `not_run` | 消费/变更提示误报、v2 独立批准 E2E |
| **Step 7** Governed Build | 核心已实现 | 无 | 已接线 | 通过（合成流） | `not_run` | 真实 Native 执行、v2 Build E2E |
| **Step 8** Execution Monitor | 部分实现 | C03 增强 DTO 字段 | 基础 7 路由已接线 | 部分通过（缺实时轮询/恢复 CTA） | `not_run` | 活跃轮询、真实状态/能力/目标投影、映射修复、Recovery UI |

---

## 4. 2026-12-25 实测验证结果

所有测试均在代码与 `c49fade` 完全一致的 `worktrees/agent-a-b7-c01-contract/galaxy-code` 上实际执行：

| 检查项 | 执行环境 / 类型 | 结果 | 详情 |
| --- | --- | --- | --- |
| `npm run typecheck` | macOS（沙箱内） | **passed** | exit 0 |
| `npm test` | macOS（沙箱内） | **failed (env)** | 19/22 文件、180/183 用例通过；3 项失败均由沙箱禁止本地回环 `connect EPERM 127.0.0.1` 引起（`restrictedBridge.test.ts`、`engineObservation.test.ts`、`proposalIntegration.test.ts`） |
| `npm test` | macOS 正常宿主（无沙箱） | **passed** | **22/22 文件、183/183 用例全部通过**，耗时 `8.56s` |
| `audit/launch-execution-audit.cjs` | Electron `41.10.7`（预置持久化探针） | **passed** | `{"listed":true,"recovered":true,"historical":true,"paginated":true,"terminal":true,"error":true}` |
| `audit/launch-execution-ui-audit.cjs` | Electron `41.10.7`（本地合成模型流） | **passed** | 创建 2 个受管任务，验证三层证据、分页 30+下一页、任务绑定 Diff、文件解析、Restricted 策略、幂等取消、IPC 报错无 Fixture 回退 |
| Live Native Runtime | 真实 LLM Provider | **not_run** | 尚未确认 Provider、模型、预算与辅助请求授权 |
| Live OpenCode Restricted ACP | 真实二进制 | **not_run** | 超出 Golden Path v1.0 Native 基线；常规路径未检出 `opencode` |

---

## 5. 关键阻塞、风险与剩余时间估算

### 关键阻塞

1. C01 v1.1（`7b82b71`）待 Antigravity 第二轮签收及用户批准启动 Batch 1。
2. 4 条 C01 新 IPC（`getReviewState`、`getPreview`、`revise`、`compareRefs`）尚未注册。
3. C03 增强只读投影尚未实现，真实 Monitor 丢失能力快照与方案实时状态。
4. SidePanel Intent Preview、4 类纠错 UI、精确版本对比 UI、治理入口清理、Monitor 活跃轮询与可操作 Recovery UI 均缺失。
5. 真实 Native Runtime 验收所需的 Provider / 模型 / 费用上限 / 隔离演示项目尚未确认。

### 保留风险与安全限制

- CORE-01 路径创建/删除 TOCTOU 竞态仍开放。
- Native 多文件 Patch 在 I/O 失败或中途取消时可能部分应用。
- 任务 Git Diff 仅展示已跟踪文件，未跟踪文件仅在工作区检查点事件呈现。

### 预计剩余开发时间（仅 Golden Path v1.0 范围）

| 工作包 | 预计人日 |
| --- | ---: |
| Core（`B7-C02`、`B7-C03`，含 IPC 与单测/集成测试） | **3 – 4.5 人日** |
| UI（`B7-U01`、`B7-U02`、`B7-U03`，含 Renderer 测试） | **3.5 – 5 人日** |
| 集成与验收（`B7-I01` + 自动化 Golden Path E2E + 真实 Native 12 项演示与截图） | **1.5 – 2.5 人日** |
| **合计** | **8 – 12 人日**（双 Agent 并行约 **5 – 7 个工作日**） |

> 注：以上估算不含 Batch 2（Shared Project Memory MVP、Scope Deviation、Cross-Runtime Handoff）、OpenCode ACP 真实验收、粗略 ETA 与高级视觉预览；以复用 Galaxy Code 现有 `Markdown.tsx`、`SidePanel.tsx`、`ProposalManager`、`ExecutionGovernance` 为前提。

---

## 6. 下一步最小实现任务（待用户批准后启动）

1. **前置确认**：Antigravity 正式签收 C01 v1.1 提交 `7b82b716957c6a1414732bd3cbba80dabf9d332c`；用户确认 Native 验收所用的 Provider / 模型 / 预算上限。
2. **第一条可演示垂直切片（最小闭环）**：
   - **Codex**：`B7-C02` — 注册 `proposals.getReviewState`、`proposals.getPreview`、`proposals.revise`、`proposals.compareRefs`，更新 `planMode()` 六标题与误解复述约束，补齐测试。
   - **Antigravity**：`B7-U01` — 在正式 `SidePanel` 接入 `Markdown.tsx` 六项 Intent Preview、4 类纠错表单、`v1 → v2` 精确对比与独立批准交互（先以 C01 v1.1 契约/fixture 并行推进，待 `B7-C02` 合入后切真 IPC）。
3. **闭环收尾**：`B7-C03` + `B7-U02` + `B7-U03` → `B7-I01` 真实 Native Electron 12 项验收 → 通过后才创建 `omniharness-golden-path-v1.0`。
