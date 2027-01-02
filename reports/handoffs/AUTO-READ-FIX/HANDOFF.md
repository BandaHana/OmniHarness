# AUTO-READ-FIX 交接文档

结论：**建议合并（READY TO MERGE）**，状态：`review_required`。

独立分支 `fix/auto-read-approval`（工作树 `worktrees/auto-read-approval`，基于 `main` `72e90e1`）。未合并至 `main`，未推送至 GitHub，未修改 `AGENTS.md`，未删除历史归档，未启动 B8。详见 [结构化报告](../../agents/integration/AUTO-READ-FIX.json) 与 [证据目录](../../evidence/AUTO-READ-FIX/)。

## 1. 根因确认（基于真实 `agy acp 1.6.7` 抓包与基线复现）

1. **主因（`galaxy-code/src/main/engines/acp.ts` `isBridgeCall`）**：
   - Antigravity 通过包装工具 `name: "call_mcp_tool"` 调用 `galaxy` MCP 工具，在发送 HTTP `tools/call` 之前先发出 `session/request_permission`，载荷为 `kind: "execute"`、`title: "MCP Tool Read/List/Grep/Glob"`、无 `_meta`，并将真实身份放在 `rawInput`/`args` 的 `{ ServerName: "galaxy", ToolName: "Read", Arguments: { ... } }` 中。
   - 旧 `isBridgeCall()` 仅检查 `title` 是否含 `"galaxy"` 及 `_meta`，无法识别该结构化包装，导致 `applyToolCall` 将其误判为 `tool: "bash"`（空命令、`sessionKey: null`），`session/request_permission` 在 `Auto` 模式无 OpenRouter key 时**逐条弹窗审批**（6 次只读调用触发 6 次审批 + 6 条重复伪造 `bash` 时间线项），而 `Edit`/`Bash`/越界 `Read` 会被重复闸门。
   - 抓包同时证实第三方 MCP（`ServerName: "other_srv"`, `ToolName: "Read"`）发出完全相同的 `title: "MCP Tool Read"` 与 `kind: "execute"`，因此**禁止仅凭标题推断只读权限**（未移植 `1261602` 的 `inferredReadKind`/`workspaceRead`）。
2. **次因（`galaxy-code/src/main/agent/approval.ts` `outsideReadApproval`）**：
   - 旧 `outsideReadApproval()` 仅做同步词法路径判断，未解析符号链接（`realpath`/`physicalPath`），且对空/无效/缺失路径未 fail closed。`galaxy` MCP 只读调用回归 `bridge.ts` → `runTool()` 后，必须由 `outsideReadApproval()` 严格拦截符号链接越界、断链及非法路径。

## 2. 修改文件与范围

未直接 merge 或 cherry-pick `1261602`，最小化修改以下 6 个源码文件及 2 个测试文件（提交 `9b335ba`）：

- `galaxy-code/src/main/engines/acp.ts`：`mcpServerList` 跳过与 `galaxy` 同名的用户外部 MCP 防冒充；`isBridgeCall` 支持 `call_mcp_tool` 结构化 `{ ServerName, ToolName }` 校验并严格匹配当前 `handle.toolCatalog`（`rawInput` 与 `args` 同时存在时须完全一致）；`if (restricted)` 保持在 `isBridgeCall` 之前；非受限、非 bridge 相同 `(toolCallId, fingerprint)` 增加 `permissionDecisions` 去重；仅对协议级 `call.kind === 'read' || 'search'` 且非 `call_mcp_tool` 设置 `verifiedReadOnly: true`。
- `galaxy-code/src/main/agent/approval.ts`：新增 `extractReadPaths`、`isPathInsideWorkspace`、`isVerifiedAutoWorkspaceRead`；`outsideReadApproval` 升级为异步并执行 `realpath` / 符号链接 / 断链 / 空或 NUL 路径 fail-closed；`gate()` 的 `readsOnlyInProject` 增加 `!request.requireUser` 保护；仅在 `mode === 'auto'` 且 `!requireUser && verifiedReadOnly === true && 非受限工作树 && 工作区身份一致` 时自动放行工作区内明确路径的只读操作。
- `galaxy-code/src/main/tools/types.ts`、`index.ts`、`fs.ts`、`galaxy-code/src/main/engines/claude.ts`：将 `DirectToolDef.approval` 兼容异步 `Promise`，`Read`/`NotebookRead` 传 `{ requirePath: true }`。
- `galaxy-code/tests/main/engines/acpDogfoodFixes.test.ts`：新增 `call_mcp_tool` 正常/冒充/冲突/受限空目录单测，收紧 `if (restricted)` 顺序断言范围至 `session/request_permission`。
- `galaxy-code/tests/main/agent/autoReadApproval.test.ts`：新增工作区连续读、符号链接越界、断链、空/非法路径、Ask 模式、`requireUser`、工作区身份不匹配、受限工作树及 Controlled Edit 强制审批回归测试（6/6 通过）。
- `galaxy-code/src/main/services/bridge.ts`：已具备 `readOnlyHint`、`handle.toolCatalog`、`assertRestrictedBridgeCall` 和 `runTool`，无需改动。

