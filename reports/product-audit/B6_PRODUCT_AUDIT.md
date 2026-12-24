# OmniHarness B6 — 产品体验与可用性审查报告（Product Experience & Usability Audit）

**审查角色**：Agent B — Product Experience Auditor  
**审查阶段**：B6-PRODUCT-AUDIT  
**审查分支**：`agent-b-b6-product-audit`（基线提交 `7d10db120d54d9cc6821f426d93371446e8c9e1d`，源自 `integration/phase-b4-b5`）  
**审查日期**：2026-12-24  
**报告状态**：`completed`（仅审查与文档交付，未修改任何业务源码）

---

## 0. 执行摘要与证据边界

OmniHarness 当前已经在 Galaxy Code 底座之上完成了 B0–B5 集成及 CORE-01 安全修复，具备不可变方案版本存储、主进程审批门禁、Restricted OpenCode ACP 边界、持久化 `ExecutionTask` 与三类事件模型（`HostExecutionEvent` / `WorkspaceChangeEvent` / `AgentActivity`），并接入了真实 Electron IPC 的 Execution Monitor。

本次审查共识别 **20 项产品体验与可用性问题**：**6 项 P0**（核心流程受阻或可能误导用户）、**7 项 P1**（显著影响主要工作流）、**4 项 P2**（体验与视觉打磨）、**3 项 P3**（未来增强）。

核心结论可以概括为三点：

1. **治理与观测的后端骨架已成型，但“以用户为中心的意图对齐闭环”仍缺失**：用户目前仍需自行发现并进入 Plan 模式，方案审阅被限制在 480px 原始 Markdown `<pre>` 弹层中，拒绝后没有纠错输入框，且主聊天中的 `Continue`、`Ask the agent to resolve`、`Fix with Agent` 会在受治理聊天上直接报错。
2. **多 Runtime 与实时 IPC 存在“信息失真 / 能力不透明”风险**：真实 Electron IPC 适配器丢弃了后端能力快照与实时方案状态，导致 Galaxy Native 始终显示 `Unverified`，方案卡片始终回退为绿色的 `Bound to Approval` 且缺失 `userGoal`；同时 OpenCode ACP 被选中时，UI 仍允许选择不支持的 `Plan/Ask/Multitask` 模式和会产生误导的 `Full Access / Accept Edits` 权限选项。
3. **证据区分理念在 Execution Monitor 中落地良好，但在可读性与跨视图一致性上仍有缺口**：Monitor 清晰区分了 `Host Verified`、`Workspace Observed` 与 `Agent Report`，但主聊天时间线没有任何证据来源标记；`task.lifecycle` 未映射、`tool.Read` 大小写不匹配导致折叠失效，且活跃运行中任务不会自动刷新。

### 证据边界声明

为保持审查诚实性与可复核性，本报告严格区分四类证据等级：

| 证据类别 | 状态 | 具体依据 |
|---|---|---|
| `source-reviewed` | 已执行 | 静态审阅 `integration/phase-b4-b5` (`7d10db1`) 下 `galaxy-code/src/renderer/**` 与 `galaxy-code/src/main/**` 相关组件、状态管理、IPC 契约与治理逻辑 |
| `electron-screenshot-verified (synthetic model stream)` | 已执行 | 视觉审查 B4/B5 集成验收生成的 4 张真实 Electron 界面截图（模型流为本地合成测试响应）：`execution-timeline.png`、`ipc-error.png`、`task-cancelled.png`、`task-workspace-diff.png` |
| `fixture-path-reviewed` | 已执行 | 静态审查 `execution/fixtures.ts` 及 `VITE_EXECUTION_FIXTURES=1` 隔离路径，未将其混作真实运行行为 |
| `live-runtime` | `not_run` | 遵循 B6 审查限制，未发起真实模型 API 请求、未运行真实 OpenCode ACP Prompt、未修改用户配置 |

---

## A. Agent Interaction 审查

覆盖模块：Agent Chat、用户输入（Composer）、Plan Review、Proposal Revision、Approval、Build。

### A.1 现状与核心发现

1. **入口与模式发现成本高**：在新建聊天居中界面，`Composer.tsx` 展示了 `"Plan a new idea"` 药丸按钮；一旦进入首轮之后，该按钮消失，用户只能依赖 `⇧Tab` 或输入 `/plan` 命令切换 Plan 模式。系统没有轻量复杂度分流，也不会在检测到复杂需求时主动建议进入方案对齐。
2. **方案审阅与版本交互空间局促**：`PlanReview.tsx` 中 `BuildButton` 的主按钮与下拉箭头打开同一个最大宽度 `480px`、高度 `38vh` 的 Popover，内容直接用 `<pre>` 展示包含 YAML Frontmatter 的原始 Markdown（`PlanReview.tsx:13-118`），既未复用右侧 `SidePanel` 的文档预览与 `Markdown` 渲染器，也未提供“面向普通用户的通俗解释 vs 可选技术细节”的双层结构。
3. **主聊天与治理门禁存在交互断层（GAP-01，P0）**：受方案版本治理的聊天中，`manager.ts:269-277` 的 `guardOrdinaryTurn()` 会拒绝一切非 Galaxy Native `plan/ask` 的普通消息并抛出英文错误 `"This chat has a versioned proposal. Use Galaxy Native Plan to revise it or Build an approved version."`。但主聊天界面上仍然暴露三个会触发普通发送的入口：
   - 取消/停止后显示的 `Continue` 快捷芯片（`Composer.tsx:1744-1748`，在 `task-cancelled.png` 截图中直接可见）；
   - Worktree 合并冲突时的 `Ask the agent to resolve` 按钮（`SidePanel.tsx:1003`）；
   - 错误弹窗中的 `Fix with Agent` 按钮（`App.tsx:266`）。
