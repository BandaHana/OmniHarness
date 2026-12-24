# Agent B 测试报告（Product Experience & Execution Interface）

更新日期：2026-12-24 | 分支：`agent-b-ui` | 工作树：`/Users/mirrorjiang/Projects/OmniHarness/worktrees/agent-b-ui` | 环境：macOS arm64，Node.js 24.15.0，npm 11.12.1，Vitest 3.2.7

---

## 1. 自动化测试结果

运行位置：`worktrees/agent-b-ui/galaxy-code`

命令：`npm test`（其中 `restrictedBridge.test.ts` 与 `engineObservation.test.ts` 需要本机 loopback 监听权限，在允许 loopback 监听后执行全套测试）。

| 测试类别 | 文件数 | 通过 / 总数 | 验证级别 |
|---|---:|---:|---|
| 原有后端 / 共享测试（B0–B3 + P0） | 15 | **107 / 107** | 单元测试 + 集成测试（回归无退化） |
| 新增：View Model 与排序/折叠/进度逻辑 (`tests/renderer/execution/viewModels.test.ts`) | 1 | **14 / 14** | 单元测试 |
| 新增：Data Adapter 与 IPC/Fixture 隔离 (`tests/renderer/execution/adapter.test.ts`) | 1 | **5 / 5** | 单元测试（Mock `ExecutionApi` + 内存 Fixture） |
| 新增：UI 组件静态渲染 (`tests/renderer/execution/components.test.ts`) | 1 | **6 / 6** | Fixture 组件渲染测试（`react-dom/server`） |
| **合计** | **18** | **132 / 132** | 退出码 0，失败 0 |

### 新增测试用例覆盖清单

- **Task List 与状态**：全部 11 种 `TaskStatus` 的 `isActive` / `isTerminal` / `isFailed` / `needsRecovery` / `canCancel` 映射；`createdAt` 降序 + `taskId` 降序排序；同 `chatId` 多任务并存；状态 / Runtime / 搜索筛选；Task ID 默认隐藏与开启显示；空状态；错误状态与 `Retry` 入口。
- **Task Detail**：`Overview` / `Execution` / `Changes` 三标签页渲染；`completedAt` 终态时间语义提示；基础取消按钮与 `cancelling` 状态下隐藏取消按钮并展示授权失效说明。
- **Execution Timeline**：乱序输入按 `sequence` 升序排列；`AgentActivity` / `HostExecutionEvent` / `WorkspaceChangeEvent` 三类来源与可信度标识区分；未知 `operation`（`custom.probe`）与未知 `status`（`pending_review`）原样保留且不折叠；连续低价值 `AgentActivity` 折叠与展开；`WorkspaceChangeEvent` 与 `AgentActivity` 文件路径分离。
- **Runtime Status**：全部 8 种状态（`available` / `starting` / `running` / `stopping` / `stopped` / `failed` / `restricted` / `unverified`）渲染；明确断言 `Restricted` ≠ `Failed`、`Unverified` ≠ `Available`；缺少 `capabilitySnapshot` 时不推断任何能力。
- **Progress 与 ETA**：`progress: null` 显示不可用；`startedAt: null` 时 `elapsedMs: null`；样本不足 3 条时 `etaMs: null`；Agent 自述步骤标记为 `Unverified` 且不计算百分比；具备后端进度和 `>= 3` 样本时计算有界 ETA。
- **Adapter 与契约隔离**：`FixtureExecutionDataAdapter` 强制 `isFixture: true`、支持游标分页、拒绝未知游标（`INVALID_ARGUMENT`）、按 `chatId` 筛选、幂等取消并追加 `HostExecutionEvent`；`IpcExecutionDataAdapter` 不混入 Fixture 数据、将传输异常转为 `UNAVAILABLE`、缺少快照 IPC 时返回 `unverified`。
- **ExecutionMonitorView**：Fixture 模式下渲染 `data-fixture-banner="true"` 提示条，IPC 模式下隐藏提示条。

---

## 2. TypeScript 类型检查与 Electron 构建

| 检查项 | 命令 | 结果 |
|---|---|---|
| TypeScript 类型检查 | `npm run typecheck`（`tsconfig.node.json` + `tsconfig.web.json`） | **通过**（退出码 0，0 错误） |
| Electron 构建 | `npm run build`（`electron-vite build`） | **通过**（退出码 0，主进程 / Preload / Renderer 全部产物生成成功） |

说明：沙箱环境下 `prebuild` 中的 `prepare:computer` 打印了 `swiftc` 无法写入 clang `ModuleCache` 的非致命警告（未影响 `electron-vite build` 成功完成与退出码 0）。本次未修改 `package.json` 或 `package-lock.json`。

---

## 3. 真实 Electron 运行验证与截图

使用隔离临时 `userData` 配置目录启动已编译的 `worktrees/agent-b-ui/galaxy-code`（通过临时脚本调用 `webContents.capturePage()`），验证结果：

```json
{
  "state1": { "hasBanner": true, "taskCount": 7, "hasTitle": true, "hasCancel": true },
  "state2": { "hasHostVerified": true, "hasWorkspaceObserved": true, "hasFolded": true },
  "state3": { "runtimeCardCount": 8 },
  "consoleErrors": []
}
```