## 3. 真实 Antigravity (`agy acp 1.6.7`) 修复前后对比

| 场景（Auto 模式，无 OpenRouter Key） | 修复前 (`72e90e1`) | 修复后 (`9b335ba`) |
| --- | --- | --- |
| 连续 6 次工作区 `Read`/`List`/`Grep`/`Glob` 审批次数 | **6 次**（全误判为 `bash`） | **0 次**（全部准确返回结果） |
| 连续 6 次工作区调用时间线工具条目数 | **16 条**（含 6 条重复伪造 `bash` 项） | **6 条**（0 条重复） |
| 工作区外读取 `../outside/secret.txt` + 符号链接越界 `escape.txt` | — | **2 次**（各 1 次，均拒绝，无 `SECRET_TOKEN_999` 泄露） |
| 工作区 `Edit alpha.txt` | — | **1 次**（拒绝，`alpha.txt` 未修改） |

证据文件：`repro-before-fix.json`、`live-after-fix-reads.json`、`live-after-fix-outside.json`、`live-after-fix-edit.json`、`before-after-comparison.json`（均已脱敏，无本机 `/Users/` 路径）。

## 4. 自动化验收结果

| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| TypeScript 类型检查 | `cd galaxy-code && npm run typecheck` | exit 0，通过 |
| 全量 Vitest 测试 | `cd galaxy-code && npm test` | exit 0，**59 passed \| 1 skipped (60)**，**401 passed \| 2 skipped (403)**，0 failed |
| Electron 构建 | `cd galaxy-code && npm run build` | exit 0，通过（嵌套沙箱下 `computer-helper.swift` 打印非致命缓存警告） |
| 启动器测试 | `node --test tests/open-omniharness.test.mjs` | exit 0，**6/6 通过** |
| Diff 空白检查 | `git diff --check` | exit 0，通过 |

说明：跳过的 2 项为需显式 `OMNI_TEST_OPENCODE` 的 `governedOpenCode.test.ts` 与 `restrictedSandbox.test.ts` 中 1 个非 macOS 用例。本次真实验收通过直接驱动生产 `runAcp`/`bridge`/`runTool`/`gate` 连接真实 `agy acp 1.6.7` 完成；未启动 Electron 桌面 GUI 进行人工点击。

## 5. Git 状态与提交

- 基线：`main` (`72e90e1`)
- 分支：`fix/auto-read-approval`
- 工作树：`worktrees/auto-read-approval`
- 代码提交：`9b335ba` (`9b335ba597201bd27aa02b1c18bb652bb3aa86b4`)
- 报告与证据提交：紧随其后的独立 `docs(auto-read-fix)` 提交

## 6. 剩余风险与观察项

- **既有行为记录（未修改）**：`acp.ts` 在非受限 ACP 回合中向 `ToolEnv` 硬编码传递 `runtimeId: 'opencode-acp'`，导致 `editTool.prepare` 按 `workspaceOnly` 省略 `sessionKey`（本次 `Edit` 实测 `sessionKey: null`），属既有设计未在本 Bug 修复中改动。
- **兼容性 Fail-closed**：若未来 `agy` 修改 `call_mcp_tool` 字段结构，`isBridgeCall` 将自动回退至原有审批流程（不会静默放行）。
- **人工 GUI 点击**：未运行 Electron 桌面 UI 人工点击验收；已通过生产代码路径 + 真实 `agy acp` 完整覆盖。

## 7. 合并建议与后续步骤

**建议合并至 `main`**。所有预期行为、安全边界（Restricted ACP、符号链接、工作区外、Ask、`requireUser`、Controlled Edit、防标题误判）、真实 `agy acp` 修复前后对比及全量自动化检查均已闭环通过。

当前已完成并停止，等待项目所有者审查决定；可在新会话中继续审查或合并流程。
