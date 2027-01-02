# B7.5-C6 交接文档

状态：`review_required`。独立分支 `fix/b75-c6` 基于 `fix/b75-c5` (`e439dac`) 创建，工作树位于 `/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c6`。未合并至 `main`，未推送至 GitHub，未修改 `AGENTS.md`，未自动进入 B8。详见 [结构化报告](../../agents/integration/B75-C6.json)、[集成计划](INTEGRATION_PLAN.md) 与 [证据目录](../../evidence/B75-C6/)。

## 1. 实际实现状态

- **C6-01 Runtime 切换立即撤销旧批准（方案 A，P0）**：已完成并通过单元/集成/真实 Electron 验收。
- **C6-02 Claude 提醒遗漏与统一确认入口（P0）**：已完成并通过 9/9 单测及真实 Electron `/side`、`/btw`、取消切换、重启恢复验收。
- **C6-03 工作区与授权绑定专项复核（P0）**：已查明 C5 证据全部疑点，主进程已显式拒绝变更已有会话 `workspace`/`worktree`，并通过双真实 Git Worktree 集成测试与实时 Electron 验证。
- **C6-04 重启后配置指纹稳定性（P1）**：已修复进程随机密钥导致的指纹漂移，通过模拟重启单测及真实 Electron 重启验证（指纹完全一致且 `canBuildAfterRestart: true`）。
- **C6-05 共享记忆真实验收闭环（P1）**：已通过 macOS `AXUIElement` 合法点击原生 `dialog.showMessageBox` 在真实 Electron + Codex + OpenCode 中完整闭环场景 A/B/C/D。
- **C6-06 Dogfood 已知体验修复整合（P1）**：已选择性移植上下文窗口识别与展示、工作前意图对齐轻量引导、MCP 只读注解与严格 `isBridgeCall`；基于安全红线明确暂缓 `workspaceRead` / `inferredReadKind`。
- **C6-07 全量回归与集成准备（P0）**：全量自动化测试、构建、启动器测试、真实 Electron 回归、干净 `git archive` 检查与 B8 集成方案均已完成。

## 2. 已确认产品决策及落实情况

1. **Runtime 切换撤销采用方案 A**：已在 Electron Main Process `manager.update()` 与 `ProposalManager.revokeUnusedForRuntimeChange()` 中落实；在事务锁内先持久化撤销（`reason: 'runtime_changed'`）再切换 Harness/modelKey，落盘失败 fail closed；切回完全相同的 Runtime/模型/配置/工作区不恢复旧批准；保留原始方案、历史审批、已消费批准及执行证据。
2. **Claude 真实推理继续跳过**：未要求或读取任何 Anthropic API 凭据；保留 Claude Agent SDK 支持，持续显示「实验性 · 未经真实验证」，未将其标记为已真实验证。

## 3. 基线分支与全部新提交

- 基线分支与提交：`fix/b75-c5` (`e439dac`)
- 当前分支与工作树：`fix/b75-c6` (`/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c6`)
- 代码提交：
  - `756d655`：`fix(c6): revoke unused approvals on runtime switch, close Claude gaps and reject workspace mutation`（C6-01 / C6-02 / C6-03）
  - `8211f1d`：`fix(c6): persist profile-scoped HMAC key for stable cross-restart configuration fingerprints`（C6-04）
  - `0b3e225`：`feat(c6): port safe dogfood fixes for context window, alignment hints and MCP bridge metadata`（C6-06）
- 文档与证据提交：紧随其后的独立 `docs(c6)` 提交（仅包含报告、交接、集成计划与 `reports/evidence/B75-C6/`）。

## 4. 修改文件及职责

- **共享契约**：`src/shared/proposals.ts`（`ApprovalRevocationReason` 与 `ApprovalRecord.reason`）、`src/shared/types.ts`（`ChatUsage.contextWindow`）。
- **主进程核心与治理**：
  - `src/main/omniharness/collaboration/proposalModel.ts`、`proposalManager.ts`（向后兼容的 `reason` 字段与事务内 `revokeUnusedForRuntimeChange`）。
  - `src/main/agent/manager.ts`（`async update()` 原子撤销、并发锁校验、显式拒绝变更 `workspace`/`worktree`、切换模型清空 `contextWindow`、改用 `persistentFingerprint`）。
  - `src/main/omniharness/runtime/capabilityModel.ts`、`persistentFingerprint.ts`（新增 profile 级 `0o600` HMAC 密钥持久化）。
  - `src/main/omniharness/governance/executionGovernance.ts`（`workspaceId` 改用 `persistentFingerprint`）。
  - `src/main/agent/session.ts`、`engines/codex.ts`、`engines/claude.ts`、`engines/acp.ts`、`services/bridge.ts`（上下文窗口提取、`MODE_NOTES.plan`、`gatherContext` 传 `mode`、MCP `readOnlyHint`、严格 `_meta` `isBridgeCall`）。
