# Execution Monitor UI 设计与实现说明

更新日期：2026-12-24 | 分支：`agent-b-ui` | 对应契约：`docs/contracts/EXECUTION_UI_CONTRACT.md` v1（来自 `agent-a-core` 提交 `a732111`）

本文档说明 OmniHarness 统一 **Execution Monitor** 的页面结构、组件关系、与 Galaxy Code 现有工作区的融合方式、数据契约消费层、Fixture 使用方式及待后端接入事项。

---

## 1. UI 页面结构

Execution Monitor 作为 Galaxy Code 现有 **SidePanel** 中的一等标签页（`PanelTab.type === 'execution'`）自然融入 IDE，未重建任何壳层、主题系统、Editor、Terminal 或 Chat UI。

入口（复用已有组件与导航位置）：

1. 左侧 **Sidebar** 中 `Customize` 下方的 `Execution Monitor` 入口。
2. SidePanel 右侧 `+` 新建标签页菜单（`NEW_TAB_MENU`）。
3. 空白标签页工具网格（`NEW_TAB_TOOLS`）。
4. 右上角 **SessionCard / OverviewCard** 的快捷入口与 Open Tabs 图标映射。

### 布局结构

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Execution Monitor   [2 running · 3 active · 2 attention · 7 total]         │
│                     [Tasks | Runtimes]  [Auto (IPC) ▾]  [Refresh]          │
│ [● Galaxy Native · Running (fixture)]  [● OpenCode ACP · Restricted ...]   │
│ ⚠ Test fixture data — not connected to live runtime execution. [Reset]     │
├─────────────────────────────┬──────────────────────────────────────────────┤
│ Task List (@2xl: 310px)     │ Task Detail (flex-1)                         │
│ - Filter tasks...           │ - Title · Status · Runtime · vN · Gen N      │
│ - [Status ▾] [Runtime ▾] ID │ - [Refresh] [Open Chat] [Cancel Task]        │
│ - Task rows                 │ - [Overview | Execution | Changes (N)]       │
│   (same chatId allowed)     │ - Tab body (Progress / Proposal / Timeline / │
│ - [Load more]               │   Workspace-observed Changes)                │
└─────────────────────────────┴──────────────────────────────────────────────┘
```

响应式行为基于 Tailwind `@container`：

- 宽屏（`@2xl` 及以上）：左侧任务列表与右侧任务详情并排显示。
- 窄屏：单栏切换，选中任务后展示详情与返回列表按钮（`Back to task list`）。

---

## 2. 主要组件关系图

```mermaid
flowchart TD
  S["Sidebar / SidePanel + Menu / SessionCard"] --> OM["openExecutionMonitorTab()"]
  OM --> SP["SidePanel (PanelTab type='execution')"]
  SP --> EMP["ExecutionMonitorPane (store-connected)"]
  EMP --> ST["useExecutionStore (Zustand)"]
  ST --> AD["ExecutionDataAdapter"]
  AD --> IPC["IpcExecutionDataAdapter (window.galaxy.execution)"]
  AD --> FX["FixtureExecutionDataAdapter (fixtures.ts)"]

  EMP --> EMV["ExecutionMonitorView (pure props)"]
  EMV --> RS["RuntimeStatusStrip"]
  EMV --> RP["RuntimeStatusPanel"]
  EMV --> TL["TaskList"]
  EMV --> TD["TaskDetail"]

  TD --> PP["ProgressPanel"]
  TD --> PC["ProposalStatusCard"]
  TD --> ET["ExecutionTimeline"]
