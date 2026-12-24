# B4/B5 Integration Handoff

**状态** `completed`

**分支** `integration/phase-b4-b5`

**验收代码提交** `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd`

## 交付与 Git

- Agent A `8f79948` 通过 `f0b5476` 进入集成历史。CORE-01 修复 `c098faa`、历史证据 `80e3bf1` 保留。
- Agent B `563934b` 通过普通 merge `6644d39` 进入集成历史，原始 UI `e00ef6e` 保留。
- 合并前基线固定在 `refs/safety/integration/phase-b4-b5/pre-ui`。独立 Agent 工作树干净，主工作树仅保留用户既有的 `AGENTS.md` 改动。集成继续留在本地分支。

## 真实 IPC 与行为

Monitor 查询任务及事件，通过 Main 取消任务并重取持久化状态。运行时摘要和策略来自 Main，方案状态来自任务绑定。Fixture 只有在配置了 `VITE_EXECUTION_FIXTURES=1` 的开发构建中手动选择才启用。缺失或失败的 IPC 显示错误。任务级请求隔离覆盖分页、取消、选择切换、来源切换与卸载。

Main 在工作区审阅和文件导航前验证任务绑定的目录身份。Git Diff 使用该任务基准，界面独立显示工作区检查点、Agent 自述和宿主记录。取消在同一任务 ID 上幂等，尚无法确认外部进程停止时显示 Recovery Required。

## 证据

- Agent B 原始 25/25、CORE-01 原始 140/140、最终全量 171/171 通过。TypeScript typecheck 与 Electron build 通过。
- 隔离 Electron 验收中，两个 Build 经审阅和批准后由 Main 创建任务。验收覆盖真实任务列表、详情、三类事件、事件翻页、跨任务选择、任务文件与 Diff、取消及 IPC 失败。模型流使用本地测试响应。恢复由独立 Electron IPC 探针验证。
- 外部模型与真实 OpenCode 调用未运行。[集成报告与截图](../../integration/B4-B5_UI_INTEGRATION_REPORT.md)

## 后续评审

CORE-01 路径创建或删除 TOCTOU 与多文件补丁部分应用仍开放。Git Diff 仅展示已跟踪文件。评审时可复验截图与 JSON 证据。下一阶段须另行授权，可由新会话读取本交接、共享契约及实际 Git 历史后再开始。