- **Renderer 界面**：
  - `src/renderer/src/components/RuntimeSwitchConfirmModal.tsx`（新建）、`App.tsx`（挂载）。
  - `src/renderer/src/store.ts`（切换确认弹窗状态、并发确认不挂起、`openSideChat` 返回 `Promise<boolean>` 拦截 Claude、`draft` 确认严格隔离）。
  - `src/renderer/src/components/Composer.tsx`（`/side`、`/btw`、`/compact` 拦截与草稿保留、`submittingRef` 防重入、`resolveContextSize` 与超限诚实提示、累计消耗分离、工作前对齐提示）。
  - `src/renderer/src/components/PlanReview.tsx`、`IntentPreviewPanel.tsx`（监听 `modelKey`、展示 `runtime_changed` 撤销提示与重新批准入口、手工合并 `planWritePath` 并完整保留 C4 `TaskPermissionControl`）。
- **测试**：新增 `runtimeSwitchRevocation.test.ts`、`workspaceAuthorizationBinding.test.ts`、`fingerprintStability.test.ts`、`acpDogfoodFixes.test.ts`、`dogfoodFixes.test.ts`；扩充 `claudeUnverified.test.ts`；适配 3 处 `await manager.update`。

## 5. 自动化测试结果

- `cd galaxy-code && npm test`（启用 macOS `sandbox-exec`）：**退出码 0，58 passed | 1 skipped (59)，384 passed | 2 skipped (386)，0 failed**。跳过：`governedOpenCode.test.ts`（需显式开启）与 `restrictedSandbox.test.ts` 1 个非 macOS 用例。
- `cd galaxy-code && npm run typecheck`：**退出码 0，通过**。
- `cd galaxy-code && npm run build`：**退出码 0，通过**（标准沙箱下 `computer-helper.swift` 打印非致命编译缓存警告，主产物完整构建）。
- `node --test tests/open-omniharness.test.mjs`：**退出码 0，6/6 通过**。
- `git diff --check fix/b75-c5`：**退出码 0，通过**。

## 6. 真实 Runtime 验收结果

在隔离项目 `/private/tmp/omniharness-c6-live/project` 与隔离 profile `/private/tmp/omniharness-c6-live/profile` 中验证（结束后无残留测试进程）：

- **场景 1（Runtime 自动撤销）**：Codex 批准 `c6bc28ee` → UI 切 OpenCode 确认撤销弹窗 → 立即 `revoked`（`reason: runtime_changed`, `canBuild: false`）→ 切回相同 Codex 仍 `revoked`、旧 `approvalId` 被拒 → 重新批准得新 `approval2Id: 5aa0dbb6`（历史 `approve → revoke → approve`）→ Build 成功读出 `ORBIT-741`。
- **场景 2（取消切换）**：Codex 有效批准 → 尝试选 Claude 弹未验证弹窗 → 取消 → 保持 Codex 且 `canBuild: true`。
- **场景 3（OpenCode 只读）**：真实读出 `ORBIT-741`，`token.txt` 未变，工作区干净。
- **场景 4（Codex 受控编辑，`permissionMode: 'auto'`）**：拒绝（`hasSessionBypass: false`、`tool.Edit denied` 事件、文件不变）→ 允许（精准修改为 `ORBIT-852\n`）→ 重复消费批准被拒。
- **场景 5（Claude `/side`、`/btw`、重启恢复）**：均触发强提醒弹窗，取消后完整保留原始输入（中英文深浅色主题均已截图），未创建空白侧边会话；重启后恢复历史会话首次发送触发 `session-resume` 弹窗并保留输入（未发任何消息）。
- **场景 6（取消与重启恢复）**：运行中 OpenCode 任务取消 → `recovery_required`、`termination: unconfirmed`、旧批准不可复用；同项目独立 Codex 任务 `completed`（读出 `CEDAR-219`）；重启后 9 个历史任务完整恢复并在智能体监控正确显示「需恢复」。
- **C6-06 真实上下文窗口**：Codex 完成对话实时显示 `10,971 / 258,400 tokens（4%）` 及单独统计的会话累计消耗（`c6-06-codex-context-window.png`）。

## 7. Claude 未验证状态

- `status`: `skipped`（用户确认跳过，无 Anthropic API 凭据）
- `validation_state`: `unverified`
- `release_blocking`: `false`
- 所有入口保持「实验性 · 未经真实验证」与强提醒拦截。

## 8. 工作区授权调查结论

- C5 中 `changedWorkspace_canBuild: true` 源于旧 `manager.update()` 白名单静默忽略 `workspace`/`worktree` 字段（实际身份未变）。C6 已改为显式抛出错误拒绝修改，并经真实 Electron 验证（`c_wZH7MtnnL99x` 拒绝后仍为 `local` 且 `canBuild: true`）。
- C5 中 `changedPermissionModeToAuto_canBuild: true` 源于 Codex `hostEditFingerprint` 与 `chat.permissionMode`（auto/ask）解耦，受控编辑强制 `requireUser: true`；而 OpenCode/Native 的指纹包含 `permissionMode`。
- C5 中 `v2Created: false` 为脚本断言字段与 `revisePermission` 实际结果（`v2Version: 2`, `v1ApprovalStatusAfterRevision: superseded`）命名不一致所致。
- `workspaceAuthorizationBinding.test.ts` 在两个真实 Git Worktree 上验证指纹互斥、跨工作树批准复用拒绝及就地篡改路径 fail closed。