4. **用户纠正与重新生成缺少引导式闭环（GAP-02，P0）**：在 `PlanReview.tsx` 点击 `Reject v1` 后，界面没有提供纠正输入框或“指出误解”操作，仅显示静态提示 `"Revise in Plan mode to create a new version."`。`prompt.ts:248-267` 的 `planMode()` 提示词也没有要求 Agent 明确说明“此前误解了什么、修正后的用户意图是什么、为什么需要新版本”。
5. **版本比较能力被 UI 截断（GAP-13，P1）**：后端 `proposalManager.ts:171-180` 的 `proposals.compare(chatId, from, to)` 已经支持任意两版本对比，但 `PlanReview.tsx:48-55,96-98` 只提供 `Compare v{parentVersion} → v{version}` 的相邻版本比较，且以内联纯文本 `<pre>` diff 展示，缺乏任意两版本选择器与变更摘要。

### A.2 关键能力评估表

| 评估维度 | 当前支持程度 | 证据与判断 |
|---|---|---|
| 意图确认 | **弱 / 未闭环** | 依赖用户手动进入 Plan 模式，无复杂度分流（Level 1/2/3）与显式意图确认卡片（`Composer.tsx:730,1514-1526`） |
| 方案展示 | **部分支持（体验差）** | 仅 Popover 内 `38vh` 原始 Markdown `<pre>` + YAML frontmatter；无双层通俗/技术解释与结构化分区（`PlanReview.tsx:96-98`） |
| 用户纠正 | **缺失引导** | `Reject` 后无纠错输入框，且主聊天普通跟进纠正会被 `guardOrdinaryTurn()` 直接拦截报错（`manager.ts:269-277`） |
| 完整方案重新生成 | **后端支持 / 前端被动** | `ProposalManager` 支持新版本不可变追加并自动作废旧批准，但 `planMode()` 未约束误解复述与完整方案结构（`prompt.ts:248-267`、`proposalManager.ts:135-146`） |
| 方案版本比较 | **受限** | 仅支持相邻版本内联文本 diff，未开放任意两版本对比及可读视图（`PlanReview.tsx:48-55`） |

---

## B. Execution Monitor 审查

覆盖模块：Task List、Task Detail、Execution Timeline、Runtime Status、Proposal Status、Progress、ETA、Cancellation、Workspace Changes。

### B.1 现状与亮点

- Execution Monitor 已经通过真实 Electron IPC（`window.galaxy.execution`）读取任务、事件和取消结果，没有静默混入 Fixture 数据。
- 证据分层设计扎实：`ExecutionTimeline.tsx` 与 `TaskDetail.tsx`（详见 `execution-timeline.png` 与 `task-workspace-diff.png`）使用独立的视觉容器区分 **Host Verified**（实线盾牌卡片）、**Workspace Observed**（蓝色检查点卡片）与 **Agent Report**（虚线机器人卡片，明确标注 `Unverified self-report`）。
- 取消机制诚实可靠：取消操作在同一 `taskId` 上幂等，并明确区分“已受理取消（授权已失效）”与“终态确认”。

### B.2 核心问题与发现

1. **真实 IPC 丢弃能力快照与方案实时状态（GAP-03，P0）**：
   - `execution/adapter.ts:134-156` 中 `IpcExecutionDataAdapter.listRuntimes()` 将 `capabilitySnapshot` 写死为 `null`，并将 Galaxy Native 状态写死为 `'unverified'`（`execution-timeline.png` 顶部条显示 `Galaxy Native Unverified`，Runtimes 标签页显示虚线空提示）。
   - `getProposalStatus()` 始终返回 `null`，导致 `ProposalStatusCard` 回退到绿色 `"Bound to Approval"`，隐藏了 `userGoal` 与 `approvedWorkspace`；即便方案后来被撤销或被新版本取代，任务详情里的方案卡片仍可能显得像是“已绑定批准”。
2. **活跃任务不会自动刷新，任务缺少人类可读标识（GAP-06，P0）**：
   - `ExecutionMonitorPane.tsx:314-318` 仅在 `status === 'cancelling'` 时启动 1 秒轮询；处于 `validating`、`starting`、`running` 的任务以及 `Elapsed Runtime` 不会自动更新，必须手动点击刷新按钮。
   - `executionApi.ts:25-35` 返回的 `TaskSummary` 不含 `projectName`、`chatTitle`、`proposalTitle`/`userGoal`，导致 `viewModels.ts:311-319` 将所有真实任务统一命名为 `"Galaxy Native · Proposal v1"`。在 `task-workspace-diff.png` 中，左侧活跃聊天是 `Smoke chat B`，右侧 Monitor 却展示 `workspace-A`，除了原始路径 `/private/tmp/.../workspace-A` 外没有任何项目名提示，极易混淆。
3. **时间线操作映射 Bug 与工程术语过载（GAP-09，P1）**：
   - `viewModels.ts:249-290` 未映射 `task.lifecycle`，在 `execution-timeline.png` 顶部出现 4 张连续的 `task.lifecycle` 原始卡片（`created` / `validating` / `starting` / `running`），挤占了真正有用的工具活动空间。
   - `tool.Read`（大写 R）未匹配 `OPERATION_LABELS` 和 `FOLDABLE_AGENT_OPERATIONS` 中的小写 `tool.read`，导致可读标签与低价值事件折叠双双失效。
   - 主界面直接暴露 `Gen 2`、`SHA-256`、`authorization invalidated. Waiting for subsequent reads`、UTC 时间戳（`2026-12-24 05:46:36 UTC`）和原始 `/private/tmp/...` 路径，普通用户难以快速理解。
4. **主聊天与 Monitor 证据一致性不足，且未跟踪文件与范围偏离存在盲区（GAP-10，P1）**：
   - 用户绝大多数时间停留在主聊天时间线（`Timeline.tsx`），但主聊天工具卡片不展示 `Host Verified` / `Runtime Managed` 来源徽章。
   - 在 Monitor 的 `Changes` 标签页中，检查点事件会包含未跟踪文件（untracked），但 `Open Git Diff` 仅展示已跟踪文件，可能同时出现“列表有变更、Git Diff 显示无变更”的自相矛盾。
   - 目前没有任何 UI 对比“实际变更文件”与“批准方案声明的影响范围”，无法直观暴露范围偏离。
