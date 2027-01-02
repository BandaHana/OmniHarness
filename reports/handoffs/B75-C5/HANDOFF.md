# B7.5-C5 交接

状态为 `review_required`。独立分支 `fix/b75-c5` 从 `fix/b75-c4` (`8f4f7d0`) 建立，工作树为 `/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c5`。代码提交：`1b6ac35`、`94fe946`；报告、证据与本交接文件单独提交。未合并至 `main`，未推送，未修改 `AGENTS.md`，未进入 B8。详见 [结构化报告](../../agents/integration/B75-C5.json) 与 [证据目录](../../evidence/B75-C5/)。

## 1. 实际实现状态与修改内容

- **Claude Agent SDK 未验证提示与强提醒拦截（已完成）**：
  - 在 `galaxy-code/src/shared/omniharness.ts` 新增 `RuntimeValidationState`、`RUNTIME_UI_META` 与 `isUnverifiedExperimentalRuntime`。
  - 新增 `galaxy-code/src/renderer/src/lib/runtimeValidation.ts`，严格依据 `RuntimeId`/`Subscription`/`AccountId` 判断（不误伤名称含 Claude 的自定义 API 模型），提供完整中英文文案。
  - 新增 `galaxy-code/src/renderer/src/components/ClaudeUnverifiedNotice.tsx`：`ClaudeUnverifiedTag`、`ClaudePersistentStatus`（点击查看详情 Popover，`top-end` 定位）、`ClaudeUnverifiedModal`（`取消并返回` 默认聚焦、无「不再提醒」、Esc/遮罩等同取消）。
  - 在 `store.ts` 增加纯内存 `claudeRiskConfirmedScopes` 与 `claudeConfirmModal`（不写入 `localStorage`/磁盘），拦截 `pickModel`、`pickSubscription`、`pickAgentSubscription`、`send`；在 `lib/plan.ts` 拦截 `buildPlan`；在 `Composer.tsx` 拦截提交/steer/multitask 并在取消时保留输入草稿。
  - 全入口统一标记：`SubscriptionPicker.tsx`、`ModelPicker.tsx`、`Settings.tsx`（保持无嵌套 `<Modal>`）、`ProjectMemoryDialog.tsx`（保留 `value="claude-agent-sdk"`）、`RuntimeHandoffPanel.tsx`（注：主进程 `handoffTargets` 本身排除 `isHostEditRuntime`，Claude 不会作为交接目标出现）、`RuntimeStatusPanel.tsx`（警告色徽章）与 `execution/adapter.ts`。
  - 新增 `galaxy-code/tests/renderer/ui/claudeUnverified.test.ts`（6 项用例）。
- **目视复核后的 3 项小修复（提交 `94fe946`）**：去除 `SubscriptionPicker` 触发器重复标签；`ClaudeUnverifiedNotice` 详情 Popover 改为 `top-end` 避免遮挡文字；`RuntimeStatusPanel` 的 Claude 徽章改为警告色样式。
- **未修改**：主进程权限治理、C3/C4 沙箱边界、`fix/b75-dogfood` 合并、A→B→A 切换语义均保持不变。

## 2. Git 分支与提交哈希

- `fix/b75-c5` 基线：`8f4f7d0` (`fix/b75-c4`)
- `1b6ac35`：`feat(c5): add unverified experimental warnings and confirmation gate for Claude Agent SDK`
- `94fe946`：`fix(c5): polish Claude unverified badge contrast, popover placement and deduplication`
- 随后为 `docs(c5)` 提交（仅含 `reports/agents/integration/B75-C5.json`、`reports/handoffs/B75-C5/HANDOFF.md` 与 `reports/evidence/B75-C5/`）。

## 3. 自动化测试结果

- `cd galaxy-code && npm test`（嵌套沙箱外执行以启用 macOS `sandbox-exec`）：**退出码 0，53 passed | 1 skipped (54)，361 passed | 2 skipped (363)，0 failed**。跳过项：`governedOpenCode.test.ts`（需显式开启）与 `restrictedSandbox.test.ts` 非 macOS 用例。
- `cd galaxy-code && npm run typecheck`：**退出码 0，通过**。
- `cd galaxy-code && npm run build`：**退出码 0，通过**（保留既有 1 条 `::highlight` CSS 警告）。
- `node --test tests/open-omniharness.test.mjs`：**退出码 0，6/6 通过**。
- `git diff --check 8f4f7d0`：**退出码 0，通过**。

## 4. 真实 Electron 验收结果

在隔离项目 `/private/tmp/omniharness-c5-live/project` 与隔离 profile `/private/tmp/omniharness-c5-live/profile` 中完成（测试后无残留 Electron 进程）：

