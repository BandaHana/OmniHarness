# GP-01-B-FIX — HANDOFF (Review Fixes)

日期：2026-12-25｜Agent B（Product and Interface Developer）｜状态：`review_required`

## 1. Git 状态
- **分支 / Worktree**：`agent-b-b7-product` / `worktrees/agent-b-b7-product`
- **起点提交**：`f34f12d`
- **修复提交**：`94f139b92576f6ace972992674ca37135cb5a10d`（未 push、未 merge）
- **文件边界**：仅修改 `galaxy-code/src/renderer/**`、`galaxy-code/tests/renderer/**` 与 Agent B 报告目录；未修改 `src/main/**`、`src/preload/**`、`src/shared/**` 或冻结契约。

## 2. 本轮修复内容
1. **纠错终态处理**：新增纯状态机控制器 [revisionController.ts](../../../galaxy-code/src/renderer/src/lib/revisionController.ts) 并接入 [IntentPreviewPanel.tsx](../../../galaxy-code/src/renderer/src/components/IntentPreviewPanel.tsx)。
   - 回执前先订阅 `chat-event` 并缓冲信号，忽略回执前未观察到活跃 turn 的 `idle`/`error` 事件与其他聊天事件。
   - 对话明确结束（`idle`）但未生成新版、发生错误（`error`）、对话移除或用户停止时，均退出 `accepted-waiting`，展示真实结果并保留用户意见、类别与原 `expectedRef`。
   - 补充渲染 `stopped` 状态提示。
2. **过期纠错闭环（`STALE_PROPOSAL`）**：
   - 保留原意见、类别及原 `expectedRef`，不自动重发、不自动改绑。
   - 刷新后若检测到更新版本，明确展示原版本与当前最新版本，并提供用户显式操作按钮 `基于最新版本 vX 重新提交`（调用 `resubmitOnLatest(latestRef)`）。
3. **请求与事件一致性**：
   - 为 `revise`、状态轮询与 `proposals.review`（`freshReviewGuard`）全部增加代次保护，避免切换聊天、取消、停止或迟到响应覆盖当前状态。
   - 历史版本浏览仅调用 `getPreview`，不调用 `proposals.review`，不隐式捕获可变草稿。
   - 抽取 `canBuildDisplayedVersion` 校验函数：仅 `source === 'ipc'`、当前展示为最新版本、且 `freshReview.canBuild === true`、`latestApproval` 与 `latestDocVersion` 与当前展示版本 `proposalId/version/contentHash` 完全一致时才允许触发 Build。

## 3. 验证结果
- **行为与单测**：`npm test -- tests/renderer/proposals/` — **3/3 文件，23/23 通过**（新增 [revisionController.test.ts](../../../galaxy-code/tests/renderer/proposals/revisionController.test.ts) 9 项行为测试）。
- **全量测试**：`npm test` — **25/25 文件，206/206 通过**（沙盒外运行以支持回环 MCP Bridge 测试）。
- **类型检查**：`npm run typecheck` — 通过（0 错误）。
- **构建**：`npx electron-vite build` — main / preload / renderer 通过（1 条既有 `::highlight(comment-mark)` CSS 警告）。
- **未执行项**：真实 C01 IPC 联调、Electron GUI 实时截图、真实 Native Provider 运行（均未在本分支执行）。

## 4. 停止说明
本轮修复已完成并提交本地报告，等待项目控制中心复审；未合并 Core，未推送。