5. **进度与 ETA 长期占位占用高权重空间（GAP-14，P2）**：`executionApi.ts:28` 始终返回 `progress: null`，且实时模式下无历史样本，`ProgressPanel.tsx` 在每个任务 Overview 顶部常驻三块 `"Not started"` / `"Insufficient data"` / `"Unavailable"` 卡片，造成明显视觉噪音。

### B.3 核心问题直接回答

- **用户是否能准确知道 Agent 当前正在做什么？** **部分能，但存在明显盲区。** 在手动刷新后的 Monitor 详情中可以看到状态与最近事件，但运行中不自动刷新、任务缺少目标标题、前 4 条被原始 `task.lifecycle` 占满，且主聊天没有与任务状态的实时联动。
- **Agent 报告的活动和 Host 实际执行的操作是否容易区分？** **在 Execution Monitor 内容易区分，在主聊天内不容易区分。** Monitor 用实线盾牌 vs 虚线机器人 + `Unverified self-report` 做了清晰分层；但主聊天时间线（`Timeline.tsx`）和 `Open Git Diff` 结果并未延续这种清晰标记。

---

## C. Multi-Runtime Experience 审查

覆盖对象：Galaxy Native 与 OpenCode Restricted ACP。

| 审查维度 | 现状评估 | 关键问题与证据 |
|---|---|---|
| Runtime 选择是否清晰 | **不清晰（P0）** | 入口仍叫 `"Subscription"`（`SubscriptionPicker.tsx:11-85`），将计费订阅（Galaxy / Claude / Codex）与外部运行时（OpenCode）混在同一列表，未标注 `Host-Managed` 与 `Restricted ACP` |
| Runtime 能力是否透明 | **不透明（P0）** | 真实 IPC 丢弃快照导致 Galaxy Native 显示 `Unverified`，OpenCode ACP 仅显示一句概括文案，没有具体路线级能力摘要（`execution/adapter.ts:134-156`） |
| 权限差异是否可理解 | **有误导风险（P0）** | 选中 OpenCode ACP 时，`Composer.tsx:58-92,730` 依然提供 `Plan/Ask/Multitask`（运行时在 `manager.ts:1007` 直接抛错）及 `Full Access` / `Accept Edits` 选项（与 Restricted ACP 禁用直接写入、强制 `ask` 及外部工具不受宿主控制相矛盾） |
| 跨 Runtime 交接是否容易理解 | **缺失且静默丢失（P1）** | `manager.ts:448-455` 切换 Runtime 会生成 `replay`，但 `manager.ts:1030-1033` 在 `protectedBuild` 下会直接删除并忽略它；UI 也没有结构化交接预览或“旧授权不继承”的显式确认（GAP-07） |
| 不同 Runtime 任务是否容易区分 | **基础可用、对比不足（P2）** | `TaskList` 支持按 Runtime 筛选并展示文字标签，但缺少并排能力对比矩阵（GAP-17）及任务卡片上的项目/目标区分信息（GAP-06） |

---

## D. Failure and Recovery 审查

逐项评估 7 类典型失败与恢复场景：

| 失败场景 | 用户能否知道发生了什么？ | 用户能否知道接下来能做什么？ | 关键证据与问题 |
|---|---|---|---|
| 1. Agent 理解错误 | 部分能（需自行通读原始 Markdown） | **不能顺畅操作** | `Reject` 后无纠正输入；普通跟进纠正会被 `guardOrdinaryTurn` 报错拦截（GAP-01、GAP-02） |
| 2. API 失败 | **弱** | **弱** | 持久化任务记录将根因覆盖为泛化文案 `"The runtime failed during execution."`（`manager.ts:1077`，GAP-05）；聊天错误框可展示原始报错但缺乏针对受治理任务的恢复路径 |
| 3. Runtime 断开 | **弱** | **弱** | 与 API 失败相同，任务 `failureReason` 丢失具体断开/退出细节；IPC 传输异常在 `ipc-error.png` 中直接暴露 `"UNAVAILABLE: Error invoking remote method 'galaxy:invoke': Error: ..."`（GAP-05、GAP-12） |
| 4. 用户取消 | **能（但文案偏技术化）** | **受阻** | Monitor 准确展示 `Cancelling`（但文案写 `"authorization invalidated. Waiting for subsequent reads"`，GAP-09）；主聊天却仍显示会报错的 `Continue` 芯片（`task-cancelled.png`，GAP-01） |
| 5. 审批拒绝 | **能** | **弱** | 明确记录拒绝状态，但无内联纠错与重生成引导，只提示 `"Revise in Plan mode to create a new version."`（`PlanReview.tsx:104`，GAP-02） |
| 6. 任务恢复 | **能看到 `Recovery Required`** | **死胡同 / 提示误导** | `TaskDetail.tsx:180-200` 恢复横幅没有任何操作按钮；且已有任务消耗审批后，`PlanReview.tsx:96` 将 `canBuild: false` 误报为 `"Runtime or workspace changed. Review and approve for the selected runtime."`（GAP-05） |
| 7. 文件修改冲突 | 部分能（Worktree 冲突有列表） | **按钮失效** | `WorktreeBar.askAgent()` 的 `"Ask the agent to resolve"`（`SidePanel.tsx:1003`）在受治理聊天上会直接被 `guardOrdinaryTurn` 拦截报错（GAP-01）；同时 `Changes` 中已跟踪/未跟踪差异口径不一致（GAP-10） |

此外，`PythonCoreNotice.tsx:23-26` 在 Python Core 不可用时仅输出 `"Python Core unavailable. {error}"`，既不说明对当前 B1–B5 TypeScript 功能是否有影响，也不提供重试或诊断入口（GAP-12）。

---

## E. Visual Design 审查

基于 `styles.css`、组件源码及 4 张真实 Electron 截图（浅色主题），在不重设计 Galaxy Code 原有 IDE 的前提下评估 9 个维度：

