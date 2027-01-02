# AUTO-READ-FIX-FINAL 交接文档

结论：**建议合并（READY TO MERGE）**，状态：`review_required`。

基于 `fix/auto-read-approval`（前序提交 `9b335ba` / `4e8efd4`，`main` 基线 `72e90e1`），保留全部 `AUTO-READ-FIX` 历史报告与证据不变。未合并 `main`、未推送 GitHub、未修改 `AGENTS.md`、未启动 B8。详见 [结构化报告](../../agents/integration/AUTO-READ-FIX-FINAL.json) 与 [证据目录](../../evidence/AUTO-READ-FIX-FINAL/)。

## 1. 三项 P1 修复摘要（代码提交 `fcc55af`）

| 优先级 | 问题 | 修复结果 |
| --- | --- | --- |
| P1-1 | `isBridgeCall()` 原先优先判断 `title`，可能忽略冲突的结构化身份 | 重构为**结构化身份优先**：`call_mcp_tool`（双端一致 + 目录精确匹配 + 交叉校验 `_meta`/`title`）→ 拒绝非 `call_mcp_tool` 携带 `ServerName`/`ToolName` → `_meta`（校验 `valid`/server/tool + 交叉校验 `name`/`title`）→ 显式 `name`（禁止 `title` 覆盖具体非 bridge `name`）→ 仅当完全无结构化身份时回退 `title`。任意冲突或畸形字段一律 `return false`。新增 `isBridgePermissionCall()`，确保记录过的 `bridgeCallIds` 在收到带冲突身份字段的权限请求时 fail closed。 |
| P1-2 | 非 Bridge ACP 调用仅凭 `kind === 'read' \| 'search'` 就设置 `verifiedReadOnly` | 移除 `acp.ts` `session/request_permission` 中的 `verifiedReadOnly` 赋值，非 Bridge ACP 调用完整保留原有 `gate()` 审批流程（不信任外部运行时自报 kind）；同时加固 `approval.ts` `extractReadPaths()` 同步检查 `action.args`。 |
| P1-3 | 审批结果缓存覆盖非只读操作，且指纹未包含 `args` | 新增递归键排序 `canonicalValue()` 与 `acpPermissionFingerprint()`（覆盖 `name`、`kind`、`title`、`rawInput`、`args`、`_meta`、`locations`、`content`、`permissionMode`、`cwd`）；用 `createInFlightPermissionTracker()` 替代原结果缓存，仅合并**并发中的相同在途请求**，并在 `.finally()` 立即清理，结算后绝不复用任何审批决定。 |

- **补充加固（`d2edf87`）**：`isBridgeCall()` 增加 `{ allowTitleFallback?: boolean }` 选项；`isBridgePermissionCall()` 与 `applyToolCall()` 的 `bridgeCallIds` 记录均传 `{ allowTitleFallback: false }`，纯标题匹配仅保留用于时间线展示去重；`session/request_permission` 在非 bridge 路径先清理 `skipped` 并以 `allowTitleDedupe = false` 调用 `applyToolCall`，确保纯标题权限请求始终进入 `gate()`。

## 2. 修改文件

- `galaxy-code/src/main/engines/acp.ts`
- `galaxy-code/src/main/agent/approval.ts`
- `galaxy-code/tests/main/engines/acpDogfoodFixes.test.ts`（新增 P1-1 全组合冲突与复用 `callId` 用例、P1-2 禁止非 bridge 传递 `verifiedReadOnly` 源码断言、P1-3 `args`/`_meta`/`content`/`permissionMode`/`cwd` 指纹与在途去重/结算不缓存用例）
- `galaxy-code/tests/main/agent/autoReadApproval.test.ts`（补充省略 `verifiedReadOnly` 的 `read`/`search` 仍需审批、`action.args` 越界路径被拦截用例）

## 3. 自动化与真实 `agy acp 1.6.7` 验收结果

- **TypeScript (`npm run typecheck`)**：exit 0，通过。
- **全量 Vitest (`npm test`)**：exit 0，**59 passed \| 1 skipped (60)**，**404 passed \| 2 skipped (406)**，0 failed。
- **Electron 构建 (`npm run build`)**：exit 0，通过（嵌套沙箱下 `computer-helper.swift` 打印非致命缓存警告）。
- **启动器测试 (`node --test tests/open-omniharness.test.mjs`)**：exit 0，**6/6 通过**。
- **Diff 检查 (`git diff --check`)**：exit 0，通过。
- **真实 `agy acp 1.6.7` 复验（Auto 模式、无 OpenRouter key）**：
  - 连续 6 次工作区 `Read`/`List`/`Grep`/`Glob`：**0 次审批**（修复前 `72e90e1` 为 6 次），0 条重复伪造 `bash` 项（6 条真实 bridge 调用），3 个 token 全部准确返回。
  - 工作区外 `../outside/secret.txt` + 符号链接越界 `escape.txt`：**2 次审批**（各 1 次，均拒绝，`leakedSecret: false`）。
  - 工作区 `Edit alpha.txt`：**1 次审批**（拒绝，`alphaUnchanged: true`）。

所有证据 JSON 已确认不含本机用户目录前缀。

## 4. Git 状态与提交

- 分支：`fix/auto-read-approval`（`main` 基线 `72e90e1`）
- 本轮代码提交：`d2edf87`（限制纯标题匹配仅用于时间线去重，严禁作为审批放行依据）
- 前序提交：`9b335ba`（首轮修复）、`4e8efd4`（首轮报告与证据）、`fcc55af`（三项 P1 加固）、`5ae55a3`（P1 报告与证据）
- 本轮报告与证据提交：紧随其后的独立 `docs(auto-read-fix-final)` 提交

## 5. 剩余风险与合并建议

- 既有行为（未改动）：`acp.ts` 在非受限 ACP 回合向 `ToolEnv` 传递 `runtimeId: 'opencode-acp'`，`Edit` 实测 `sessionKey: null`（仍正常触发 1 次审批）。
- 非 Bridge ACP 调用（如外部运行时原生 `read_file`）不再仅凭 `kind: 'read'/'search'` 跳过 `gate()`，若未配置 OpenRouter key 会按安全策略弹出审批。
- 未执行 Electron 桌面 GUI 人工点击验收；已通过生产代码栈直连真实 `agy acp 1.6.7` 完整验证。
- **建议合并至 `main`**。当前已停止，等待项目所有者审查。