- **C5-02 权限界面与真实读写**：
  - Codex 只读 `0bd7ac7f` 与 OpenCode 只读 `f983b82d` 均 `completed`，正确读取 `ORBIT-741`，工作树干净。
  - Codex 受控编辑（故意设 `permissionMode: 'auto'`）拒绝任务 `97624a0d`：仍弹出宿主审批框展示 diff 且无「始终允许」，拒绝后 `token.txt` 保持 `ORBIT-741\n`，记录 `HostExecutionEvent tool.Edit denied`。放行任务 `aaef1f57` 精准改为 `ORBIT-852\n`。重复 Build 被拒。
  - 权限修订 `v1 read-only` → `v2 controlled-edit`：`v1` 保留且变为 `superseded`，`v2` 为 `awaiting-approval`（`canBuild: false`），不继承批准（见 `c5-02-readonly-plan.png`、`c5-02-permission-revision.png`、`c5-02-dark-theme.png`）。
- **C5-03 Claude UI 与恢复拦截**：选择器、中英文深浅色强提醒弹窗、Esc/取消保持原 Runtime、确认后持续状态与详情 Popover、切离再切回重弹、Settings、Execution Monitor、ProjectMemoryDialog 均已目视通过；缺 API Key 干净报错；重启 Electron 后打开保存的 Claude 会话首次发送触发 `session-resume` 强提醒，取消后保留输入文本（见 `c5-03-*.png`）。
- **C5-04 共享记忆与交接**：场景 A（默认未授权）真实 Codex 与 OpenCode 均返回 `NONE`（`sharing: []`, `audits: 0`）；无记忆受限 OpenCode 交接 `prepareWorkspace` 按 C2 设计拒绝，只读预览正常（3 条限制说明，`memory: 0`）。
- **C5-05 批准后切换 Runtime**：Codex 批准 `v1` → 切 OpenCode：`canBuild: false` 且 Build 被拒；切回完全相同 Codex：`canBuild: true`；同 Codex 换模型：`false`；OpenCode 改 `acpConfig.model` 或 `permissionMode: auto`：`false`；显式撤销后往返及重启：`false` (`revoked`)。另观察到未消费批准 `c_Dve3OIMBlHN_` 重启后 `status: approved` 但 `canBuild: false`（`configurationFingerprint` 由 `2242a734...` 变为 `ceb03c89...`）。
- **C5-06 取消与重启恢复**：取消运行中 OpenCode 任务 `35c24096` 记录 `acp.cancel:responded`、`acp.process:closed`、`recovery_required` (generation 3)，重跑旧批准被拒；同项目 Codex 独立任务 `1e5fe399` 正常 `completed`。重启后 6 个历史任务全部恢复，`35c24096` 如实显示「需恢复核查」（`c5-06-recovery-monitor.png`）。

## 5. Claude 未验证状态与跳过原因

- `status`: `skipped`
- `reason`: `User-approved exclusion due to unavailable Anthropic API credentials.`
- `validation_state`: `unverified`
- `release_blocking`: `false`

## 6. 已知问题与阻塞项

- **原生系统弹窗自动化阻塞**：本机 CLI 环境无 macOS 屏幕录制（`screencapture: could not create image from display`）与辅助功能权限（`osascript` System Events 无响应），未能自动点击或截图原生 `dialog.showMessageBox`；因此 **C5-04 场景 B（选择性授权）、C（分发前撤销）、E（重启后记忆撤销持久化）** 仅通过自动化测试覆盖，未在真实 Electron 中点击原生弹窗重跑。
- **`fix/b75-dogfood` (`1261602`) 尚未合入**：其中上下文窗口识别和 >100% 展示修复可后续直接 cherry-pick；`PlanReview.tsx` 需与 C4 权限控件手工合并；工作区只读自动放行需先审慎评估不绕过 C3/C4 边界。
- 平台隔离限制保持不变：Codex/OpenCode 受治理隔离仅 macOS（非 macOS fail closed）；Native/Claude 无 OS 沙箱；OpenCode 网络未隔离。
- 未消费 Codex 批准在重启后发生 `configurationFingerprint` 变化导致 `canBuild: false`，后续需核查是否符合预期。

## 7. 尚待用户决定的策略

- **批准后切换 Runtime（A→B→A）策略**：
  - 方案 A（推荐）：切换即显式撤销未消费旧批准，切回需重新批准（审计更清晰，避免用户意外复用）。
  - 方案 B（现状）：仅在全部身份与指纹完全一致时允许继续匹配（改动为零，点击更少）。
  - 当前未擅自修改该语义。

## 8. 正确的应用启动方式

在 C5 工作树根目录运行：

```sh
cd /Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c5
./"Open OmniHarness.command"
```

启动终端打印的路径应指向 `worktrees/b75-c5/galaxy-code`。不要直接运行 `main` 分支根目录的旧版 `galaxy-code/`。

## 9. 下一阶段验收条件与 B8 前置条件

- **当前尚不建议直接进入正式 B8 全量 Dogfooding**，建议先：(1) 用户确认 Runtime 切换方案 A/B；(2) 在桌面手工完成一次 C5-04 原生弹窗授权/撤销与跨 Runtime 记忆交接确认；(3) 按需 cherry-pick `fix/b75-dogfood` 中的安全 UI/上下文改进。
- 满足以上条件并获用户明确批准后，方可开启小范围自用与 B8。
- **B8 尚未启动，请开启新会话前等待用户决策。**
