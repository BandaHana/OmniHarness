# OmniHarness B6.1 — 产品审查优先级深化报告（Product Audit Prioritization）

**角色**：Agent B — Product Lead  
**阶段**：B6.1-PRODUCT-PRIORITY  
**分支**：`agent-b-b6-product-priority`（基线 `agent-b-b6-product-audit` @ `88ea6ce`）  
**日期**：2026-12-24  
**状态**：`completed`（仅产品优先级深化与文档交付，未开发 UI、未修改生产代码、未调用真实 API）

---

## 1. 深度整合摘要（20 项原始问题 → 11 项高内聚开发条目）

通过对 `B6_PRODUCT_AUDIT.md` / `B6_PRODUCT_AUDIT.json` 中的 20 项原始问题（`GAP-01`–`GAP-20`）进行去重合并、核心价值判断与依赖分析，将分散的修补点收敛为 **3 个清晰批次、11 项高内聚交付条目**（覆盖率 100%，无遗漏）。

| 新条目 ID | 批次 | 合并的原始 GAP | 体验分级 | 合并理由 |
|---|---|---|---|---|
| **B1-1** | Batch 1 | `GAP-02`, `GAP-13`, `GAP-16`（默认协作策略提示部分） | `core_experience` | 意图分流、双层方案预览、“指出误解→完整重生成”、任意两版本对比属于同一条方案对齐闭环，拆散开发会导致反复重构 `PlanReview` 与 `ProposalVersion` |
| **B1-2** | Batch 1 | `GAP-18`（**轻量提前**） | `core_experience` | 响应用户明确核心偏好（“根据任务类型自动决定是否生成预览”）。不另建重型预览引擎，直接复用 Galaxy 现有 `VisualView.tsx` 与 `Markdown.tsx`（Mermaid），以低成本纳入 Batch 1 |
| **B1-3** | Batch 1 | `GAP-01`, `GAP-05`, `GAP-12` | `core_experience` | 三者本质都是“受治理流程中的死胡同与错误失真”：快捷入口报错、已消耗审批误报、恢复无 CTA、根因错误被泛化、原始 `galaxy:invoke` 报错泄露 |
| **B1-4** | Batch 1 | `GAP-03`（IPC 透传部分）, `GAP-06` | `core_experience` | 同属 Execution Monitor 实时数据契约缺口：活跃任务不自动刷新、任务缺目标/项目名、IPC 丢弃能力快照与实时方案状态 |
| **B2-1** | Batch 2 | `GAP-08` | `core_experience` | 独立的核心差异化能力：按项目隔离记忆、来源与陈旧规则、Restricted ACP 只读投影，避免全局 `MEMORY.md` 串味 |
| **B2-2** | Batch 2 | `GAP-04`, `GAP-03`（UI 能力展示部分）, `GAP-17`（5 行并排对比矩阵） | `core_experience` | 集中解决多 Runtime 选择与权限边界的诚实呈现：分离订阅与运行时、ACP 禁用不支持模式、只读权限说明与并排对比表 |
| **B2-3** | Batch 2 | `GAP-07` | `core_experience` | 解决受治理 Build 静默丢弃 `replay` 的问题，提供可预览编辑的结构化跨 Runtime 交接简报（旧授权不继承） |
| **B2-4** | Batch 2 | `GAP-11` | `core_experience` | 跨对话/跨项目查找历史任务与方案上下文，与共享项目记忆互补，完善“历史可检索”体验 |
| **B3-1** | Batch 3 | `GAP-09`, `GAP-10` | `core_experience` | 统一执行透明性与证据语义：修复时间线 `task.lifecycle` / `tool.Read` 映射折叠 Bug、去术语化、主聊天补证据来源徽章、解决 tracked/untracked 矛盾及范围偏离提示 |
| **B3-2** | Batch 3 | `GAP-14`, `GAP-15`, `GAP-17`（空状态 CTA 部分） | `visual_polish` | 纯视觉层级、浅色对比度、分栏断点、YAML frontmatter 剥离、空占位折叠与空状态引导；不阻塞 Batch 1/2 核心闭环 |
| **B3-3** | Batch 3 | `GAP-16`（完整 Settings UI）, `GAP-19`, `GAP-20` | `visual_polish` | 增强性体验打磨：完整协作偏好设置页、侧边栏后台状态徽章、并发重叠提醒与基于真实样本的保守 ETA |