| 维度 | 审查结论 | 具体证据 |
|---|---|---|
| 信息层级 | **需改善** | 标题栏同时堆叠统计数字、双 Tab、Runtime 摘要条；`TaskDetail` 头部被 `Gen 2` 与截断 UUID 占据；`task.lifecycle` 四张卡片压过实际工具事件（`execution-timeline.png`） |
| 页面布局 | **合理但分栏阈值偏宽** | 复用 Galaxy 三栏结构很克制，未造第二套壳；但 `ExecutionMonitorPane.tsx:231` 的 `@2xl`（672px）分栏阈值偏宽，导致常规 560px 右侧栏始终处于单栏跳转模式 |
| 视觉一致性 | **局部割裂** | 浅色主题下 `.chat-surface` 强制 `--bg-elev: var(--bg)`（`styles.css:113-116`），使右侧卡片与背景同色、层次扁平；Monitor 内混用 UTC 长时间戳与英文工程术语，与主聊天简洁风格不统一 |
| 状态颜色 | **语义清晰** | `statusStyles.ts` 统一了 `ok/warn/danger/active/neutral` 语义；但 `Galaxy Native Unverified` 使用中性灰、`OpenCode ACP Restricted` 使用琥珀警告色，易让普通用户误以为 Restricted 是“出错了”（尽管面板内有文字说明，顶部条仍不够直观） |
| 图标使用 | **良好** | `lucide-react` 图标一致，盾牌（Host）、文件差分（Workspace）、机器人（Agent）语义辨识度高 |
| 信息密度 | **头部过密、空指标占空间** | `ProgressPanel` 三格占位长期显示 `Unavailable`；Monitor 顶部与任务详情头部在窄栏下换行较频繁；而实际最关键的“用户目标”与“方案通俗摘要”反而缺失 |
| 空状态 | **偏弱** | `TaskList` 空状态仅有一句说明，无引导按钮（GAP-17）；`RuntimeStatusPanel` 快照缺失时呈现空白虚线框；`task-workspace-diff.png` 中 `Agent-Reported Paths` 空状态尚可 |
| 错误状态 | **不够友好** | `ipc-error.png` 直接暴露 Electron `galaxy:invoke` 原始报错栈字符串；`ErrorDialog` 的 `Fix with Agent` 在受治理聊天上会二次报错 |
| 响应式布局 | **有隐式行为** | `App.tsx:161,214-217` 在窗口可用宽度不足 `~1052px` 时会静默自动关闭右侧 SidePanel，没有 toast 或状态提示；窄屏下 `BuildButton` 弹层限高 `38vh`，阅读长方案需频繁滚动 |

另外在 `task-workspace-diff.png` 与 `execution-timeline.png` 中可见：主聊天内的 `Build v1 plan.md` 卡片直接显示了原始 YAML frontmatter（`name: Execution smoke B`），因为 `Timeline.tsx:42-45` 的 `planBody()` 未调用 `parseFrontMatter()` 剥离元数据（纳入 GAP-15）。

---

## F. 产品差距分析（Product Gap Analysis）

### F.1 问题分级总览（共 20 项）

