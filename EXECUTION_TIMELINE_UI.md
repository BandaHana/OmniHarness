# Execution Timeline UI 说明

更新日期：2026-12-24 | 组件：`ExecutionTimeline.tsx` | 逻辑：`viewModels.ts`

---

## 1. 设计目标

Execution Timeline 将单次 `ExecutionTask` 的事件流呈现为可读、可分层、可区分可信度的执行轨迹，避免把所有事件平铺成没有层级的原始日志，也绝不把 Agent 自述显示为宿主已验证事实。

---

## 2. 排序与分页

- 所有事件通过 `sortTimelineEvents()` 按 `sequence` 升序排列（从 1 开始）；`sequence` 相同时按 `timestamp` 升序、`eventId` 升序兜底。
- 即使输入数组乱序到达，视图仍保证顺序稳定。
- 分页支持 `Load more events`，依赖 `EXECUTION_UI_CONTRACT.md` v1 的 `nextCursor` 游标语义。

---

## 3. 三类事件来源的视觉与语义区分

| eventType | source | evidence | UI 标签 | 证据说明 | 视觉样式 |
|---|---|---|---|---|---|
| `HostExecutionEvent` | `host` | `host-recorded` | `Host Verified` | `Host-recorded` | 实线强边框（`border-line-strong bg-elev`）+ 盾牌图标 |
| `WorkspaceChangeEvent` | `workspace-checkpoint` | `observed` | `Workspace Observed` | `Checkpoint observed` | 蓝色细边框（`border-link/25 bg-link/5`）+ Diff 图标 |
| `AgentActivity` | `native-agent` / `acp-runtime` | `reported` | `Agent Report` | `Unverified self-report` | 弱化背景（`border-line bg-bg`）+ 虚线来源标签 + 机器人图标 |

**防混淆约束：**

- 只有 `HostExecutionEvent` 的 `isHostVerified` 为 `true`。
- `WorkspaceChangeEvent` 证明快照之间存在差异，但不自动归因给某条 Agent 调用或某次宿主批准。
- `AgentActivity` 仅代表模型请求或 ACP 工具上报，UI 不将其渲染为已通过宿主验证或磁盘已变更。

---

## 4. 低价值事件折叠策略

顶部工具栏提供来源筛选器（`All sources` / `Host` / `Workspace` / `Agent`）以及折叠开关（`Folding low-value events` / `Show all events`，默认开启）。

**允许折叠的事件（同时满足以下全部条件）：**

1. `eventType === 'AgentActivity'`。
2. `operation` 属于低价值探索/心跳操作集合：`agent.analysis`、`agent.heartbeat`、`tool.read`、`tool.grep`、`tool.glob`、`tool.list`。
3. `status` 不属于关键/异常状态集合（如 `denied`、`failed`、`error`、`cancelled`、`interrupted`、`recovery_required`、`awaiting-approval`、`allowed`、`approved`、`rejected`、`revoked`）。

**绝对禁止折叠的事件：**

- 任何 `HostExecutionEvent`（包括任务启停、权限允许/拒绝、工具执行、取消、失败）。
- 任何 `WorkspaceChangeEvent`。
- 任何错误、拒绝、取消、中断、恢复相关状态。
- `agent.start`、`agent.complete`、`runtime.error`。
- 任何未知/可扩展的 `operation`（如 `custom.probe`），保持默认可见以避免隐藏未来关键信号。

当连续出现 2 条及以上可折叠事件时，合并为可展开的摘要条（例如：`3 low-value agent events folded (#3–#5)`），点击可就地展开或收起该组全部事件。

---

## 5. 错误详情与可扩展字段

- 存在 `metadata.error` 或异常状态附带 `result` 时，自动展开 `Error details` 区域，以等宽字体完整展示错误内容，支持文本选择复制。
- 其他标量 `metadata` 字段收折在 `Metadata` 展开区中，避免噪音干扰主时间线。
- 已知 `operation` 映射为易读标题（如 `tool.edit` → `Edit file`、`fs.write_text_file` → `Direct ACP file write`），同时保留原始 `operation` 字符串；未知 `operation` 与未知 `status` 原样显示。
- 严禁通过统计事件条数推导进度百分比或剩余时间（ETA）。
