# OmniHarness B6 — 产品改进路线图建议（Roadmap Recommendations）

**阶段**：B6-PRODUCT-AUDIT  
**基线**：`integration/phase-b4-b5` (`7d10db1`)  
**原则**：不推翻 Galaxy Code 现有 IDE 基础设施，优先修复阻碍核心闭环与可能误导用户的 P0 问题；每批改动完成后独立验证，未授权前不自动开启下一阶段。

---

## 1. 分波次推进路线图（Waves 1–4）

```mermaid
flowchart LR
  W1["Wave 1 · P0 阻塞与诚实性修复\n(GAP-01/03/04/05/06 + GAP-09/12)"] --> W2["Wave 2 · 核心意图对齐与交接\n(GAP-02/10/13/07)"]
  W2 --> W3["Wave 3 · 项目记忆与跨对话检索\n(GAP-08/11)"]
  W3 --> W4["Wave 4 · 视觉打磨与 P3 增强\n(GAP-14/15/16/17/18/19/20)"]
```

### Wave 1 — P0 阻塞修复与状态诚实性（优先，预计工期最短、收益最高）

**目标**：消除“点按钮却报错”、“能力/方案状态失真”、“活跃任务不刷新”和“恢复死胡同”等 P0 风险，同时顺手清理低成本的时间线映射 Bug 与原始 IPC 报错泄露。

| 纳入项 | 优先级 | 复杂度 | 关键产出 |
|---|---|---|---|
| **GAP-01** | P0 | `medium` | 受治理聊天隐藏/替换普通 `Continue`、`Ask the agent to resolve`、`Fix with Agent` 入口 |
| **GAP-03** | P0 | `medium` | `executionApi.listRuntimes()` 返回真实能力快照摘要，`ProposalStatusCard` 展示真实方案状态与 `userGoal` |
| **GAP-04** | P0 | `medium` | Runtime 选择器区分 `Host-Managed` / `Restricted ACP`，ACP 下禁用不支持模式并展示只读权限边界 |
| **GAP-05** | P0 | `medium` | 区分 `approvalAlreadyConsumed` vs `scopeChanged`，恢复横幅补齐 CTA，保留脱敏根因错误 |
| **GAP-06** | P0 | `medium` | 活跃任务事件推送（或兜底轮询），补齐 `projectName`、`chatTitle`、`userGoal` |
| **GAP-09**（顺带） | P1 | `low` | 修复 `task.lifecycle` 未映射与 `tool.Read` 大小写折叠 Bug，收敛工程术语 |
| **GAP-12**（顺带） | P1 | `low` | `cleanError()` 清洗原始 `galaxy:invoke` 报错，升级 `PythonCoreNotice` |

**与 Agent A 的衔接点**：GAP-03 / GAP-04 需直接消费 Agent A B6 Runtime Readiness Audit 确认的能力快照字段与 Restricted OpenCode ACP 实测边界，避免前端自行猜测能力标签。

**验收标准**：
- 单元测试：覆盖 `viewModels` 大小写归一化、`adapter` 错误清洗、`ProposalReview` 状态区分。
- 集成测试：`executionApi` 正确返回能力快照与方案实时状态；受治理聊天 Action Chip 路由不再触发 `guardOrdinaryTurn` 报错。
- 隔离 Electron UI 验收：验证运行中任务自动更新、任务卡片显示项目与目标名、恢复横幅 CTA 可操作、OpenCode ACP 模式下不可选 `Plan/Ask/Multitask`。

---

### Wave 2 — 核心意图对齐闭环与跨 Runtime 交接（差异化核心）

**目标**：真正兑现 OmniHarness 的核心产品主张 `Understand → Align → Execute → Verify`。

| 纳入项 | 优先级 | 复杂度 | 关键产出 |
|---|---|---|---|
| **GAP-02** | P0 | `high` | 复杂度分流（L1/L2/L3）、全高 SidePanel Intent Preview（通俗/技术双层）、`Correct Misunderstanding` 纠错表单与完整 `v(N+1)` 重生成 |
| **GAP-13** | P1 | `medium` | 任意两版本对比器（`Compare v[from] vs v[to]`）集成进全高方案审阅页 |
| **GAP-10** | P1 | `medium` | 主聊天工具卡片增加来源徽章（`Host Verified` / `Runtime Managed`），对齐 tracked/untracked 展示，加入方案范围偏离提示 |
| **GAP-07** | P1 | `high` | 显式 `"Hand Off to Another Runtime"` 流程与可预览结构化交接简报（禁止静默丢弃 replay，明确旧授权不继承） |

**与 Python Core 路线的衔接点**：GAP-02 与 GAP-10 依赖结构化的 `ProposalVersion` 字段（如 `plainLanguageSummary`、`affectedFiles` / `allowPaths`、`revisionRationale`）。在动手前应与项目负责人确认该结构直接落在 Python Core P1 模型还是先在 TS B3 聚合中平滑扩展，避免双写与返工。