> **关键调整说明**：原 B6 审查将 `GAP-18`（自适应视觉预览）列为 P3，原因是担心另建渲染器工程量过大。本次从 **Product Lead** 视角结合用户核心偏好（“根据任务类型自动决定是否生成预览”）重新评估后，明确通过 **复用 Galaxy Code 现有 `VisualView.tsx` + `Markdown.tsx`（Mermaid）** 实现轻量版 **B1-2** 并提前至 Batch 1，既兑现核心体验又不引入新架构。

---

## 2. 核心体验 vs 纯视觉优化分类

| 分类 | 包含条目 | 涉及原始 GAP 数 | 排期原则 |
|---|---|---:|---|
| **真正影响核心体验（Core Experience）** | `B1-1`, `B1-2`, `B1-3`, `B1-4`, `B2-1`, `B2-2`, `B2-3`, `B2-4`, `B3-1` | 15 | 优先投入资源，保证 `Understand → Align → Execute → Verify → Remember` 完整闭环与边界诚实性 |
| **视觉与人体工学优化（Visual / Ergonomic Polish）** | `B3-2`, `B3-3` | 5 | 严禁因此延期 Batch 1 与 Batch 2；极小顺手修复（如 `Timeline.tsx:planBody()` 剥离 YAML frontmatter）可在改动相关文件时一并带上 |

---

## 3. 与用户七项核心交互偏好的对齐矩阵

| 用户核心交互偏好 | 对应开发条目 | 交付批次 | 如何落地 |
|---|---|---|---|
| 1. Agent 是技术合作者，不是单纯执行器 | `B1-1`, `B3-3` | Batch 1 / 3 | 默认采用通俗+技术双层协作提示，识别歧义并主动确认；Batch 3 开放完整偏好配置 |
| 2. 复杂任务先讨论 | `B1-1` | Batch 1 | 轻量 L1/L2/L3 复杂度分流，复杂任务自动进入方案讨论与澄清，不直接盲写代码 |
| 3. 执行前展示完整方案 | `B1-1`, `B1-4` | Batch 1 | 在全高 SidePanel 展示结构化完整方案并绑定实时方案状态与 `userGoal` |
| 4. 用户纠正后重新理解并展示完整修改方案 | `B1-1`, `B1-3` | Batch 1 | `Correct Misunderstanding` 引导 Agent 复述误解、说明修正意图、生成完整 `v(N+1)` 并支持任意版本对比 |
| 5. 根据任务类型自动决定是否生成预览 | `B1-2` | Batch 1 | UI 任务复用 `VisualView.tsx`、流程/架构用 Mermaid、重构列文件变更摘要、简单改动跳过预览 |
| 6. 执行过程透明 | `B1-4`, `B2-2`, `B3-1` | Batch 1 / 2 / 3 | 实时任务刷新、可读任务标识、如实展示 Runtime 边界、跨视图证据来源一致与范围偏离告警 |
| 7. 多个 Runtime 可以共享项目上下文 | `B2-1`, `B2-3`, `B2-4` | Batch 2 | 项目隔离记忆（含 ACP 只读投影）、结构化跨 Runtime 交接简报、跨对话任务检索 |

---

## 4. 功能依赖关系图

```mermaid
flowchart LR
  subgraph Ext["外部协调前置（与 Codex / 架构对齐）"]
    EA["Codex B6 技术整合\n(Runtime Readiness & 能力快照契约)"]
    EP["ProposalVersion 权威归属决策\n(TS B3 扩展 vs Python Core P1)"]
  end

  subgraph B1["Batch 1 · 核心工作流完善"]
    B11["B1-1 意图对齐/方案审阅/纠错闭环"]
    B12["B1-2 轻量自适应预览"]
    B13["B1-3 治理流防报错与恢复闭环"]
    B14["B1-4 实时任务更新与IPC透传"]
  end

  subgraph B2["Batch 2 · 共享记忆与跨 Runtime 协作"]
    B21["B2-1 项目隔离共享记忆"]
    B22["B2-2 Runtime 能力披露与模式约束"]
    B23["B2-3 结构化跨 Runtime 交接"]
    B24["B2-4 跨对话任务与目标检索"]
  end

  subgraph B3["Batch 3 · 执行可视化与体验增强"]
    B31["B3-1 通俗时间线与跨视图证据一致"]
    B32["B3-2 视觉层级/空状态/噪音收敛"]
    B33["B3-3 协作偏好设置/徽章/保守 ETA"]
  end

  EP --> B11
  B11 --> B12
  B11 --> B13
  EA --> B14
  B14 --> B22
  B14 --> B24
  B14 --> B23
  B21 -.可选增强.-> B23
  B14 --> B31
  B11 --> B31
  B14 --> B32
  B14 --> B33
```