## 9. 配置指纹调查结论

- C5 重启后指纹漂移的根因为 `capabilityModel.ts` 中 `opaqueFingerprint()` 使用进程级随机密钥 `randomBytes(32)`。
- C6 新增 `persistentFingerprint()`（密钥存放在 `<userData>/omniharness/fingerprint.key`，权限 `0o600`），保留全部授权绑定字段。
- 真实 Electron 重启验证：未消费 Codex 批准 `c_wZH7MtnnL99x` 重启前后指纹完全一致（`87d50d7492baa1fb192cd16a68f114258c0b81b1c72ca16f0f16e36b4b524473`），`canBuildAfterRestart: true`；自动撤销批准 `c_45TnMjikhkV-` 重启后仍为 `revoked`（`reason: runtime_changed`）。

## 10. 共享记忆验收情况

- 在当前环境下通过 `AXIsProcessTrusted() = True` 与 `ApplicationServices` `AXUIElement` 合法点击 Electron 原生 `dialog.showMessageBox`（`取消/确认`），未绕过或修改任何弹窗逻辑。
- **场景 A（选择性授权）**：Codex 仅收到 `LOTUS-418`，OpenCode 仅收到 `AMBER-729`，均未越界。
- **场景 B（分发前撤销）**：授权后发送前撤销，`audits` 保持 `1 → 1`，Codex 回复 `NONE`。
- **场景 C（Codex → OpenCode 携带记忆交接）**：准备独立受限工作树、生成未批准独立方案，批准后 OpenCode 读取 `ORBIT-741` 并仅看到 `AMBER-729`（未看到 `LOTUS-418`）。
- **场景 D（重启撤销持久化）**：关闭 `opencode-acp` 共享后重启 Electron，`sharingAfterRestart: ["codex-app-server"]`，重新 `grant` 被主进程拒绝（`Runtime sharing is not allowed.`）。
- 原生弹窗截图已裁剪至 Electron 窗口区域，去除无关桌面/终端内容。

## 11. Dogfood 修复整合范围

- **已移植（安全兼容）**：上下文窗口识别与诚实展示（不掩盖 >100%、未知窗口提示、累计值分离、换模型清空）、工作前对齐提示、`PlanReview.tsx` 手工合并（支持 `present` 识别并保留 C4 权限控件与 C6-01 撤销提示）、`bridgeToolDescriptor` 只读注解与严格 `isBridgeCall`（保持在 `if (restricted)` 之后）。
- **明确暂缓**：`approval.ts:workspaceRead`、`acp.ts:inferredReadKind`/`isWorkspaceReadCall`（仅凭标题词匹配推断只读且空路径放行，未校验 `!request.requireUser`）。

## 12. 未完成问题和风险

- **P1**：未在完全空依赖环境中执行全新联网 `npm ci`（当前验证复用了 `package-lock.json` 完全一致的既有 `node_modules`）。
- **P2**：原生交接确认框直接展示完整 JSON，内容较长时会超出窗口高度，建议 B8 改为结构化摘要。
- **P2**：Auto 模式只读重复审批暂缓，待后续明确工具身份与 `requireUser` 策略后再做。
- **P2**：`computer-helper.swift` 在标准沙箱下预构建打印非致命缓存警告。
- **平台限制**：Codex/OpenCode 受治理隔离仅限 macOS（非 macOS fail closed）；OpenCode 网络未隔离；Native 与 Claude 无 OS 沙箱；直接子进程退出不等同于所有后代进程终止。

## 13. 正确启动方式

在 C6 工作树根目录运行：

```sh
cd /Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c6
./"Open OmniHarness.command"
```

启动终端打印的应用路径应指向 `worktrees/b75-c6/galaxy-code`。干净 `git archive HEAD` 导出已核对脚本默认优先指向根目录 `galaxy-code/`，不依赖旧 `candidates/` 或其他工作树。

## 14. 下一阶段建议

1. 在新的独立 Agent 会话中对 `fix/b75-c6` 进行最终审查；
2. 审阅 [INTEGRATION_PLAN.md](INTEGRATION_PLAN.md)，由项目所有者决定是否批准将 `fix/b75-c6` 合并至 `main`；
3. 合并后在独立新目录验证一次全新联网 `npm ci` 与启动，再决定是否启动小范围 B8 Dogfooding。

## 15. 是否满足 B8 前置条件

- **代码与真实验收层面**：所有 P0 缺陷均已闭环修复并经真实 Electron + Codex + OpenCode 验证，**具备有限范围自用（受控项目）及进入集成审查的条件**。
- **流程层面**：需先由用户审查并决定合并 `fix/b75-c6` 至 `main`、且在获得明确授权后再启动 B8。**当前尚未合并，B8 尚未启动。**
