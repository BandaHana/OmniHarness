# GP-01-B — HANDOFF (Intent Alignment Product Interface)

日期：2026-12-25｜Agent B（Product and Interface Developer）｜状态：`review_required`

## 1. C01 v1.1 签收与 Git 状态
- **C01 v1.1 精确提交签收**：`7b82b716957c6a1414732bd3cbba80dabf9d332c` — **已正式签收（无阻塞性契约问题）**。核对基线 `galaxy-code/src/shared/b7C01.ts` 与 `7b82b71` 完全一致。
- **开发基线**：`integration/phase-b7-3-scope-reduction` / `c49fadebfa74e8f3a170737c6fb6e406bce9f3c0`
- **工作树与分支**：`worktrees/agent-b-b7-product` / `agent-b-b7-product`
- **代码提交**：`80034d1e0db92f7118481aa775e3074a592919e4`（未 push、未 merge）
- **文件边界**：仅修改 `galaxy-code/src/renderer/**`、`galaxy-code/tests/renderer/**` 及 Agent B 报告目录；未修改 `src/main/**`、`src/preload/**`、`src/shared/**`、`AGENTS.md` 或冻结契约。

## 2. 已实现内容（GP-01-B1..B4）
- **C01 最小生产适配层**：[proposalAdapter.ts](../../../galaxy-code/src/renderer/src/lib/proposalAdapter.ts) — 检测 `window.galaxy.proposals` 的四条 C01 路由；未接线时返回真实 `UNAVAILABLE`（`当前版本暂不支持`），不伪造成功、不回退 `chats.send` 或数字比较。
- **测试/离线 Fixture（严格隔离）**：[proposalFixtures.ts](../../../galaxy-code/src/renderer/src/lib/proposalFixtures.ts) — 仅用于单测与离线验证，生产适配层不引用。
- **正式 Intent Preview**：[IntentPreviewPanel.tsx](../../../galaxy-code/src/renderer/src/components/IntentPreviewPanel.tsx) — 展示六项要点摘要（缺失字段显式显示`未知`）、CR-03 误解说明与纠错类别、只读冻结 Markdown（禁用原始 HTML 与远端图片自动加载）、可折叠技术详情（ID/SHA-256）。
- **四类纠错流程**：覆盖 `misunderstanding` / `goal-mismatch` / `missing-requirement` / `outcome-change`、1–4000 字校验、提交前订阅 `galaxy:chat-event`、处理回执前到达事件、`accepted-waiting` 明确提示（未完成/未批准）、停止生成、防重复提交、`STALE_PROPOSAL` 保留用户输入与原引用（不自动重发/改绑）。
- **版本历史与精确比较**：从 `getReviewState.versions` 读取历史 ref，支持回看只读 v1；通过 `compareRefs` 精确比较相邻版本，失败直接报错不退回数字比较；`RequestGenerationGuard` 覆盖 `A → B → A` 迟到响应丢弃。
- **独立审批与 Build**：复用 `proposals.review`、`proposals.decide` 和 `buildPlan`。历史 v1 不展示 Build/Approve，未批准 v2 禁用 Build，不凭 `buildBlocker === null` 或 Fixture 认定授权。
- **最小集成点**：[SidePanel.tsx](../../../galaxy-code/src/renderer/src/components/SidePanel.tsx) 在 `plan.md` 面板新增 `冻结方案 / 草稿` 切换；[PlanReview.tsx](../../../galaxy-code/src/renderer/src/components/PlanReview.tsx) 增加 `审阅与纠错` 入口；[Markdown.tsx](../../../galaxy-code/src/renderer/src/components/Markdown.tsx) 增加可选 `allowRemoteImages` 参数（默认 `true`，兼容既有页面）。

## 3. 验证结果
- **新增 Renderer 测试**：`14/14` 通过（`proposalAdapter.test.ts` 6 项、`intentPreviewPanel.test.ts` 8 项）。
- **全量测试**：`npm test` — **24/24 文件，197/197 通过**（含沙盒外重跑本地回环 MCP Bridge 测试）。
- **类型检查**：`npm run typecheck` — 通过（0 错误）。
- **构建**：`npx electron-vite build` — main / preload / renderer 均通过（保留既有 `::highlight(comment-mark)` CSS 警告）。
- **未执行 / Pending**：真实 C01 IPC 联调、Electron GUI 实时截图验收、真实 Native Provider 运行（本轮未授权）。

## 4. 与 Codex 联调前提及下一步
1. Codex 在 `src/main` 与 `src/preload` 注册并暴露 `proposals.getPreview`、`proposals.getReviewState`、`proposals.revise`、`proposals.compareRefs`，返回结构严格遵循冻结 `C01Result<T>`。
2. 联调分支合并 `agent-b-b7-product` 后，`IntentPreviewPanel` 将自动通过 `productionProposalAdapter` 走真实 IPC。
3. 在隔离 Electron 窗口复验：v1 冻结展示 → 四类纠错与事件同步 → 完整 v2 与 `compareRefs` → v1 历史只读 → v2 独立批准前 Build 被拒绝 → 批准后受控 Build，并补齐真实 IPC 截图。

本阶段到此停止，等待项目控制中心审查；未合并 Core，未推送，未开始下一阶段。