---

## 5. Galaxy Code 复用与反过度设计准则

- **直接复用（禁止重建）**：Electron/React 三栏壳、Monaco `CodeEditor`、`DiffView`、`ProjectFilesPane`、`TerminalPane`、`ReviewPane`/`WorktreeBar`、`Markdown.tsx`、`LiveMarkdown.tsx`、`VisualView.tsx`、`ApprovalPrompt.tsx`、`Settings.cleanError()`、`handoffTranscript`、Git Worktree 基础设施。
- **反过度设计边界**：
  - 不引入新数据库（继续使用 `userData` 下按项目原子 JSON/Markdown）；
  - 不引入 FastAPI 或独立 HTTP 后端；
  - 不另建第二套编辑器、终端、Git 或预览渲染沙箱；
  - 不在 Batch 1/2 中引入猜测性的多 Agent 自动编排框架。

---

## 6. 三个开发批次详细规划

### Batch 1 — 核心工作流完善（Core Workflow Completion）

**批次目标**：跑通并打磨“理解 → 对齐 → 纠错重生成 → 自动预览 → 批准 → 实时追踪 → 失败恢复”这一核心单任务闭环，消除所有阻塞或误导用户的 P0 陷阱。

#### B1-1 · 意图对齐、全高方案审阅与引导式纠错闭环
- **原始 GAP**：`GAP-02`, `GAP-13`, `GAP-16`（默认协作策略提示部分） | **分类**：`core_experience` | **复杂度**：`high`
- **用户价值**：非工程背景用户能在执行前真正看懂 Agent 打算做什么，一旦发现误解可一键纠正并得到完整修改后的新方案，还能自由对比任意两版差异。
- **现有实现**：`ProposalManager`（`proposalManager.ts:135-180`）已支持不可变版本追加与任意两版本 `compare(chatId, from, to)`；`PlanReview.tsx:13-118` 仅提供 480px Popover 内 `38vh` `<pre>` 原始 Markdown；`prompt.ts:248-267` `planMode()` 未约束通俗/技术双层与误解复述；`Composer.tsx:730,1514-1526` 首轮后隐藏 `"Plan a new idea"` 药丸。
- **缺失部分**：L1/L2/L3 复杂度分流提示；全高 `SidePanel` 方案审阅标签页（通俗摘要 + 可折叠技术细节）；`Reject` 内联 `"Correct Misunderstanding"` 纠错表单；默认协作提示规则；双下拉任意两版本对比器（`v[from] vs v[to]`）。
- **需要开发的模块**：
  - 复用：`Markdown.tsx`、`SidePanel.tsx` 标签机制、`proposals.compare` IPC。
  - 扩展：`prompt.ts`（双层结构与误解复述提示）、`PlanReview.tsx`（入口改为打开全高审阅页与纠错表单）、`proposalManager.ts`（可选结构化字段元数据）。
  - 新增：`ProposalReviewPane.tsx`（轻量全高方案审阅与任意版本对比组件）、轻量复杂度分类策略模块。
- **实现复杂度**：`high`
- **验收标准**：
  - 单元/集成：覆盖版本追加后旧批准自动作废、任意两版本 `compare` 校验、缺误解复述提示词约束。
  - Electron UI（隔离项目）：复杂需求触发方案建议 → 生成 v1（含通俗摘要与技术详情切换）→ 点击纠正误解提交意见 → 生成完整 v2 → 可对比 `v1 vs v2` → 批准 v2 启动 Build。
  - Live Runtime：真实模型对话下确认纠错行为稳定（当前 `not_run`，须在实现后独立实测）。
- **依赖关系**：**有外部依赖** — 启动前须先与 Codex/用户确认结构化 `ProposalVersion` 字段落在 TS B3 扩展还是 Python Core P1 模型。