| 优先级 | 数量 | 问题 ID |
|---|---:|---|
| **P0**（核心受阻或误导用户） | **6** | `GAP-01`, `GAP-02`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-06` |
| **P1**（影响主要工作流） | **7** | `GAP-07`, `GAP-08`, `GAP-09`, `GAP-10`, `GAP-11`, `GAP-12`, `GAP-13` |
| **P2**（改善体验不影响基本使用） | **4** | `GAP-14`, `GAP-15`, `GAP-16`, `GAP-17` |
| **P3**（未来增强功能） | **3** | `GAP-18`, `GAP-19`, `GAP-20` |

### F.2 七项重点问题直接结论

1. **用户是否能在执行前发现 Agent 误解？** **目前较困难。** 没有复杂度分流触发机制，方案展示是 480px 弹层里的原始 Markdown，缺少“通俗目标复述 + 预期结果 + 风险与不确定点”的结构化呈现（GAP-02）。
2. **用户是否能有效纠正方案？** **目前体验断裂。** `Reject` 无纠正输入框，普通跟进消息在受治理聊天中被 `guardOrdinaryTurn` 直接拦截报错，且 Prompt 未要求 Agent 说明“误解了什么并完整重生成”（GAP-01、GAP-02、GAP-13）。
3. **用户是否能理解任务执行状态？** **部分可以，但实时性与可读性不足。** 运行中任务不自动刷新，缺乏任务标题/目标/项目名，原始 `task.lifecycle` 挤占时间线，取消与恢复文案偏底层工程术语（GAP-06、GAP-09、GAP-14）。
4. **用户是否能区分 Agent 自述和宿主验证事实？** **Monitor 内较好，全局不一致。** Execution Monitor 的三源分层是当前产品最大亮点；但主聊天时间线缺少对应徽章，`Changes` 标签页的 tracked/untracked 口径也易混淆（GAP-10）。
5. **用户是否能比较不同 Runtime？** **目前不能直观比较。** 入口命名混淆计费与运行时，真实 IPC 丢弃能力快照使 Native 显灰为 `Unverified`，缺少 Native vs OpenCode ACP 的并排能力对比矩阵，且 ACP 下未屏蔽不支持模式（GAP-03、GAP-04、GAP-17）。
6. **用户是否能跨对话找到历史任务？** **目前较困难。** 侧边栏搜索仅匹配 `chat.title`，Monitor 缺少项目筛选器且无法搜索方案目标或修改文件（GAP-11）。
7. **共享项目记忆缺失带来的体验问题是什么？** **跨项目串味 + 受限运行时失忆。** `~/.galaxy/MEMORY.md` 是全局单文件，Native 下不同项目知识会互相污染；OpenCode ACP 因 `restrictedRead` 跳过读取导致完全看不到项目上下文与历史决策，且没有应用内记忆核验与陈旧标记 UI（GAP-08）。

---

## G. 产品改进建议（含复用分类）

复用分类约定：
- **`reuse_galaxy_code`**：可直接复用 Galaxy Code 现有能力
- **`modify_existing`**：需修改现有组件或接口
- **`build_in_omniharness`**：OmniHarness 必须自主开发

### G.1 明确直接复用、禁止重建的 Galaxy Code 基础设施

| Galaxy Code 模块 | 现有位置 | 复用方式 |
|---|---|---|
| Electron / React / TypeScript 主壳与三栏布局 | `App.tsx`, `Sidebar.tsx`, `SidePanel.tsx` | 直接保留，仅增加轻量入口与状态标记 |
| Monaco Editor / SourceView / DiffView | `CodeEditor.tsx`, `DiffView.tsx` | 直接复用展示源码与代码差异 |
| File Explorer / Terminal / Git 集成 | `ProjectFiles.tsx`, `SidePanel.tsx` (`TerminalPane`/`ReviewPane`) | 直接保留，禁止另建并行 IDE |
| Markdown 与 Visual View 渲染器 | `Markdown.tsx`, `LiveMarkdown.tsx`, `VisualView.tsx` | 直接复用作为方案预览与未来自适应预览画布 |
| 原生工具审批弹框 `ApprovalPrompt` | `ApprovalPrompt.tsx` | 直接复用承接操作级审批 |

### G.2 逐项改进建议（GAP-01 至 GAP-20）

#### GAP-01 — 治理聊天快捷入口报错（`P0` | `modify_existing` | 复杂度：`medium`）
- **Problem**：`Continue`、`Ask the agent to resolve`、`Fix with Agent` 与普通跟进消息在受方案版本治理的聊天中直接报错。
- **Current Behavior**：`manager.ts:269-277` 的 `guardOrdinaryTurn()` 拒绝一切非 `galaxy-native` 的 `plan/ask` 消息；`Composer.tsx:1744-1748`、`SidePanel.tsx:1003`、`App.tsx:266` 仍无差别渲染普通发送按钮。
- **User Impact**：用户在取消、冲突或报错后点击系统自带的“下一步按钮”，反而遭遇不可理解的权限拦截错误，工作流中断。
- **Proposed Solution**：让 `ChatChips`、`WorktreeBar`、`ErrorDialog` 和 `Composer` 感知 `chat.proposalId`：在受治理聊天中将 `Continue` 替换为 `Revise Proposal in Plan Mode` / `Re-review & Build`；提供清晰的纠错路由提示（如引导在 Native Plan 模式下修订），并为冲突解决提供受控操作入口。
- **Implementation Complexity**：`medium`
- **Dependencies**：`ProposalManager`, `ChatManager.guardOrdinaryTurn`, `Composer.tsx`, `SidePanel.tsx`, `App.tsx`
- **Priority**：`P0`

#### GAP-02 — 缺失意图对齐闭环与结构化方案预览（`P0` | `build_in_omniharness` + `modify_existing` | 复杂度：`high`）
- **Problem**：缺少执行前复杂度分流、结构化双层 Intent Preview 以及“指出误解并完整重生成”的交互闭环；方案审阅挤在 480px 原始 `<pre>` 弹层中。
- **Current Behavior**：首轮后 `"Plan a new idea"` 消失；`planMode()` 不要求通俗/技术双层说明与误解复述；`BuildButton` 弹层直接渲染带 frontmatter 的原始 Markdown；`Reject` 无纠错输入框。
- **User Impact**：非工程背景用户难以在执行前发现 Agent 的理解偏差，无法顺畅纠正方案，违背 OmniHarness“先理解后执行”的核心定位。
- **Proposed Solution**：自研 OmniHarness 意图对齐引擎：增加轻量复杂度分流（Level 1 简单 / Level 2 复杂 / Level 3 高风险）；复用 `SidePanel` 文档标签与 `Markdown.tsx` 构建全高 Intent Preview（目标、预期结果、改动范围、影响文件、风险、不确定点 + 通俗/技术切换）；增加 `Correct Misunderstanding` 纠错表单，引导 Agent 说明误解、复述修正意图并生成完整新版本 `v(N+1)`。
- **Implementation Complexity**：`high`
- **Dependencies**：结构化 `ProposalVersion` Schema（可衔接 Python P1 或扩展 TS B3）, `prompt.ts`, `PlanReview.tsx`, `SidePanel.tsx`
- **Priority**：`P0`

#### GAP-03 — 真实 IPC 适配器丢弃能力快照与方案状态（`P0` | `modify_existing` | 复杂度：`medium`）
- **Problem**：真实 Electron IPC 模式下 Galaxy Native 始终显示 `Unverified`，`ProposalStatusCard` 回退为绿色 `Bound to Approval` 并隐藏 `userGoal` 与真实状态。
- **Current Behavior**：`execution/adapter.ts:134-156` 将 `capabilitySnapshot` 硬编码为 `null`、Native 状态硬编码为 `unverified`、`getProposalStatus()` 恒返回 `null`。
- **User Impact**：用户无法得知当前 Runtime 的真实受控能力，也可能误以为已被撤销/取代的方案仍处于有效批准状态。
- **Proposed Solution**：在 `executionApi.ts` 中暴露真实 `CapabilitySnapshot` 摘要/路径及任务绑定方案的实时 `ProposalStatusRecord`（含 `userGoal`、`approvedWorkspace`、当前真实状态），并在 `RuntimeStatusStrip` 与 `RuntimeStatusPanel` 中渲染通俗能力说明。
- **Implementation Complexity**：`medium`
- **Dependencies**：Agent A B6 Runtime Readiness Audit, `executionApi.ts`, `capabilityRegistry.ts`, `execution/adapter.ts`
- **Priority**：`P0`

#### GAP-04 — Runtime 与权限选择器误导 Restricted OpenCode ACP 能力（`P0` | `build_in_omniharness` + `modify_existing` | 复杂度：`medium`）
- **Problem**：`SubscriptionPicker` 混淆订阅与运行时；选中 OpenCode ACP 时仍开放不支持的模式与失真权限选项。
- **Current Behavior**：`SubscriptionPicker.tsx` 标题为 `Subscription`；`Composer.tsx` 在 OpenCode ACP 下仍可选 `Ask/Plan/Multitask`（`manager.ts:1007` 抛错）以及 `Full Access` / `Accept Edits`（与 Restricted 边界不符）。
- **User Impact**：用户误以为 OpenCode ACP 拥有与 Galaxy Native 相同的宿主权限拦截与规划模式，存在安全认知偏差与必然报错。
- **Proposed Solution**：增加清晰 Runtime 类型徽章（`Host-Managed` vs `Restricted ACP`）及选择后的紧凑边界提示条；在 Restricted ACP 下禁用 `Ask/Plan/Multitask` 并提示 `"Use Galaxy Native for planning"`；将 `PermissionPicker` 切换为诚实的只读策略说明，清晰区分宿主控制与外部 Runtime 控制。
- **Implementation Complexity**：`medium`
- **Dependencies**：GAP-03（能力快照 IPC 暴露）, `SubscriptionPicker.tsx`, `Composer.tsx`
- **Priority**：`P0`

#### GAP-05 — 任务恢复是死胡同且错误原因被泛化覆盖（`P0` | `modify_existing` | 复杂度：`medium`）
- **Problem**：任务需要恢复时没有引导按钮，已消耗审批被误报为“Runtime 或工作区变更”，且根因错误被泛化覆盖。
- **Current Behavior**：`TaskDetail.tsx:180-200` 恢复横幅无 CTA；`manager.ts:249-251` 返回 `canBuild: false`，`PlanReview.tsx:96` 统一提示 `"Runtime or workspace changed..."`；`manager.ts:1077` 将实际报错替换为 `"The runtime failed during execution."`。
- **User Impact**：用户在中断、崩溃或 API 失败后不知道真正原因，也不知道如何安全核查并重新批准执行。
- **Proposed Solution**：在 `ProposalReview` 中区分 `approvalAlreadyConsumed` 与 `scopeChanged` 并给出准确提示；在 `TaskDetail` 恢复横幅提供 `Inspect Workspace Changes`、`Review & Re-approve`、`Revise Proposal` 按钮；在 `task.failureReason` 中保留脱敏后的根因错误码与建议动作。
- **Implementation Complexity**：`medium`
- **Dependencies**：`ProposalReview` 契约, `executionGovernance.ts`, `PlanReview.tsx`, `TaskDetail.tsx`
- **Priority**：`P0`

#### GAP-06 — 活跃任务不自动刷新且缺少人类可读任务标识（`P0` | `modify_existing` | 复杂度：`medium`）
- **Problem**：Execution Monitor 对运行中任务不自动刷新，且任务标题统一为 `"Galaxy Native · Proposal v1"`，缺少项目与目标信息。
- **Current Behavior**：`ExecutionMonitorPane.tsx:314-318` 仅在 `cancelling` 时轮询；`executionApi.ts:25-35` DTO 缺失 `projectName`、`chatTitle`、`proposalTitle`/`userGoal`。
- **User Impact**：用户无法实时观察执行进展，在多项目多任务时极易看错任务（如截图中左侧 `Smoke chat B` 与右侧 `workspace-A` 毫无上下文关联）。
- **Proposed Solution**：增加 Main→Renderer 的 `execution:event` / `execution:task-updated` 推送（或在活跃态启用兜底轮询）并实时刷新已耗时；在 `TaskSummary`/`TaskDetail` 中补齐 `projectName`、`chatTitle`、`proposalTitle`/`userGoal` 并展示在列表与详情头部。
- **Implementation Complexity**：`medium`
- **Dependencies**：`executionApi.ts`, `ipc.ts`, `executionStore.ts`, `ExecutionMonitorPane.tsx`, `TaskList.tsx`
- **Priority**：`P0`

#### GAP-07 — 跨 Runtime 交接缺失且受治理 Build 静默丢弃 replay（`P1` | `build_in_omniharness` + `modify_existing` | 复杂度：`high`）
- **Problem**：切换 Runtime 会触发 `replay`，但受治理 Build 直接丢弃且无可视化的结构化交接流程。
- **Current Behavior**：`manager.ts:448-455` 写入 `replay`，`manager.ts:1030-1033` 在 `protectedBuild` 下直接删除；UI 无交接入口与摘要预览。
- **User Impact**：用户无法可靠地把未完成任务从 Galaxy Native 交接到 OpenCode ACP（或反向），也不清楚哪些上下文被传递、为什么需要重新批准。
- **Proposed Solution**：在 Task Detail / Chat 头部新增显式 `"Hand Off to Another Runtime"` 入口，生成可预览编辑的结构化交接简报（用户目标、已批准方案版本、已完成/待办步骤、已观测文件变更、关键决策、目标 Runtime 能力边界及重新授权要求）。
- **Implementation Complexity**：`high`
- **Dependencies**：`ExecutionTask` 证据摘要, Shared Project Memory（可选增强）, `manager.ts`
- **Priority**：`P1`

#### GAP-08 — 全局单文件记忆导致串味与受限 Runtime 失忆（`P1` | `build_in_omniharness` | 复杂度：`high`）
- **Problem**：`~/.galaxy/MEMORY.md` 不按项目隔离，且 Restricted ACP 完全跳过读取；无核验与陈旧标记 UI。
- **Current Behavior**：`services/memory.ts:5-8` 忽略 `projectPath`；`prompt.ts:62` 在 `restrictedRead` 下直接返回空字符串。
- **User Impact**：跨项目知识污染 Native 上下文，OpenCode ACP 无法共享项目约定与历史决策，违背多 Runtime 协作记忆目标。
- **Proposed Solution**：在后续独立记忆阶段（非本次 B6）开发项目隔离的 Shared Project Memory，记录来源、核验状态与有效性（当前源码与测试优先于陈旧记忆），为 Restricted ACP 提供受控只读投影，并在 `SidePanel` 增加轻量 Memory 查看/核验抽屉。
- **Implementation Complexity**：`high`
- **Dependencies**：后续 Shared Project Memory 阶段（ROADMAP P4）, 本地存储或 Python Core
- **Priority**：`P1`

#### GAP-09 — 时间线操作映射 Bug 与工程术语过载（`P1` | `modify_existing` | 复杂度：`low`）
- **Problem**：`task.lifecycle` 未映射、`tool.Read` 大小写不匹配导致折叠失效，且主界面暴露过多底层工程术语。
- **Current Behavior**：`viewModels.ts:249-290,378-395` 区分大小写且缺映射；界面直接显示 `Gen 2`、`SHA-256`、`authorization invalidated. Waiting for subsequent reads`、UTC 时间戳与 `/private/tmp/...`。
- **User Impact**：时间线噪音大，普通用户难以快速理解当前进展与状态含义。
- **Proposed Solution**：统一小写归一化操作键，补充 `task.lifecycle` 通俗标签（并折叠启动期样板事件）；本地化时间戳并增加相对时间；改写取消/状态文案为通俗中文/英文提示；将 `Gen`、`SHA-256`、`Capability Snapshot ID` 收纳到可折叠的 `"Audit Details"` 区域。
- **Implementation Complexity**：`low`
- **Dependencies**：`viewModels.ts`, `ExecutionTimeline.tsx`, `TaskDetail.tsx`, `statusStyles.ts`
- **Priority**：`P1`

#### GAP-10 — 主聊天缺证据来源标记，Changes 存在 tracked/untracked 矛盾与范围偏离盲区（`P1` | `modify_existing` + `build_in_omniharness` | 复杂度：`medium`）
- **Problem**：主聊天工具卡片无来源徽章；`Changes` 中检查点与 Git Diff 口径不一致；无方案范围偏离提示。
- **Current Behavior**：`Timeline.tsx` 统一渲染工具卡片；`executionApi.ts` 调用的 `readTaskReview` 仅返回已跟踪文件差异；无文件范围比对视图。
- **User Impact**：用户在主聊天视角难以区分“宿主验证事实”与“Agent 自述”，在 `Changes` 视角可能误判实际变更是否为空或是否越界。
- **Proposed Solution**：在受治理/ACP 回合为主聊天工具卡增加紧凑来源徽章（`Host Verified` / `Runtime Managed`）；扩展 `reviewWorkspace` 展示或明确区分 tracked vs untracked 文件计数；增加基于方案 `affectedFiles`/`allowPaths` 的范围偏离告警条。
- **Implementation Complexity**：`medium`
- **Dependencies**：`Timeline.tsx`, `Tools.tsx`, `review.ts`, `TaskDetail.tsx`, GAP-02（结构化 `ProposalScope`）
- **Priority**：`P1`

#### GAP-11 — 缺少跨对话历史任务与方案检索（`P1` | `modify_existing` | 复杂度：`low`）
- **Problem**：无法按项目、目标或修改文件跨对话查找历史任务与方案。
- **Current Behavior**：`Sidebar.tsx:249-256` 仅搜 `chat.title`；`TaskList.tsx` 无项目筛选器，且 `TaskSummary` 缺少目标文本。
- **User Impact**：项目持续开发后难以追溯历史执行任务与过往方案版本。
- **Proposed Solution**：在 `TaskList` 新增项目筛选下拉（支持“所有项目 / 当前项目”快捷切换），将 `proposalTitle`/`userGoal`/`chatTitle` 纳入任务搜索，并补充轻量跨对话搜索入口。
- **Implementation Complexity**：`low`
- **Dependencies**：GAP-06（`TaskSummary` 字段增强）
- **Priority**：`P1`

#### GAP-12 — 原始 IPC 错误栈泄露与 Python Core 提示缺乏上下文（`P1` | `modify_existing` | 复杂度：`low`）
- **Problem**：Electron 传输错误与 Python Core 失败提示直接暴露内部字符串且缺乏下一步引导。
- **Current Behavior**：`ipc-error.png` 显示 `"UNAVAILABLE: Error invoking remote method 'galaxy:invoke': Error: Execution smoke transport failure"`；`PythonCoreNotice.tsx` 仅输出裸错误文本。
- **User Impact**：非技术用户难以判断问题严重性及能否继续使用其他功能。
- **Proposed Solution**：复用 `cleanError()` 剥离 IPC 前缀，将错误码映射为通俗说明 + 操作按钮（`Retry` / `Open Chat` + 可折叠技术详情）；升级 `PythonCoreNotice` 说明对当前功能的影响并提供重试/诊断入口。
- **Implementation Complexity**：`low`
- **Dependencies**：`execution/adapter.ts`, `TaskList.tsx`, `TaskDetail.tsx`, `PythonCoreNotice.tsx`
- **Priority**：`P1`

#### GAP-13 — 方案版本对比仅限相邻版本且样式简陋（`P1` | `modify_existing` + `build_in_omniharness` | 复杂度：`medium`）
- **Problem**：无法自由选择任意两个方案版本进行对比，且只能在内联 `<pre>` 中查看纯文本 diff。
- **Current Behavior**：`PlanReview.tsx:48-55` 固定比较 `parentVersion → version`，而后端 `proposals.compare` 本身已支持任意两版本。
- **User Impact**：经过多轮修订（v1→v2→v3）后难以快速对比最新方案与初始意图差异。
- **Proposed Solution**：在全高 Side Panel 方案审阅标签页中增加双下拉对比器（`Compare v[from] vs v[to]`），结合渲染后的 Markdown 与变更原因摘要呈现。
- **Implementation Complexity**：`medium`
- **Dependencies**：`PlanReview.tsx`, `SidePanel.tsx`, 现有 `proposals.compare` IPC
- **Priority**：`P1`

#### GAP-14 — ProgressPanel 长期常驻不可用占位卡片（`P2` | `modify_existing` | 复杂度：`low`）
- **Problem**：实时模式下无进度与 ETA 样本，三格占位卡片常驻占用 Overview 顶部。
- **Current Behavior**：`ProgressPanel.tsx` 固定渲染 `Elapsed`、`Historical Median`、`ETA` 三张大卡片。
- **User Impact**：高优先级视觉区域被“Unavailable”填满，挤压方案状态与工作区绑定信息。
- **Proposed Solution**：当无可用进度/历史样本时折叠为一行简洁状态条（`Elapsed · Current stage`），有真实数据后再展开完整进度与 ETA 卡片。
- **Implementation Complexity**：`low`
- **Dependencies**：`ProgressPanel.tsx`, `viewModels.ts`
- **Priority**：`P2`

#### GAP-15 — 浅色卡片层级扁平、分栏过宽与 frontmatter 泄露（`P2` | `modify_existing` | 复杂度：`low`）
- **Problem**：浅色模式下 `.chat-surface` 卡片与背景无对比；`@2xl` 阈值过宽；侧栏自动关闭无提示；聊天内 `Build v1 plan.md` 卡片露出 YAML frontmatter。
- **Current Behavior**：`styles.css:113-116`、`ExecutionMonitorPane.tsx:231`、`App.tsx:214-217`、`Timeline.tsx:42-45`。
- **User Impact**：影响信息扫读效率、窄屏可发现性与产品精致度。
- **Proposed Solution**：为浅色模式 Execution Monitor 卡片恢复微弱背景对比（`#ffffff` on `#f9f9f9`）；调低分栏断点或增加切换按钮；自动隐藏侧栏时给出轻量提示；在 `Timeline.tsx:planBody()` 调用 `parseFrontMatter()` 剥离 frontmatter。
- **Implementation Complexity**：`low`
- **Dependencies**：`styles.css`, `ExecutionMonitorPane.tsx`, `Timeline.tsx`, `App.tsx`
- **Priority**：`P2`

