# B6.1 Product Audit Prioritization — Handoff

**状态**：`completed`  
**执行角色**：Agent B（Product Lead）  
**分支**：`agent-b-b6-product-priority`  
**基线提交**：`88ea6ceb3ec867a7849bf1976e3d2ebaf91c807d`（`agent-b-b6-product-audit`）  
**交付提交**：`72b4e0fdb4434088f65b77a5a2cb6d95c5e870e8`  
**合并 / 推送**：未合并 `main`，未推送 GitHub

---

## 1. 本阶段产出

仅完成产品审查结果的深化、去重合并、依赖梳理与分批次规划，未开发 UI、未修改生产代码、未调用真实 API、未改动 Codex 的 `integration/phase-b6-audit` 分支。

- `reports/product-audit/B6_PRODUCT_PRIORITY.md` — 20→11 整合矩阵、核心 vs 视觉分级、7 项用户偏好对齐、依赖图、复用守则与 3 个 Batch 详细规范
- `reports/product-audit/B6_PRODUCT_PRIORITY.json` — 结构化 JSON（无整段塞入字符串）
- `reports/handoffs/B6-PRODUCT-PRIORITY/HANDOFF.md` / `HANDOFF.json` — 本阶段交接文档
- `reports/agents/agent-b/b6-product-priority.json` — 符合 `AGENTS.md` 的结构化 Agent 报告

## 2. 优先级深化摘要（20 项 GAP → 11 项高内聚条目）

- **Batch 1 — 核心工作流完善**（全部 `core_experience`）
  - `B1-1`（`GAP-02` + `GAP-13` + `GAP-16` 默认提示规则）：意图对齐、全高 SidePanel 方案审阅、纠错重生成与任意两版本对比
  - `B1-2`（`GAP-18` 轻量提前）：复用 Galaxy `VisualView.tsx` + `Markdown.tsx`（Mermaid）实现按任务类型自动决定是否生成模拟预览
  - `B1-3`（`GAP-01` + `GAP-05` + `GAP-12`）：受治理聊天快捷入口防报错、恢复横幅 CTA、已消耗审批准确提示、错误脱敏与 `PythonCoreNotice` 改进
  - `B1-4`（`GAP-03` IPC 透传 + `GAP-06`）：活跃任务实时刷新、可读项目/目标标识与真实能力快照/方案状态透传
- **Batch 2 — 共享记忆与跨 Runtime 协作**（全部 `core_experience`）
  - `B2-1`（`GAP-08`）：项目隔离 Shared Project Memory（含来源、陈旧判定与 ACP 只读投影）
  - `B2-2`（`GAP-04` + `GAP-03` UI 展示 + `GAP-17` 5 行对比表）：诚实多 Runtime 能力披露与 ACP 模式/权限约束
  - `B2-3`（`GAP-07`）：结构化跨 Runtime 交接简报（禁止受治理 Build 静默丢弃 replay，旧授权不继承）
  - `B2-4`（`GAP-11`）：跨对话/跨项目任务与目标检索
- **Batch 3 — 执行可视化与体验增强**
  - `B3-1`（`GAP-09` + `GAP-10`，`core_experience`）：修复 `task.lifecycle` / `tool.Read` 映射折叠、主聊天证据徽章、tracked/untracked 对齐与范围偏离告警
  - `B3-2`（`GAP-14` + `GAP-15` + `GAP-17` 空 CTA，`visual_polish`）：`ProgressPanel` 折叠、浅色对比度、分栏阈值、YAML frontmatter 清理与空状态引导
  - `B3-3`（`GAP-16` 完整设置页 + `GAP-19` + `GAP-20`，`visual_polish`）：协作偏好设置 UI、侧边栏状态徽章、并发重叠提醒与真实样本保守 ETA

## 3. 核心协同依赖与风险

1. **与 Codex（`integration/phase-b6-audit`）对齐**：`B1-4` 与 `B2-2` 依赖 Runtime Readiness Audit 输出的能力快照字段与 Restricted OpenCode ACP 边界结论。
2. **结构化 `ProposalVersion` 权威归属决策**：启动 `B1-1` / `B1-2` / `B3-1` 前须确认方案结构化字段放在 TS B3 聚合还是 Python Core P1 模型。
3. **真实外部 Runtime 未验证**：当前所有电子桌面截图证据均为合成本地模型流，`live-runtime` 仍为 `not_run`。
4. **反过度设计**：严格复用 Galaxy Code 现有 IDE、Monaco、Terminal、Git、DiffView、Markdown、VisualView 与 ApprovalPrompt，不引入新数据库或 HTTP 后端。

## 4. 下一阶段验收前提与暂停声明

- **进入 Batch 1 开发前**：需用户与 Codex 共同评审本优先级清单，并确认 `ProposalVersion` 权威归属与 `B1-4` IPC 契约。
- **工期保护建议**（2027-01-12 截止）：优先保证 Batch 1 与 Batch 2 核心（`B2-1/B2-2/B2-3`），`B3-2` / `B3-3` 可视时间裁剪。

本阶段已全部完成并提交，工作树干净。**请用户确认后再开启新会话进入 Batch 1 开发。**本会话到此暂停。