#### B1-2 · 任务类型自适应轻量预览
- **原始 GAP**：`GAP-18` | **分类**：`core_experience` | **复杂度**：`medium`
- **用户价值**：让用户不用硬读大段文字就能在执行前直观感知最终效果，且不会对简单改动强塞多余预览。
- **现有实现**：Galaxy Code 已内置 `VisualView.tsx`（单文件 HTML 本地视图）、`Markdown.tsx` 与 `prompt.ts:276-296` 的 Visual View 生成指令。
- **缺失部分**：按任务类型自动判断是否生成预览的决策策略（UI/前端 → `VisualView` 草图；流程/架构 → Mermaid 图；重构 → 变更文件摘要；简单文本/配置 → 跳过）；`"Simulated Preview — Not Implemented"` 显式免责声明标记；预览引用与 `ProposalVersion` 哈希绑定。
- **需要开发的模块**：
  - 复用：`VisualView.tsx`、`Markdown.tsx`、`artifacts` 目录机制。
  - 扩展：`prompt.ts`（按任务类型决定预览格式的简洁规则）、`ProposalReviewPane.tsx`（嵌入预览标签并固定免责声明）。
  - 新增：轻量 `PreviewStrategy` 策略选择器（不新建渲染引擎）。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：UI/流程/重构/简单任务四类路由策略返回预期预览类型（简单任务不生成预览）。
  - Electron UI：UI 任务方案内嵌 `VisualView` 预览且显式展示“模拟预览，尚未实现”；批准新版本后旧预览不误标为当前版本。
  - Live Runtime：真实模型生成质量待实测（`not_run`）。
- **依赖关系**：**有内部依赖** — 依赖 `B1-1` 的全高方案审阅页与 `ProposalVersion` 绑定字段。

#### B1-3 · 治理聊天防报错流程、错误清洗与恢复闭环
- **原始 GAP**：`GAP-01`, `GAP-05`, `GAP-12` | **分类**：`core_experience` | **复杂度**：`medium`
- **用户价值**：取消、冲突、崩溃或 API 报错后，用户再也不会点系统自带按钮反而遭遇报错，能看懂真实原因并直接采取下一步恢复动作。
- **现有实现**：`manager.ts:269-277` `guardOrdinaryTurn()` 会拦截受治理聊天的普通发送；`Composer.tsx:1744-1748`、`SidePanel.tsx:1003`、`App.tsx:266` 仍渲染普通按钮；`manager.ts:249-251` 将已消耗审批返回 `canBuild: false`，`PlanReview.tsx:96` 误报为“Runtime 或工作区变更”；`manager.ts:1077` 覆盖根因错误；`TaskDetail.tsx:180-200` 恢复横幅无按钮；`adapter.ts` 泄露 `galaxy:invoke`；`PythonCoreNotice.tsx` 仅显示裸错误。
- **缺失部分**：受治理聊天感知型快捷入口（替换为 `Revise Proposal` / `Re-review & Build`）；区分 `approvalAlreadyConsumed` vs `scopeChanged`；恢复横幅 CTA（`Inspect Changes` / `Review & Re-approve` / `Revise Proposal`）；脱敏根因错误保留；IPC 错误与 `PythonCoreNotice` 友好化。
- **需要开发的模块**：
  - 复用：`Settings.cleanError()`、`ProposalReview` 契约、`TaskDetail` 现有 `Changes` 标签跳转。
  - 扩展：`Composer.tsx`、`SidePanel.tsx`（`WorktreeBar`）、`App.tsx`（`ErrorDialog`）、`manager.ts`、`PlanReview.tsx`、`TaskDetail.tsx`、`execution/adapter.ts`、`PythonCoreNotice.tsx`。
  - 新增：无（纯改造现有模块）。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：覆盖 `cleanError` 剥离 IPC 前缀、`approvalAlreadyConsumed` 文案区分、脱敏根因保留。
  - 集成：受治理聊天点击停止/冲突/错误弹窗动作不再触发 `guardOrdinaryTurn` 报错。
  - Electron UI：验证 `recovery_required` 横幅 CTA 可跳至 Changes 并进入重新审阅；IPC 失败界面不再暴露 `galaxy:invoke`。
  - Live Runtime：`not_run`（后续真实 API 失败与断开场景补测）。