#### GAP-16 — 缺少用户协作偏好设置（`P2` | `build_in_omniharness` | 复杂度：`medium`）
- **Problem**：Settings 中缺乏 `PROJECT_BRIEF.md` 3.9 定义的 User Collaboration Profile。
- **Current Behavior**：`Settings.tsx` 无相关分区，所有用户共享同一套隐式协作提示策略。
- **User Impact**：无法根据经验水平调整“通俗解释 vs 技术细节”和“简单任务直执 vs 复杂任务先审方案”策略。
- **Proposed Solution**：在 `Settings.tsx` 新增简洁的 `"Collaboration"` 分区并将偏好注入 `prompt.ts`。
- **Implementation Complexity**：`medium`
- **Dependencies**：`Settings.tsx`, `store.ts`, `prompt.ts`
- **Priority**：`P2`

#### GAP-17 — 空状态缺乏引导且缺少 Runtime 并排对比表（`P2` | `modify_existing` | 复杂度：`low`）
- **Problem**：`TaskList` 空状态无操作按钮，`RuntimeStatusPanel` 无 Native vs OpenCode ACP 一眼对比视图。
- **Current Behavior**：`TaskList.tsx:128-137` 仅为文字说明；`RuntimeStatusPanel.tsx` 需逐卡展开才能比对。
- **User Impact**：新用户不理解如何产生首个任务，也不易直观对比两套 Runtime 差异。
- **Proposed Solution**：在空 `TaskList` 增加简短流程提示与 `"Start in Plan Mode"` 快捷按钮；在 `RuntimeStatusPanel` 顶部增加 5 行并排对比矩阵（宿主写入门禁 / 独立 Worktree / Plan 模式 / 外部工具控制 / 观测覆盖）。
- **Implementation Complexity**：`low`
- **Dependencies**：GAP-03, `TaskList.tsx`, `RuntimeStatusPanel.tsx`
- **Priority**：`P2`

