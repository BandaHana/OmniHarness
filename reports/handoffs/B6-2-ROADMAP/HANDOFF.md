# OmniHarness B6.2 路线图交接

**任务** `phase-b6-2-roadmap-reconciliation-01`

**状态** 规划已完成，B7 待用户批准。

## 开启下一会话

依次读取仓库适用的 `AGENTS.md`、[B7 最终开发路线图](../../integration/B7_FINAL_ROADMAP.md)、本交接、当前任务所需源码。无需重读历史审查报告。先核对目标分支、文件归属与用户授权范围。

## 交付、Git 和验证

- 独立分支 `integration/phase-b6-2-roadmap`，工作树 `worktrees/phase-b6-2-roadmap`，基线 `2bbd1ac6a9c79a9c3b538535d9e4869a207eda4b`。路线图及对照表提交为 `ac2324491e6f8396fd217213767a75692f24d16a`，本交接随后的提交仍只增加文档。
- 20 个 GAP、19 个 Codex 候选和 11 个 Antigravity 分组均已定位、归并。最终有 17 项候选、3 项明确延期。优先级原件从 `agent-b-b6-product-priority` 的 `85356a2` 读取，未合并其分支。
- 校验了 JSON、映射双向覆盖、依赖无环与文件引用。B6.2 没有生产或测试代码变更，未重跑产品测试；B6.1 的 171/171 属于正常 macOS 的宿主/fixture 证据。原工作树和 main 已有的 `AGENTS.md` 修改保留。

## 第一批边界

- 首批同时做最小意图对齐、治理入口、Runtime/批准状态、安全恢复和活跃 Monitor。产品路径必须走复杂目标 → Native Plan v1 → 指出误解 → 完整 v2 → 独立批准 → 查看已批准 Build 的事件与 Diff。任意版本比较和完整审阅布局进入第二批，技术/视觉预览进入第三批。
- 先由 Codex 发布 `B7-C01` 的明确 IPC 字段、错误码和样例。Codex 只负责 Main/shared/preload 及核心测试，Antigravity 只负责 Renderer 及其测试。在各自 worktree 从同一契约提交开始，前端可用显式开发 fixture。Codex 在审阅通过后最终整合，Antigravity 对合成流和真实 IPC 的联合构建进行独立产品验收。
- TS Main 的 ProposalVersion、ApprovalRecord、ExecutionTask 和能力快照关系沿用当前已验证实现。Python Core 保留健康基础设施，B7 不迁移领域权威。取消、撤销、修订和重启不得恢复历史代次。

## 验收与未决事项

- 合入前在正常 macOS 环境运行 `npm test`、`npm run typecheck`、`npm run build`，用临时仓库及隔离 Electron 验证冻结版本、旧批准拒绝、正常和受管入口、活跃刷新、终止不确定与安全复审。
- 真实 Provider、OpenCode、用量与外部工具行为尚未验收。用户须另行确认 Runtime 配置、预算与数据范围。继续保留 CORE-01 TOCTOU、Native 部分补丁与委托进程、ACP 自有工具边界。Git Worktree 只隔离工作目录与分支。
- B7 不开发 Shared Project Memory、ETA 与声明范围强制门禁。第三批视觉 artifact 的可审核引用与安全渲染范围尚需拍板。

当前已暂停。取得用户批准后才在新会话开始 B7。