- **依赖关系**：**有轻量内部依赖** — 纠错跳转复用 `B1-1` 的方案审阅入口（可先跳现有入口再平滑切换）。

#### B1-4 · 活跃任务实时刷新、可读任务标识与 IPC 数据补全
- **原始 GAP**：`GAP-03`（IPC 透传部分）, `GAP-06` | **分类**：`core_experience` | **复杂度**：`medium`
- **用户价值**：在 Execution Monitor 里无需反复手动刷新即可看到任务实时进展，且一眼分清每个任务属于哪个项目、哪个目标，不再被假 `Unverified` 或过期 `Bound to Approval` 误导。
- **现有实现**：`ExecutionMonitorPane.tsx:314-318` 仅在 `cancelling` 轮询；`executionApi.ts:25-35,62-70` 不返回 `projectName`、`chatTitle`、`userGoal`、能力快照及真实方案状态；`execution/adapter.ts:134-156` 将 `capabilitySnapshot` 写死为 `null`、Native 写死为 `unverified`、`getProposalStatus()` 恒返回 `null`。
- **缺失部分**：Main→Renderer 活跃任务更新推送（或活跃态兜底轮询）与已耗时实时递增；`TaskSummary`/`TaskDetail` 补齐 `projectName`、`chatTitle`、`proposalTitle`/`userGoal`；透传真实 `CapabilitySnapshot` 摘要与实时 `ProposalStatusRecord`。
- **需要开发的模块**：
  - 复用：`executionApi.ts`、`executionStore.ts`、`capabilityRegistry.ts`、`ProposalManager`。
  - 扩展：`shared/execution.ts`、`executionApi.ts`、`ipc.ts`、`execution/adapter.ts`、`ExecutionMonitorPane.tsx`、`TaskList.tsx`、`ProposalStatusCard.tsx`。
  - 新增：无。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：`adapter` 正确映射真实能力快照与方案状态；`viewModels` 优先展示可读标题。
  - 集成：运行中任务在未手动点击刷新时自动更新事件与耗时；撤销方案后 `ProposalStatusCard` 不再显示绿色有效批准。
  - Electron UI：两个并行项目任务在 `TaskList` 中可凭项目名与目标直接区分。
  - Live Runtime：`not_run`。
- **依赖关系**：**有外部依赖** — `CapabilitySnapshot` 透传字段需与 Codex B6 Runtime Readiness Audit 对齐。

---

### Batch 2 — 共享记忆与跨 Runtime 协作（Shared Memory & Cross-Runtime Collaboration）

**批次目标**：让 Galaxy Native 与 OpenCode Restricted ACP 能够在清晰诚实的权限边界下共享项目知识、检索历史任务，并安全地交接未完成工作。

#### B2-1 · 项目隔离的 Shared Project Memory
- **原始 GAP**：`GAP-08` | **分类**：`core_experience` | **复杂度**：`high`
- **用户价值**：不同项目不再相互串味，OpenCode ACP 也能读到已核验的项目架构约定与历史决策，且当前源码永远优先于过时记忆。
- **现有实现**：`services/memory.ts:5-8` 硬编码全局 `~/.galaxy/MEMORY.md`（忽略 `projectPath`）；`prompt.ts:62` 在 `restrictedRead` 下跳过记忆读取；`Settings.tsx:2037-2045` 仅提供全局编辑器。
- **缺失部分**：按 `projectId` 隔离的本地记忆存储（`userData/omniharness/projects/<projectId>/memory/`）；每条记忆的来源、核验状态与有效性/陈旧标记；针对 Restricted ACP 的受控只读投影；`SidePanel` 轻量记忆查看/核验抽屉。
- **需要开发的模块**：
  - 复用：现有原子写 JSON/Markdown 持久化模式、`SidePanel.tsx` 标签机制。
  - 扩展：`services/memory.ts`、`prompt.ts`（按项目注入且明确“源码与测试优先于陈旧记忆”）、`restrictedPolicy.ts` / ACP 只读上下文注入。
  - 新增：`ProjectMemoryRepository`、`MemoryViewPane.tsx`。
