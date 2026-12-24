# B6 Product Experience & Usability Audit — Handoff

**状态**：`completed`  
**执行角色**：Agent B（Product Experience Auditor）  
**分支**：`agent-b-b6-product-audit`  
**基线提交**：`7d10db120d54d9cc6821f426d93371446e8c9e1d`（`integration/phase-b4-b5`）  
**审查交付提交**：`3db77c7435fcdb0512d271d7526322603a3d1b3a`  
**合并 / 推送**：未合并 `main`，未推送 GitHub

---

## 1. 审查范围与证据边界

本次为纯审查与文档交付阶段，未修改 `galaxy-code/`、Runtime Adapter、Capability Registry、用户配置、主工作区 `main` 或其他 Agent 的 Worktree。

- **`source-reviewed`**：审阅 `7d10db1` 下 `galaxy-code/src/renderer/**` 与 `galaxy-code/src/main/**` 相关组件、状态管理、IPC 契约与治理逻辑。
- **`electron-screenshot-verified (synthetic model stream)`**：审阅 B4/B5 集成验收的 4 张真实 Electron 截图（模型响应为本地合成流）：`execution-timeline.png`、`ipc-error.png`、`task-cancelled.png`、`task-workspace-diff.png`。
- **`fixture-path-reviewed`**：静态核对 `execution/fixtures.ts` 及 `VITE_EXECUTION_FIXTURES=1` 隔离路径。
- **`live-runtime`**：`not_run`（遵循审查限制，未发起真实 API 请求或真实 OpenCode ACP Prompt）。

## 2. 交付清单

- `reports/product-audit/B6_PRODUCT_AUDIT.md` — 完整审查报告（A–G 全章节与 20 项建议详情）
- `reports/product-audit/B6_PRODUCT_AUDIT.json` — 结构化审查结果与分类统计
- `reports/product-audit/B6_ROADMAP_RECOMMENDATIONS.md` — 分波次路线图（Waves 1–4）与复用矩阵
- `reports/handoffs/B6-PRODUCT-AUDIT/HANDOFF.md` / `HANDOFF.json` — 阶段交接文档
- `reports/agents/agent-b/b6-product-audit.json` — 结构化 Agent 完成报告

## 3. 核心问题摘要（共 20 项：6 P0 / 7 P1 / 4 P2 / 3 P3）

**P0（必须优先解决）**：
- `GAP-01`：受治理聊天上 `Continue`、`Ask the agent to resolve`、`Fix with Agent` 与普通跟进直接被 `guardOrdinaryTurn` 报错拦截。
- `GAP-02`：缺少复杂度分流、双层 Intent Preview（通俗/技术）与 `Correct Misunderstanding` 纠错闭环；审阅挤在 480px 原始 `<pre>` 弹层。
- `GAP-03`：真实 Electron IPC 适配器丢弃能力快照与实时方案状态，Galaxy Native 显灰为 `Unverified`，方案卡片回退为绿色 `Bound to Approval` 且隐藏 `userGoal`。
- `GAP-04`：`SubscriptionPicker` 混淆订阅与运行时；OpenCode ACP 下仍开放不支持的 `Plan/Ask/Multitask` 及误导性 `Full Access / Accept Edits` 权限选项。
- `GAP-05`：恢复横幅无操作按钮；已消耗审批误报为“Runtime 或工作区变更”；任务 `failureReason` 被泛化文案覆盖。
- `GAP-06`：活跃运行中任务不自动刷新；任务标题缺少 `projectName`、`chatTitle`、`userGoal`。

**P1（主要工作流受损）**：
- `GAP-07` 跨 Runtime 交接在受治理 Build 下静默丢弃 `replay` 且无结构化交接 UI；`GAP-08` 全局 `MEMORY.md` 串味且 Restricted ACP 跳过读取；`GAP-09` `task.lifecycle` 未映射与 `tool.Read` 大小写不匹配 + 术语过载；`GAP-10` 主聊天缺证据徽章、`Changes` tracked/untracked 矛盾及缺范围偏离告警；`GAP-11` 缺跨对话项目/目标任务搜索；`GAP-12` 原始 IPC 报错与 `PythonCoreNotice` 泄露内部信息；`GAP-13` 版本对比仅限相邻纯文本 diff。

**P2 / P3**：`GAP-14`–`GAP-17`（空占位折叠、浅色卡片对比/分栏阈值/YAML frontmatter 清理、Collaboration Profile、空状态引导与 Runtime 对比表）；`GAP-18`–`GAP-20`（复用 `VisualView` 自适应预览、真实耗时 ETA 采样、侧栏徽章与并发提醒）。

## 4. 建议推进与下一阶段验收条件

1. 先与 Agent A 的 **B6 Runtime Readiness Audit** 对齐能力快照字段与真实 OpenCode ACP 边界。
2. 优先评审并批准 **Wave 1**（`GAP-01/03/04/05/06` + 低成本 `GAP-09/12`），再推进 **Wave 2**（`GAP-02/13/10/07`）；Wave 2 前须先敲定结构化 `ProposalVersion` 与 Python Core P1 的权威归属。
3. **Shared Project Memory（`GAP-08`）** 独立立项执行，不与本次 B6 混做。
4. 严格复用 Galaxy Code 现有 IDE 基础设施（Monaco、Terminal、Git、DiffView、Markdown、VisualView、ApprovalPrompt）。

**下一阶段验收门槛**：Wave 1 需通过对应单测/集成测试与隔离 Electron UI 验收；任何涉及 OpenCode ACP 的“已验收”结论须以独立真实 Runtime 实测为依据。

## 5. 交接声明

本阶段已完成审查与交接，工作树保持干净。**请用户确认后再开启新会话进入产品改进实现阶段。**本会话到此暂停，不自行开始开发。
