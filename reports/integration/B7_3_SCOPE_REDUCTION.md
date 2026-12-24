# OmniHarness B7.3 首发范围缩减与交付加速

19 天课程项目窗口内，首发采用文本优先的 Intent Preview，并在现有 Execution Monitor 增加粗略 ETA。范围决策已确认，实施仍待批准。B7.3 以 B7.1 路线图和 C01 v1.1 冻结提交 `7b82b716957c6a1414732bd3cbba80dabf9d332c` 为依据。[最终路线图](B7_FINAL_ROADMAP.md) · [结构化决策](B7_3_SCOPE_REDUCTION.json) · [C01 签收交接](../handoffs/B7-2-1-CONTRACT-REVISION/HANDOFF.md)

## 首发任务调整

| 调整 | 任务 | 交付安排 |
| --- | --- | --- |
| 删除 | U04 按任务类型定制的独立结构化视图 | 文件、流程和 UI 说明纳入 U01 的冻结 Markdown。删除 I02 的 U04 门禁。 |
| 删除 | 首发视觉生成与集成工作 | 移除自动架构图和独立视觉生成引擎的首发工作入口。首发沿用既有渲染，无预埋的服务、路由或视觉扩展。 |
| 延期 | U04 任意非相邻版本比较与独立技术详情 | v1 → v3 等版本选择在首发后评审，首发保留 v1 → v2。 |
| 延期 | C05 / U06 Artifact 绑定与视觉预览 | Mermaid 渲染、自动架构图、HTML Artifact、交互式组件预览在首发后按需评审和排期。后续使用独立设计与安全评审。 |
| 延期 | U08 协作偏好与后台提示 | 原高级体验批次列为首发后候选，去除对 U06 的调度依赖。 |
| 简化 | C02 / U01 文本优先评阅 | 复用 Galaxy Code SidePanel、PlanReview 和 Markdown.tsx，在同一冻结版本上评阅、纠错和比较。 |
| 新增最小能力 | C03 / U03 / I01 粗略 ETA | 复用任务时间戳、宿主事件和 Monitor 刷新。Main 估算，Renderer 展示，I01 验证真实 IPC。精细历史校准留待首发后。 |

U01 展示通俗目标、预期最终结果、主要实施步骤、预计涉及文件和模块、技术假设、不确定性。正式 Markdown 仅验收已有的 GFM 表格、列表、标题和代码块。旧版缺项显示未知，并保留完整冻结正文。四类纠错为理解错误、目标偏差、需求遗漏、预期结果修改。Native Plan 产出完整 v2，保留 v1 和原批准历史。U01 调用 C01 的 `proposals.compareRefs` 比较 v1 → v2，Main 验证两端的完整引用。v2 经独立批准后方可执行。

Intent Correction、ProposalVersion 不可变性、Approval Hash、Execution Governance、Execution Monitor 都保留。批次 2 仍交付 Shared Project Memory MVP、需重新授权的跨 Runtime 交接和 Scope Deviation。Scope Deviation 用批准版本与实际观察进行事后只读核对。Native 与 OpenCode Restricted ACP 分别实测，R 轨保留独立授权和证据要求。

## 时间估算

| 减少的工作 | 毛节省（人日） | 估算依据 |
| --- | ---: | --- |
| U04 独立结构化视图、任意版本选择 | 1–1.5 | 减少任务类型布局、额外版本选择交互及相关 Renderer 与窄栏回归。 |
| C05 Artifact 版本绑定 | 0.75–1.5 | 免去本轮内容与项目绑定、失效回退及安全评审。 |
| U06 视觉承载与渲染集成 | 1.25–2.5 | 减少 UI 接线、格式与安全回退检查和 Electron 产品验收。 |
| 合计 | 3–5.5 | 相对 B7.1 视觉工作包的编码、联调和测试估算。 |

粗略 ETA 预计投入 **1–1.5 人日**，涵盖 Main 投影、Monitor 展示与 I01 联调。预计净释放 **1.5–4.5 人日**，按毛节省下限减 ETA 成本上限、毛节省上限减 ETA 成本下限计算。U08、移除 I02 的视觉门禁及原计划未单列的功能均未额外计入。该估算依赖现有 Markdown、任务时间戳、事件和刷新机制。两个 Agent 的并行安排及 Runtime 授权会影响关键路径，人日无法直接换算为日历天。尚无实际工时样本。

## ETA 实现边界

- **可复用数据** `shared/execution.ts` 的 ExecutionTask、TaskSummary 与 TaskDetail 已有 Runtime、状态、进度和时间戳，TaskDetail 另有执行代次。C01 的 `ProgressSnapshot` 只有 `status`、`startedAt` 和 `completedAt`，冻结的任务投影没有剩余区间和可信度。Main 的 `executionApi.ts` 已从仓库提供任务状态和时间戳。
- **现有 Monitor** `ExecutionMonitorPane.tsx` 仅在 fixture 模式传入历史样本。真实视图的 `computeProgressView` 没有历史样本，现有单点估算还依赖已测进度。首发沿用现有阶段、耗时和任务面板，生产 ETA 由 Main 计算。
- **首发呈现** 显示分钟级剩余时间区间、当前执行阶段、已执行时间、估计可信度，以及「初始估计」「动态更新」或「未知」。耗时以宿主记录的 `startedAt` 和当前时间或 `completedAt` 为准。估计为参考区间，完成时间没有承诺。
- **初始估计** 可用冻结方案步骤数、可核对的复杂度、Runtime 类型及同项目同 Runtime 可比较的完成样本。没有历史但仍有可信输入时标记「粗略估计 / 低可信度」，输入不足时显示 `unknown`。
- **动态更新** 复用有界刷新，由 Main 按宿主确认的阶段、耗时档位或证据变化更新，并关联任务及代次。过期响应、未启动、取消中、终态或证据不足显示未知或不适用。Agent 自报进度、完成时间和预测文案不参与估算。
- **兼容与验收** 若有必要，Codex 提出独立、可选、向后兼容的只读 ETA DTO，经 Antigravity 评审后接入。C01 及持久化 schema 保持原样。I01 在真实 Electron IPC 上验证有无历史、初始和动态区间、乱序、旧代次、取消及终态。R02 逐个 Runtime 记录可验证的表现及未知原因。

## 对两个 Agent 的影响

- **Agent A（Codex）** 保持 Main、shared、preload 和核心验收所有权。C02 继续生成完整、不可变的 Markdown，C03 增加 Main ETA 投影，C05 从首发排期撤出。执行治理、M1/M2/S1、范围核对和 R 轨保持正式交付门槛。
- **Agent B（Antigravity）** 保持 Renderer 和产品验收所有权。U01 复用现有界面与渲染，U03 先用清楚标注的 fixture 验证 ETA，联调后消费 Main 的同一投影。U04 的额外视图移除或延期，U06/U08 移到首发后。
- **共同门槛** 以同一 C01 v1.1 提交签收，用户批准后启动首批。I01 验收正式文本评阅、批准及 Monitor，I02 验收记忆、交接及范围核对，R02 分别验收两个真实 Runtime。[双 Agent 文件边界](../contracts/B7_C01_AGENT_BOUNDARIES.md)