- 进程正常退出（退出码 0），`consoleErrors` 为空。
- 实测截图（保存于本地临时目录，未提交至 Git 仓库）：
  - 默认侧栏布局（Overview + Progress & Timing + Proposal v2 + Fixture 提示条）：[execution-monitor-overview.png](file:///Users/mirrorjiang/.gemini/antigravity-cli/brain/94d3c085-6062-4010-89a5-7fcafd8e977f/scratch/screenshots/execution-monitor-overview.png)
  - 最大化分栏布局（Task List + Execution Timeline + 来源区分 + 折叠事件组）：[execution-monitor-timeline.png](file:///Users/mirrorjiang/.gemini/antigravity-cli/brain/94d3c085-6062-4010-89a5-7fcafd8e977f/scratch/screenshots/execution-monitor-timeline.png)
  - Runtime Status 全部 8 种状态 Fixture 与 Capability Snapshot 路由卡片：[execution-monitor-runtimes.png](file:///Users/mirrorjiang/.gemini/antigravity-cli/brain/94d3c085-6062-4010-89a5-7fcafd8e977f/scratch/screenshots/execution-monitor-runtimes.png)

> 注：以上 Electron 启动验证运行在 **Fixture 模式** 下，因为 `window.galaxy.execution` IPC 后端尚未在本分支集成，**不代表真实 Runtime 任务执行已通过验收**。

---

## 4. 新增与修改文件清单

### 新增代码（`galaxy-code/src/renderer/src/execution/`）

- `contract.ts` — `EXECUTION_UI_CONTRACT.md` v1 只读镜像类型及待扩展前端 DTO。
- `viewModels.ts` — 纯函数 View Model 映射、排序、筛选、折叠、变化提取、Progress/ETA 计算。
- `fixtures.ts` — 显式标记 `isFixture: true` 的测试数据。
- `adapter.ts` — `ExecutionDataAdapter`、`IpcExecutionDataAdapter`、`FixtureExecutionDataAdapter`。
- `executionStore.ts` — Execution Monitor 独立 Zustand store。

### 新增 UI 组件（`galaxy-code/src/renderer/src/components/execution/`）

- `statusStyles.ts`
- `ExecutionMonitorPane.tsx`
- `TaskList.tsx`
- `TaskDetail.tsx`
- `ExecutionTimeline.tsx`
- `RuntimeStatusPanel.tsx`
- `ProposalStatusCard.tsx`
- `ProgressPanel.tsx`

### 新增测试（`galaxy-code/tests/renderer/execution/`）

- `viewModels.test.ts`
- `adapter.test.ts`
- `components.test.ts`

### 最小修改现有 Renderer 文件（仅 4 个）

- `galaxy-code/src/renderer/src/store.ts`（`PanelTab` 新增 `execution` 类型）
- `galaxy-code/src/renderer/src/components/SidePanel.tsx`（新增 `openExecutionMonitorTab`、标签页图标、渲染分支与新建标签页菜单项）
- `galaxy-code/src/renderer/src/components/Sidebar.tsx`（`Customize` 下方新增 `Execution Monitor` 入口）
- `galaxy-code/src/renderer/src/components/SessionCard.tsx`（新增 `execution` 图标与快捷行）

### 新增交付文档

- `EXECUTION_MONITOR_UI.md`
- `TASK_LIST_UI.md`
- `EXECUTION_TIMELINE_UI.md`
- `RUNTIME_STATUS_UI.md`
- `B_AGENT_TEST_REPORT.md`

### 严格未改动范围核验

- 未修改 `AGENTS.md`、`package.json`、`package-lock.json`、`vitest.config.ts`。
- 未修改 `src/main/**`、`src/preload/**`、`src/shared/**`、`tests/main/**`、`tests/shared/**`。
- 未修改主工作区或 `worktrees/agent-a-core`。

---

## 5. 已知限制与待后端接入事项

1. **未连接真实 `window.galaxy.execution` IPC**：当前运行时自动回退至明确标记的 Fixture 模式；后端合入后需将 `contract.ts` 中的镜像类型替换为 `@shared/execution`。
2. **缺少真实 Runtime 状态与能力快照 IPC**：`IpcExecutionDataAdapter.listRuntimes()` 在后端提供 `listRuntimes` 前诚实返回 `unverified` 且 `capabilitySnapshot: null`。
3. **缺少 Proposal 详情关联 IPC、任务标题与历史耗时样本接口**：真机模式下默认标题为 `{runtimeLabel} · Proposal v{proposalVersion}`，进度与 ETA 诚实显示不可用。
4. **未覆盖真实模型与外部 OpenCode 任务交互**：真实取消时序、进程退出确认、Worktree Git Diff 精准跳转及实时轮询需在 Agent A/B 集成后进行端到端联调验收。
5. **非 DOM 自动化交互测试**：组件测试使用 `react-dom/server` `renderToStaticMarkup` 进行渲染断言，未引入 jsdom 或 Testing Library 依赖；真实点击交互由上述隔离 Electron 启动脚本验证了关键路径。