- **实现复杂度**：`high`
- **验收标准**：
  - 集成：两个独立项目写入记忆后严格隔离零串味；受限 ACP 上下文可获取只读核验记忆且不绕过 `restrictedRead`。
  - Electron UI：可在 `SidePanel` 查看记忆条目、来源及标记过时/已核验。
  - Live Runtime：真实 Native + OpenCode 跨会话记忆复用验证（`not_run`）。
- **依赖关系**：**无强前置阻塞**（建议在 Batch 1 方案/任务基础稳固后单独授权立项，避免双线膨胀）。

#### B2-2 · 诚实的多 Runtime 能力披露与模式/权限约束
- **原始 GAP**：`GAP-04`, `GAP-03`（UI 能力展示部分）, `GAP-17`（5 行并排对比矩阵） | **分类**：`core_experience` | **复杂度**：`medium`
- **用户价值**：让用户一眼看懂 Galaxy Native 与 OpenCode ACP 各自能做什么、谁控制文件写入、为什么某些模式不可选，彻底消除安全认知误区。
- **现有实现**：`SubscriptionPicker.tsx:11-85` 标题为 `Subscription` 并混排账号与运行时；`Composer.tsx:58-92,730` 在 ACP 下仍开放 `Ask/Plan/Multitask` 与 `Full Access / Accept Edits`；`RuntimeStatusPanel.tsx` 仅堆叠卡片无对比表。
- **缺失部分**：`Host-Managed` vs `Restricted ACP` 徽章与边界提示条；Restricted ACP 下禁用不支持模式并提示 `"Use Galaxy Native for planning"`；`PermissionPicker` 在 ACP 下改为只读边界披露；`RuntimeStatusPanel` 顶部 5 行并排对比矩阵。
- **需要开发的模块**：
  - 复用：`RuntimeStatusPanel.tsx`、`SubscriptionPicker.tsx`、`Composer.tsx`。
  - 扩展：上述三个组件消费 `B1-4` 透传的能力快照。
  - 新增：无（内联轻量对比表即可）。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：基于快照判定可用模式与权限提示，不根据 Runtime 名称硬编码猜测。
  - Electron UI：切换 OpenCode ACP 后，`Ask/Plan/Multitask` 禁用且有说明，`PermissionPicker` 不再提供误导性 `Full Access`；`RuntimeStatusPanel` 并排对比矩阵清晰可见。
  - Live Runtime：对比数据须与 Codex B6 Runtime Readiness Audit 及真实 OpenCode 实测一致（`not_run`）。
- **依赖关系**：**有内部依赖** — 依赖 `B1-4` 的真实 `CapabilitySnapshot` IPC 透传。

#### B2-3 · 结构化跨 Runtime 任务交接
- **原始 GAP**：`GAP-07` | **分类**：`core_experience` | **复杂度**：`high`
- **用户价值**：当用户想从 Galaxy Native 换到 OpenCode ACP 继续未完成任务时，可以预览并确认交接摘要，不用重新解释背景，同时明确知道旧权限不会自动带过去。
- **现有实现**：`manager.ts:448-455,1274-1280` 已有 `switchHarness` 与 `handoffTranscript()`，但 `manager.ts:1030-1033` 在 `protectedBuild` 下会删除并忽略 `replay`；UI 无交接入口与预览。
- **缺失部分**：显式 `"Hand Off to Another Runtime"` 入口；结构化交接简报（目标、已批准方案版本、已完成/待办步骤、已观测文件变更、关键决策、目标 Runtime 能力边界、重新授权确认）。
- **需要开发的模块**：
  - 复用：`handoffTranscript()` 思路、现有独立 Worktree 保持机制。
  - 扩展：`manager.ts`（停止静默丢弃受治理 replay，改为显式接收已确认交接简报且绝不继承旧授权）、`TaskDetail.tsx`（增加交接按钮）。
  - 新增：`HandoffBriefBuilder`、`HandoffPreviewModal.tsx`。
- **实现复杂度**：`high`
- **验收标准**：
  - 集成：交接后目标 Runtime 收到结构化简报，旧 `ApprovalRecord` / `executionGeneration` 失效，未经新批准不得直接启动受控写入。
  - Electron UI：交接弹窗完整展示将传递的上下文与目标 Runtime 限制。
  - Live Runtime：真实 Native → OpenCode ACP 接续任务实测（`not_run`）。