**验收标准**：
- 端到端闭环（隔离项目）：提出复杂需求 → 生成 v1 → 点击纠正误解 → Agent 复述误解并生成完整 v2 → 任意对比 v1/v2 → 批准并执行 v2 → 主聊天可见来源徽章与范围偏离提示。
- 跨 Runtime 交接验证：需区分合成对端测试与真实 OpenCode ACP 实测；未完成真实 OpenCode 实测前不得标为 `live-tested`。

---

### Wave 3 — Shared Project Memory 与跨对话检索

**目标**：解决 `Remember` 闭环，让不同对话与不同 Runtime 安全共享项目知识。

| 纳入项 | 优先级 | 复杂度 | 关键产出 |
|---|---|---|---|
| **GAP-08** | P1 | `high` | 项目隔离的 Shared Project Memory（含来源、核验状态、陈旧判定规则、Restricted ACP 只读投影与 SidePanel 轻量记忆抽屉） |
| **GAP-11** | P1 | `low` | `TaskList` 新增项目筛选与目标/标题检索，支持跨对话查找历史任务 |

**验收标准**：
- 两个独立项目验证零串味；源码变更后陈旧记忆不覆盖当前事实；Restricted ACP 只读投影不绕过 `restrictedRead` 边界。

---

### Wave 4 — 视觉打磨与 P3 增强

| 纳入项 | 优先级 | 复杂度 | 说明 |
|---|---|---|---|
| **GAP-14** | P2 | `low` | `ProgressPanel` 无样本时折叠为单行状态条 |
| **GAP-15** | P2 | `low` | 浅色卡片对比度、`@2xl` 分栏断点、侧栏隐藏提示、聊天 `Build v1` 卡片剥离 YAML frontmatter |
| **GAP-17** | P2 | `low` | 空 `TaskList` 启动 CTA 与 `RuntimeStatusPanel` 并排对比矩阵 |
| **GAP-16** | P2 | `medium` | Settings 内新增简洁 User Collaboration Profile |
| **GAP-18** | P3 | `high` | 复用 `VisualView.tsx` 实现自适应方案视觉预览（显式标注 Simulated Preview） |
| **GAP-19** | P3 | `medium` | 采集脱敏历史耗时样本与阶段进度以启用保守 ETA 区间 |
| **GAP-20** | P3 | `low` | 侧边栏运行/异常徽章与同项目并发任务重叠提醒 |

---

## 2. 复用分类矩阵（严格避免重建 IDE）

| 分类 | 包含项 | 核心原则 |
|---|---|---|
| **直接复用 Galaxy Code（不重建）** | IDE 三栏壳、Monaco Editor、SourceView、DiffView、File Explorer、Terminal、Git 集成、`Markdown.tsx`、`LiveMarkdown.tsx`、`VisualView.tsx`、`ApprovalPrompt.tsx`、以及 **GAP-18**（直接基于 `VisualView` 扩展） | 保持上游基线可维护，禁止另造第二套编辑器、终端、Git 或预览引擎 |
| **轻量改造现有模块** | **GAP-01**, **GAP-03**, **GAP-05**, **GAP-06**, **GAP-09**, **GAP-10**, **GAP-11**, **GAP-12**, **GAP-13**, **GAP-14**, **GAP-15**, **GAP-17**, **GAP-20** | 局部改动现有组件与 IPC DTO，遵循既有 `styles.css` 视觉体系 |
| **OmniHarness 核心自研** | **GAP-02**（Intent Alignment Engine）、**GAP-04**（Runtime 能力边界交互策略）、**GAP-07**（结构化 Cross-Runtime Handoff）、**GAP-08**（项目隔离 Shared Project Memory）、**GAP-16**（User Collaboration Profile）、**GAP-19**（历史耗时采样与 ETA） | 聚焦产品真正差异化的协作与治理层，不重复造通用工具 |

---

## 3. 风险与前置确认项

1. **真实外部 Runtime 未验证**：当前所有 B4/B5 验收与截图均为合成模型流；在宣布 OpenCode ACP 任何产品化体验“已验收”前，必须由独立的真实 Runtime 验收回合补齐证据。
2. **结构化 `ProposalVersion` 与 Python Core 迁移节奏**：在启动 Wave 2 前需明确方案模型由 TS 还是 Python 承担唯一权威，避免双重建模。
3. **范围控制提醒**：到 2027-01-12 课程交付截止前，如时间紧张，应优先保证 Wave 1 + Wave 2（核心意图对齐与诚实观测）高质量落地，Wave 4 中的 P3 项（GAP-18/19/20）可安全延后。
