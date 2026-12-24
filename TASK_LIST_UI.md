# Task List & Task Detail UI 说明

更新日期：2026-12-24 | 组件：`TaskList.tsx`、`TaskDetail.tsx`、`ProposalStatusCard.tsx`、`ProgressPanel.tsx`

---

## 1. Task List 设计

Task List 与 Galaxy Code 左侧 Chat 列表严格解耦：**一次已批准 Proposal 的实际 Build 对应一条独立 ExecutionTask**，多个任务可以共享同一个 `chatId`，不同 Runtime 也可同时执行同一聊天下的不同任务。

### 排序与分页

严格遵循 `EXECUTION_UI_CONTRACT.md` v1：

1. 按 `createdAt` 降序排列。
2. 相同时间按 `taskId` 字典序降序排列。
3. 默认每页 30 条，通过 `nextCursor` 触发 `Load more` 增量分页；游标失效时后端返回 `INVALID_ARGUMENT` 并在 UI 显示错误。

### 列表项字段

| 字段 | 展示规则 |
|---|---|
| 任务目标摘要 / 标题 | Fixture 模式使用 `FIXTURE_TASK_TITLES`；真实模式若后端暂无标题字段则显示 `{runtimeLabel} · Proposal v{proposalVersion}` |
| Task ID | 默认隐藏，避免信息拥挤；顶部 `IDs` 开关可按需显示完整 `taskId` |
| Runtime | 显示 `Galaxy Native` 或 `OpenCode ACP` |
| Proposal Version | 显示 `v{proposalVersion}` |
| 当前状态 | 状态圆点/加载指示器 + 文本标签（覆盖全部 11 种 `TaskStatus`） |
| 开始时间 / 最近更新时间 | 相对时间展示；`startedAt === null` 时显示 `Started not yet` |
| 失败提示 | `failed` / `interrupted` 显示警示图标并带 `failureReason` hover 提示 |
| 恢复处理标记 | `recovery_required` / `interrupted` 显示 `Recovery` 标记 |
| 关联 Chat 入口 | 行尾 `Open associated chat` 图标按钮 |

### 筛选与状态处理

- **状态筛选**：`All statuses` / `Active` / `Completed` / `Failed` / `Needs recovery` / `Cancelled`。
- **Runtime 筛选**：`All runtimes` / `Galaxy Native` / `OpenCode ACP`。
- **关键词搜索**：匹配标题、`taskId`、`chatId`、Runtime 名称、版本号、状态标签及 `failureReason`。
- **空状态**：区分“尚无任何执行任务”与“当前筛选条件无匹配任务”。
- **错误状态**：显示 `role="alert"` 错误卡片（含错误码与消息）以及 `Retry` 按钮。

### 多任务并存示例（Fixture）

| taskId | chatId | runtimeId | proposalVersion | status | 说明 |
|---|---|---|---|---|---|
| `task-fx-001` | `chat-fx-dashboard` | `galaxy-native` | v2 | `running` | 与 `task-fx-002` 共享同一 Chat |
| `task-fx-002` | `chat-fx-dashboard` | `opencode-acp` | v3 | `running` | Restricted ACP + 独立 Worktree |
| `task-fx-006` | `chat-fx-export` | `galaxy-native` | v1 | `cancelling` | 取消中，授权已失效 |
| `task-fx-007` | `chat-fx-export` | `opencode-acp` | v2 | `queued` | 尚未开始（`startedAt: null`） |
| `task-fx-003` | `chat-fx-auth` | `galaxy-native` | v1 | `failed` | 测试退出码非 0 |
| `task-fx-004` | `chat-fx-refactor` | `opencode-acp` | v2 | `recovery_required` | 外部进程异常退出需审查 |
| `task-fx-005` | `chat-fx-docs` | `galaxy-native` | v1 | `completed` | 已完成（简单任务免审批示例） |

---

## 2. Task Detail 布局

点击任务后在右侧面板打开详情页，头部包含：

- 窄屏返回按钮（`Back to task list`）。
- 任务标题、状态标签、Fixture 标记（如适用）。
- Runtime、`Proposal vN`、`Gen N`（`executionGeneration`）、可复制的短 `taskId`。
- 操作栏：`Refresh`、`Open Chat`、两步内联确认的 `Cancel Task`（仅在活跃且非 `cancelling` 状态可见）。

### 基础取消交互

1. 点击 `Cancel Task` 展开内联确认：`Keep` / `Confirm Cancel`（避免误触且不使用打断式弹窗）。
2. 调用 `adapter.cancelTask(taskId)`。
3. 后端返回 `cancelling` 后，隐藏取消按钮，展示明确状态说明：*Cancellation accepted and authorization invalidated. Waiting for subsequent reads to confirm completion.*
4. 若接口返回失败（如 `CONFLICT` / `UNAVAILABLE`），在头部直接显示 `Cancel failed: ...` 错误提示。

### 三个子标签页

#### Overview

- **失败 / 恢复提示框**：当存在 `failureReason` 时显示原因；若 `needsRecovery` 为 true，提醒用户先检查工作区改动再使用新批准发起新的 Build。
- **ProgressPanel**：展示运行时长、当前阶段、历史中位数、ETA（缺乏数据时明确显示 `Unavailable`）以及标注为 Unverified 的 Agent 自述计划步骤。
- **ProposalStatusCard**：展示 `proposalId`、版本号、状态、SHA-256 摘要（支持复制）、`approvalId`、绑定的 Runtime 与 Workspace 范围；简单任务（`!requiresApproval`）明确标记 `Simple task (no approval gate required)`。
- **Runtime & Workspace Binding**：展示 `runtimeId`、`capabilitySnapshotId`、`runtimeSessionId`、`workspaceId`、`worktreePath`、`baseCommit`、`executionGeneration` 与 4 个 UTC 时间戳（`createdAt` / `startedAt` / `updatedAt` / `completedAt`）。
- 当 `completedAt !== null` 时，附带说明：*`completedAt` records when the terminal status was persisted, not confirmation that all external runtime processes have exited.*

#### Execution

- 顶部并排对比两张摘要卡，避免混淆证据级别：
  - **Latest Host-Verified Event**（实线边框，来源于 `HostExecutionEvent`）。
  - **Latest Agent Self-Report (Unverified)**（虚线边框，来源于 `AgentActivity`）。
- 下方嵌入完整的 `ExecutionTimeline` 组件（详见 [EXECUTION_TIMELINE_UI.md](EXECUTION_TIMELINE_UI.md)）。

#### Changes

严格区分实际文件变化与 Agent 声称涉及的路径：

1. **Workspace-Observed Changes**（主区块）：仅来源于 `WorkspaceChangeEvent`，显示变更状态、相对路径、观测时间及 `Open Git Diff` / `View` 入口，并说明快照差异不等于宿主批准归因。Fixture 模式下禁用真实 `Open Git Diff` 按钮并提示原因。
2. **Agent-Reported Paths (Not Workspace-Verified)**（次区块，虚线边框）：列出 `AgentActivity` 中出现过的 `filePath`，明确标注未经工作区快照核验。