- **依赖关系**：**有内部依赖** — 依赖 `B1-4` 的任务证据与方案绑定；若 `B2-1` 已完成，可自动附上相关项目记忆（可选增强，不强阻塞）。

#### B2-4 · 跨对话与跨项目任务/目标检索
- **原始 GAP**：`GAP-11` | **分类**：`core_experience` | **复杂度**：`low`
- **用户价值**：项目越做越多时，用户能随时按项目、目标关键词或聊天标题找回历史任务与方案版本。
- **现有实现**：`Sidebar.tsx:249-256` 仅搜 `chat.title`；`TaskList.tsx:82-104` 已有状态与 Runtime 筛选，但无项目筛选与目标字段搜索。
- **缺失部分**：`TaskList` 项目筛选下拉（`All Projects / Current Project`）；索引 `proposalTitle` / `userGoal` / `chatTitle` 的客户端过滤。
- **需要开发的模块**：
  - 复用：`TaskList.tsx` 现有筛选条与 `Dropdown` 组件。
  - 扩展：`TaskList.tsx`、`viewModels.ts` (`filterTasks`)。
  - 新增：无。
- **实现复杂度**：`low`
- **验收标准**：
  - 单元：`filterTasks` 正确按项目与目标关键词过滤。
  - Electron UI：多项目场景下可一键切到当前项目或跨项目检索历史任务。
  - Live Runtime：不适用（本地数据查询）。
- **依赖关系**：**有内部依赖** — 依赖 `B1-4` 为 `TaskSummary` 补齐 `projectName`、`chatTitle`、`userGoal`。

---

### Batch 3 — 执行可视化与体验增强（Execution Visualization & Experience Enhancement）

**批次目标**：在核心工作流与跨 Runtime 协作稳固之后，打磨时间线可读性、跨视图证据一致性、视觉细节、个性化设置与保守 ETA。

#### B3-1 · 通俗执行时间线与跨视图证据一致性
- **原始 GAP**：`GAP-09`, `GAP-10` | **分类**：`core_experience` | **复杂度**：`medium`
- **用户价值**：无论看 Execution Monitor 还是主聊天窗口，用户都能一眼看懂 Agent 在做什么、哪些是宿主验证事实、哪些只是 Agent 自述，以及是否动了方案范围外的文件。
- **现有实现**：Monitor 已有三源分层，但 `viewModels.ts:249-290,378-395` 未映射 `task.lifecycle` 且 `tool.Read` 大小写不匹配导致折叠失效；主聊天 `Timeline.tsx` 无证据徽章；`Changes` 中 `Open Git Diff` 仅展示已跟踪文件，与检查点包含未跟踪文件口径冲突；无范围偏离告警。
- **缺失部分**：大小写不敏感操作映射与启动态 `task.lifecycle` 折叠；本地化时间与通俗取消文案；`Gen`/`SHA-256`/快照 ID 收纳至 `"Audit Details"` 折叠区；主聊天工具卡紧凑来源徽章；tracked/untracked 文件口径对齐；基于方案 `affectedFiles`/`allowPaths` 的范围偏离告警条。
- **需要开发的模块**：
  - 复用：`ExecutionTimeline.tsx`、`Timeline.tsx`、`DiffView.tsx`、`review.ts`。
  - 扩展：`viewModels.ts`、`ExecutionTimeline.tsx`、`TaskDetail.tsx`、`statusStyles.ts`、`Timeline.tsx`、`review.ts`。
  - 新增：无。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：覆盖 `tool.Read`/`tool.read` 归一化与折叠、`task.lifecycle` 映射、范围偏离检测函数。
  - Electron UI：Monitor 时间线顶部不再堆满 4 条原始 `task.lifecycle`；主聊天工具卡显示来源徽章；`Changes` 明确标示 tracked vs untracked 数量与越界文件提示。
  - Live Runtime：`not_run`。
- **依赖关系**：**有内部依赖** — 来源与范围比对依赖 `B1-4`（任务元数据）与 `B1-1`（方案结构化影响文件）。