```

核心文件清单：

- 数据与契约层：`galaxy-code/src/renderer/src/execution/`
  - `contract.ts` — 对 Agent A `EXECUTION_UI_CONTRACT.md` v1（`src/shared/execution.ts`）的只读镜像，以及尚未纳入 v1 的 `RuntimeStatusRecord` / `ProposalStatusRecord` / `HistoricalDurationSample` 前端消费 DTO。
  - `viewModels.ts` — 纯函数映射器与 View Model（`TaskSummaryView`、`TaskDetailView`、`TimelineEventView`、`RuntimeStatusView`、`ProposalStatusView`、`ProgressView`），不包含任何副作用或后端权威状态。
  - `fixtures.ts` — 显式标记 `isFixture: true` 的测试数据。
  - `adapter.ts` — `ExecutionDataAdapter`、`IpcExecutionDataAdapter`、`FixtureExecutionDataAdapter`、`createExecutionAdapter`。
  - `executionStore.ts` — 独立 Zustand store，避免污染上游 `store.ts`。
- 展示组件：`galaxy-code/src/renderer/src/components/execution/`
  - `statusStyles.ts`
  - `ExecutionMonitorPane.tsx`（同时导出纯展示 `ExecutionMonitorView` 与连接 store 的 `ExecutionMonitorPane`）
  - `TaskList.tsx`
  - `TaskDetail.tsx`
  - `ExecutionTimeline.tsx`
  - `RuntimeStatusPanel.tsx`
  - `ProposalStatusCard.tsx`
  - `ProgressPanel.tsx`
- 最小壳层接入（仅 4 个现有 Renderer 文件）：
  - `galaxy-code/src/renderer/src/store.ts`（扩展 `PanelTab` 联合类型）
  - `galaxy-code/src/renderer/src/components/SidePanel.tsx`
  - `galaxy-code/src/renderer/src/components/Sidebar.tsx`
  - `galaxy-code/src/renderer/src/components/SessionCard.tsx`

---

## 3. 数据契约使用说明

Renderer 严禁直接访问 Node.js 文件系统、子进程或后端 Repository。所有任务与事件数据仅通过 `ExecutionDataAdapter` 访问 `window.galaxy.execution`：

| IPC 方法 | 入参 | 成功数据 | UI 用途 |
|---|---|---|---|
| `execution.listTasks` | `{ projectId?, chatId?, cursor?, limit? }` | `{ items: TaskSummary[], nextCursor }` | Task List 列表与分页 |
| `execution.getTask` | `taskId` | `TaskDetail` | Task Detail 概览、绑定信息与取消状态 |
| `execution.listEvents` | `taskId, { cursor?, limit? }` | `{ items: ExecutionEventDTO[], nextCursor }` | Execution Timeline 与 Changes 视图 |
| `execution.cancelTask` | `taskId` | `TaskDetail` | 幂等取消请求，随后刷新任务与事件 |

错误响应 `{ ok: false, error: { code, message } }` 及 IPC 传输异常均原样展示，不吞掉错误，也不在 `IpcExecutionDataAdapter` 内混入任何 Fixture 数据。

当前 `agent-b-ui` 分支基于 `13507b6`，尚未合并 Agent A 的 `a732111` 提交，因此 `src/renderer/src/execution/contract.ts` 中镜像了 `EXECUTION_UI_CONTRACT.md` v1 的类型声明。集成合并后只需替换为 `import type ... from '@shared/execution'`。

---

## 4. Fixture 使用说明

- 切换方式：顶部数据源下拉菜单提供 `Auto (IPC)` 与 `Fixtures`。
  - `Auto (IPC)`：当 `window.galaxy.execution` 四个方法均存在时使用 `IpcExecutionDataAdapter`；否则明确回退至 `FixtureExecutionDataAdapter` 并显示原因：`Backend window.galaxy.execution IPC is not yet connected.`。
  - `Fixtures`：强制使用隔离的内存 Fixture。
- 显著标识：只要 `isFixture === true`，顶部固定显示 `data-fixture-banner="true"` 提示条（`Test fixture data — not connected to live runtime execution.`），且卡片与变更按钮明确标示 Fixture 状态（例如 Fixture 模式下禁用真实 `Open Git Diff`）。
- 隔离性：`FixtureExecutionDataAdapter` 构造时通过 `structuredClone` 深拷贝数据，支持在 UI 中点击 `Reset fixtures` 恢复初始状态，且单测间互不污染。
- 覆盖场景：7 个任务（含同 `chatId` 下双 Runtime 并存、`running` / `cancelling` / `queued` / `failed` / `recovery_required` / `completed`）、多来源时间线事件（含未知操作 `custom.probe`）、8 种 Runtime 状态 Fixture 以及 5 种 Proposal 状态 Fixture。

---

## 5. 待后端接入事项

1. **合并 `src/shared/execution.ts`**：集成 Agent A 分支后，移除 `contract.ts` 中的临时镜像类型。
2. **Preload 与 Main IPC 实现**：挂载 `window.galaxy.execution` 的 `listTasks` / `getTask` / `listEvents` / `cancelTask` 四个方法。
3. **Runtime 状态与能力快照查询契约**：`EXECUTION_UI_CONTRACT.md` v1 尚未包含 Runtime 列表与实时 `CapabilitySnapshot` IPC。当前 `IpcExecutionDataAdapter.listRuntimes()` 在缺少 `execution.listRuntimes` 时诚实返回 `status: 'unverified'`、`capabilitySnapshot: null`。
4. **Proposal 状态关联查询**：目前在 `TaskDetail` 缺少独立 Proposal 状态 IPC 时，从 `TaskDetail` 的 `proposalId`、`proposalVersion`、`proposalContentHash`、`approvalId` 降级构造只读 `Bound to Approval` 视图。
5. **任务标题 / 目标摘要**：`TaskSummary` v1 未包含 `title` 或 `goalSummary`，真实模式下默认展示 `{runtimeLabel} · Proposal v{proposalVersion}`。
6. **历史耗时与真实进度**：`TaskSummary.progress` 在 v1 固定为 `null`，且无历史耗时样本接口；UI 严格展示“Unavailable”。
7. **实时订阅或轮询策略**：当前支持手动刷新与取消后自动 `refreshSelectedTask()`，后续可按 Agent A 约定加入轻量轮询或事件通知。
8. **Git Diff 精准定位**：`Changes` 标签页中的 `Open Git Diff` 当前复用 `createPanelTab('review', root)` 或 `openFile(target)`，后续可接入基于 `baseCommit` 与 `worktreePath` 的精确 diff 视图。
