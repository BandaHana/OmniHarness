# OmniHarness B7-C01 契约冻结交接

**任务** `phase-b7-2-c01-contract-freeze-01`

**状态** C01 声明和契约已冻结，等待用户批准实施及 Antigravity 签收。

## Git 与验证

指定分支 `agent-a-b7-c01-contract`、独立工作树 `worktrees/agent-a-b7-c01-contract`，从 B7.1 `a80365805b06295f3d71c1979162f3f1ba04364d` 建立。双方应固定到契约提交 `95497ace342afdef69724e8a14e7570b71e9cb3d`，本次交接随后的提交仅补文档。main、其他 Agent 分支和主工作树已有的 AGENTS.md 修改均保留，未推送。

- 源码只新增类型声明和契约测试。原批准、任务、Runtime、Preload 和 IPC handler 未修改。
- 正常 macOS 复跑 `npm test` 通过 175/175，其中 4 项 C01 契约测试。现有 ProposalManager、受治理 Build、任务绑定、工作区及 Restricted ACP fixture 回归通过。
- `npm run typecheck` 和对契约测试单独运行严格 `tsc --noEmit` 通过。Electron build 通过。首次 build 的 Swift helper 无法写默认 clang 缓存；使用临时缓存重跑后 Swift helper 成功构建。无真实模型或 OpenCode 运行验收。

## 交付与下一步

- [数据契约](../../contracts/B7_C01_CONTRACT.md) · [结构化契约](../../contracts/B7_C01_CONTRACT.json) · [IPC 参考](../../contracts/B7_C01_IPC_REFERENCE.md) · [Agent 边界](../../contracts/B7_C01_AGENT_BOUNDARIES.md) · [路线图](../../integration/B7_FINAL_ROADMAP.md)
- Antigravity 可复用 `proposals.review/decide/compare`、`chats.send/stop`、现有 `execution.*` 和 ChatEvent。新增 `proposals.getPreview/getReviewState/revise` 以及 C03 可选扩展字段用 `src/shared/b7C01.ts` 的类型构建隔离 fixture。不要把其加入生产 GalaxyApi，直到 Codex 接线和验证。
- Codex 实现 Main、治理、持久化、Runtime、IPC 与核心测试，Antigravity 负责 Renderer 的正式 GFM 意图预览、四类纠错、相邻版差异、Runtime/Monitor 展示与产品测试。两方从同一契约提交使用独立工作树。有共享变化由 Codex 提案、Antigravity 签收；Codex 最终整合。
- C02/C03 尚需实现串行的期望版本校验及旧代次失效、无副作用的状态投影和只读预览。批次 2 的 M1/M2/S1 继续待独立冻结。项目记忆按 Runtime 白名单与精确授权审计实际附送；范围核对基于批准版本与宿主真实观察，证据不足显示“暂时无法判断”。令批次 1 展示不依赖 Mermaid、Memory、Scope 分类或真实模型。

下一次会话只需读取 AGENTS.md、[最新路线图](../../integration/B7_FINAL_ROADMAP.md)、本交接与实现所需 [契约](../../contracts/B7_C01_CONTRACT.md) 及具体源码。当前已暂停，等待批准。