#### B3-2 · 视觉层级、空状态与界面噪音收敛
- **原始 GAP**：`GAP-14`, `GAP-15`, `GAP-17`（空状态 CTA 部分） | **分类**：`visual_polish` | **复杂度**：`low`
- **用户价值**：减少无效占位和视觉割裂，让浅色主题卡片层次分明、窄窗口下更可控、首次打开 Monitor 知道如何开始。
- **现有实现**：`ProgressPanel.tsx` 在无样本时常驻三格 `"Unavailable"`；`styles.css:113-116` 浅色 `.chat-surface` 卡片与背景同色；`ExecutionMonitorPane.tsx:231` `@2xl`（672px）分栏过宽；`App.tsx:214-217` 窄屏静默关闭侧栏；`Timeline.tsx:42-45` 未剥离 YAML frontmatter；`TaskList.tsx:128-137` 空状态无引导按钮。
- **缺失部分**：无进度/样本时折叠为单行 `Elapsed · Stage`；浅色卡片微弱对比度；优化分栏阈值与侧栏隐藏提示；聊天 `Build v1` 卡片剥离 YAML frontmatter；空 `TaskList` 增加 `"Start in Plan Mode"` CTA。
- **需要开发的模块**：
  - 复用：`parseFrontMatter()`、`styles.css` 令牌。
  - 扩展：`ProgressPanel.tsx`、`styles.css`、`ExecutionMonitorPane.tsx`、`App.tsx`、`Timeline.tsx`、`TaskList.tsx`。
  - 新增：无。
- **实现复杂度**：`low`
- **验收标准**：
  - Electron UI（浅/深双主题与窄/宽窗口）：验证无样本时 `ProgressPanel` 单行折叠、`Build v1` 无 YAML frontmatter、空 `TaskList` 按钮可触发 Plan 模式、浅色卡片边界清晰。
  - Live Runtime：不适用。
- **依赖关系**：**无强阻塞**（`ProgressPanel` 收敛可与 `B1-4` 的实时已耗时自然配合）。

#### B3-3 · 协作偏好设置页、侧边栏状态徽章与保守 ETA
- **原始 GAP**：`GAP-16`（完整 Settings UI）, `GAP-19`, `GAP-20` | **分类**：`visual_polish` | **复杂度**：`medium`
- **用户价值**：长期使用后可按个人习惯定制协作方式，关着侧栏也能察觉后台任务异常，并能在积累足够历史数据后获得保守剩余时间参考。
- **现有实现**：`Settings.tsx` 无 Collaboration 分区；`Sidebar.tsx:346-352` 导航按钮无徽章；`viewModels.ts:554-614` 已有 ETA 算法但仅在 Fixture 有样本。
- **缺失部分**：Settings `"Collaboration"` 分区（通俗/技术默认深度、复杂任务先确认开关）；Sidebar `Execution Monitor` running/attention 计数徽章与同项目并发重叠提醒；真实脱敏耗时样本持久化（样本不足时绝不伪造精确 ETA）。
- **需要开发的模块**：
  - 复用：`Settings.tsx` 分区模板、`Sidebar.tsx`、`computeProgressView()`。
  - 扩展：`Settings.tsx`、`Sidebar.tsx`、`TaskList.tsx`、`executionGovernance.ts`（可选耗时采样）。
  - 新增：轻量 `CollaborationPreferences` 类型。
- **实现复杂度**：`medium`
- **验收标准**：
  - 单元：覆盖样本不足返回 `null` ETA（禁止虚假精度）、偏好读写持久化。
  - Electron UI：关闭右侧栏后后台任务状态变更能在 Sidebar 徽章可见；Settings 变更可生效于新对话提示。
  - Live Runtime：ETA 校准需真实多任务运行样本（`not_run`）。
- **依赖关系**：**有内部依赖** — 徽章与采样依赖 `B1-4` 实时任务推送。

---

## 7. 下一步建议（完成后暂停）

1. 本次 **B6.1 产品优先级深化** 交付完毕后暂停，等待用户与 Codex 汇总评审：
   - 确认 `B1-1`–`B1-4`（Batch 1）范围；
   - 确认 `ProposalVersion` 结构化字段的唯一权威归属（TS B3 扩展 vs Python Core P1）；
   - 结合 Codex B6 Runtime Readiness Audit 对齐 `B1-4` / `B2-2` 的能力快照契约。
2. 明确截止日前（2027-01-12）如工期紧张：**保 Batch 1 + Batch 2 核心（`B2-1` / `B2-2` / `B2-3`），`B3-2` / `B3-3` 可按剩余时间裁剪或延后。**