#### GAP-18 — 缺少按任务类型自适应的方案视觉预览（`P3` | `reuse_galaxy_code` + `build_in_omniharness` | 复杂度：`high`）
- **Problem**：所有任务方案均以纯文本 Markdown 呈现，缺乏 UI 草图、数据流图、Schema 预览等直观载体。
- **Current Behavior**：`VisualView.tsx` 已存在但未与不可变 `ProposalVersion` 绑定。
- **User Impact**：前端布局或架构重构类任务较难仅靠文字判断最终效果。
- **Proposed Solution**：以策略模式复用 Galaxy `VisualView` 与 Markdown/Mermaid 渲染，所有预览显式标注 `"Simulated Preview — Not Implemented"` 并通过 `previewRefs` 绑定到方案版本哈希。
- **Implementation Complexity**：`high`
- **Dependencies**：GAP-02, `VisualView.tsx`
- **Priority**：`P3`

#### GAP-19 — 缺少真实历史耗时样本与阶段进度上报（`P3` | `build_in_omniharness` | 复杂度：`medium`）
- **Problem**：ETA 计算器逻辑已具备，但后端从未持久化历史耗时样本或上报阶段进度。
- **Current Behavior**：`viewModels.ts:554-614` 依赖 `FIXTURE_HISTORY_SAMPLES` 才能演示。
- **User Impact**：无法在长任务期间提供保守、可信的剩余时间参考。
- **Proposed Solution**：在核心闭环稳定后，按 Runtime 与任务规模持久化脱敏耗时样本，仅以保守区间展示而非虚假精确百分比。
- **Implementation Complexity**：`medium`
- **Dependencies**：GAP-06, GAP-14, 充足的真实运行样本
- **Priority**：`P3`

#### GAP-20 — 侧边栏缺少运行/异常徽章与同项目并发任务提醒（`P3` | `modify_existing` | 复杂度：`low`）
- **Problem**：关闭 SidePanel 后用户无法察觉后台任务运行或失败，同项目并发任务也无重叠提醒。
- **Current Behavior**：`Sidebar.tsx:346-352` 的 `Execution Monitor` 导航按钮无徽章。
- **User Impact**：后台任务出错或需要恢复时难以及时发现。
- **Proposed Solution**：在 Sidebar 按钮上展示轻量 running/attention 计数药丸，并在 `TaskList` 高亮同项目重叠的活跃任务。
- **Implementation Complexity**：`low`
- **Dependencies**：GAP-06（实时推送）
- **Priority**：`P3`
