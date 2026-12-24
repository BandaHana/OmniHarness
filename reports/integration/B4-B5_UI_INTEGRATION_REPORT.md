# B4/B5 UI 集成报告

**状态** `completed`

**分支** `integration/phase-b4-b5`

**验收代码** `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd`

Agent A 的 Core merge `f0b5476`、CORE-01 修复 `c098faa` 和 Agent B 原始 UI 提交 `e00ef6e` 均在分支历史中。Agent B 通过 merge `6644d39` 并入。合并前基线由 `refs/safety/integration/phase-b4-b5/pre-ui` 保留。主工作树的 `AGENTS.md` 修改与两个 Agent 工作树均已保留。

## 实施结果

| 集成项 | 实施与证据 |
| --- | --- |
| IPC 与契约 | Monitor 走 Main → Preload → `window.galaxy.execution`。共享 DTO 来自 `src/shared/execution.ts`，原有 ViewModel 映射保留。运行时摘要来自 Main，审批展示使用任务的不可变绑定。 |
| Fixture 隔离 | 开发构建设置 `VITE_EXECUTION_FIXTURES=1` 后可显式选择 Fixtures。传输异常保留错误详情。实际 Electron 注入 IPC 错误后，界面没有任务行或 Fixture 标识。 |
| 任务工作区 | Main 按任务验证目录身份，使用固定基准读取已跟踪 Git 改动。文件导航验证相对路径及其归属。Electron 在 Chat B 打开任务 A，看到 A 的 Diff，并通过 A 的变更事件打开 A 的文件。 |
| 异步隔离 | 请求序列识别过期分页和详情，取消按任务持有独立请求标识。切换来源和卸载后使旧请求失效。Renderer 回归覆盖上述行为及错误任务 ID。 |
| 证据展示 | Electron 时间线展示 AgentActivity、HostExecutionEvent 和 WorkspaceChangeEvent。只有宿主记录显示 Host Verified。不可用的 ETA 保持 Unavailable。 |

## 验证结果

- 合并后先重跑 Agent B 原有 Renderer 测试，25/25 通过。随后重跑完整 CORE-01 基线，140/140 通过。
- 最终全量 171/171 通过，覆盖 30 个 Renderer 用例与 141 个 Main/Shared 用例。Restricted ACP Bridge、读取、工作树、Native Edit 门禁和任务工作区回归均通过。
- `npm run typecheck`、`npm run build` 通过。构建仍有原有 Vite 与 CSS 优化警告。
- 隔离 Electron 通过真实 Main 创建两个任务，展示任务详情、两页真实事件、绑定目录的 Diff 和文件、取消及连接错误。模型流由本地测试提供，两个 Git 项目是临时目录。独立 Electron IPC 探针通过恢复、分页和终态重复取消检查。
- 外部模型及真实 OpenCode 服务未调用。自动化证据详见 [Security](SECURITY_REGRESSION_REPORT.json) 和 [Electron E2E](E2E_TEST_REPORT.json)。

实际应用截图：[执行时间线](screenshots/execution-timeline.png) · [任务工作区 Diff](screenshots/task-workspace-diff.png) · [取消结果](screenshots/task-cancelled.png) · [IPC 错误](screenshots/ipc-error.png)

## 保留限制

- CORE-01 的 Node 路径创建及删除 TOCTOU 竞态仍存在。磁盘 I/O 错误或中途取消仍可能让多文件补丁部分应用。
- 任务 Git Diff 只展示已跟踪文件。未跟踪路径可在工作区检查点事件中呈现。
- 历史能力详细快照、可信历史时长样本与真实外部 Runtime 行为尚未验收。运行时策略状态和宿主观测字段保持独立。
