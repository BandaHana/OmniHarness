# B7.3 首发范围缩减交接

B7.3 范围决策已落文档。首发采用文本优先的 Intent Preview 和 Main 权威的粗略 ETA。实施待用户批准，批次 1 与 R 轨尚未启动。

## 交付与 Git 状态

- 工作树 `worktrees/phase-b7-3-scope-reduction`，分支 `integration/phase-b7-3-scope-reduction`，以 C01 修订交接提交 `b74f20d7757e8d6b5042e47fe415aaef68be6506` 为基线。
- 路线图及范围决策提交为 `0c8f80b5496acb833ba1bf0e950bba1323e68e42`。提交后检查的工作树干净；本交接与结构化报告另由文档提交发布。
- 主分支及双方 Agent 分支未接入 B7.3。主工作树原有 `AGENTS.md` 本地改动保留。未推送。
- 更新 [路线图](../../integration/B7_FINAL_ROADMAP.md) 与 [机器可读路线图](../../integration/B7_FINAL_ROADMAP.json)，新增 [范围决策](../../integration/B7_3_SCOPE_REDUCTION.md)、[结构化决策](../../integration/B7_3_SCOPE_REDUCTION.json) 和 [开发报告](../../agents/codex-integration/phase-b7-3-scope-reduction-01.json)。

## 验证和限制

- 文档验证通过。校验两份决策和路线图 JSON 的一致性、全部 23 个任务 ID、批次和依赖、估算区间、本地链接及文档范围。Git 差异检查通过，生产代码、`reports/contracts/` 和 `AGENTS.md` 相对基线无变化。
- 本轮未运行产品测试、TypeScript typecheck、Electron build 或真实 Runtime。本轮净节省 **1.5–4.5 人日**为排期估算。现有真实 Monitor 未接入生产 ETA 的历史样本，拟定估算器和独立 DTO 仍待实施及验收。
- C01 v1.1 `7b82b716957c6a1414732bd3cbba80dabf9d332c` 保持冻结。Antigravity 待签收该精确提交，现有待接线入口及 M1/M2/S1 阶段计划见 [C01 修订交接](../B7-2-1-CONTRACT-REVISION/HANDOFF.md)。

## 下一阶段验收门槛

1. 用户批准后开始，并让双方签收同一 C01 提交。R01/R02 使用明确授权的独立环境和真实 Runtime 配置。
2. C02/U01 在正式 SidePanel 中以 Markdown 显示六项评阅内容和四类纠错，使用 `compareRefs` 验证相邻 v1 → v2。I01 核实旧版本和旧哈希无法开启新的受治理执行，v2 独立批准。
3. C03/U03 通过真实 Electron IPC 展示初始与动态剩余区间、当前阶段、已执行时间和可信度。覆盖无历史、输入不足、取消、终态及过期数据。如果现有投影不足，先评审独立兼容 DTO。
4. I02 完成项目隔离记忆 MVP、重新授权的交接与 Scope Deviation 宿主证据验收。R02 分别实测 Native 与 OpenCode Restricted ACP，记录版本、策略、路径、用量及未覆盖行为。视觉延期项不进入这些首发门槛。

新会话可从 `AGENTS.md`、`PROJECT_BRIEF.md`、本交接、路线图与 C01 v1.1 开始，先根据源码和 Git 核实关键状态。当前会话停在文档交接，等待用户批准。
