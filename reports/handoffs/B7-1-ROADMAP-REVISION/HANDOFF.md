# OmniHarness B7.1 产品价值修订交接

**任务** `phase-b7-1-product-value-revision-01`

**状态** 路线图和技术决策已提交，生产实施待用户批准。

## Git 与验证

独立分支 `integration/phase-b7-1-roadmap`，工作树 `worktrees/phase-b7-1-roadmap`。B6.2 输入基线 `3b6b5cff485bb5847dc3a1706e190e9d6f6c8b20`，本次规划提交 `ed4f2e3fd95571a2c27539aa66d7d50302734626`；交接为其后的纯文档提交。原 Agent 分支和主工作树未合并。main 既有的 `AGENTS.md` 修改保留，未改 Galaxy Code 生产源码或测试。

变更包括 [最终路线图](../../integration/B7_FINAL_ROADMAP.md)（Markdown/JSON）、[产品价值修订](../../integration/B7_1_PRODUCT_VALUE_REVISION.md)（Markdown/JSON）、[变更记录](../../integration/B7_1_CHANGELOG.md)、根目录技术决策/架构/路线图，以及本交接和 Agent 汇报。JSON、任务依赖、引用和历史原件差异已校验。未重跑 npm 测试、typecheck、Electron build 或 Live Runtime。B6.1 的 171/171 为历史宿主/fixture 证据。

## 三项修订与最终批次

- **Batch 1 · Core Product Experience**。先由 Codex 发布 C01 带示例的契约并经 Antigravity 签收。U01 使用现有 SidePanel、PlanReview 和 Markdown 展示通俗目标、最终结果、步骤、预计文件/模块、假设/不确定性，以及适用静态说明。纠正后必须解释旧误解、保留旧版本、生成完整新版本并重新批准。保留实时 Monitor、Runtime 说明与恢复。
- **Batch 2 · Cross-Runtime Intelligence & Verification**。U04 完善任务类型结构化预览。C07/C08/U09 建设 TS Main 项目隔离记忆、Native 受控写入、Restricted 只读授权投影、来源及实际注入审计。C09/U10 用批准版本和宿主观察提供四类范围核对。C06/U07 前移完成显式交接，I02 联合验收。Scope Deviation 是事后只读核对，不进入权限 Gate。
- **Batch 3 · Advanced Experience**。C05/U06 在能核验版本绑定、既有安全展示可复用时实施高级技术/视觉 Artifact。ETA 与强制范围控制继续延期。
- **R 轨**。Native 和真实 OpenCode 单独授权、分别实测。未验证的模型、外部工具和费用边界继续标未知。CORE-01 TOCTOU、Native 多文件部分应用、ACP 自有工具和 Native 外部委托限制保持。

## 下一会话

只需读取 AGENTS.md、[B7 最终路线图](../../integration/B7_FINAL_ROADMAP.md)、本交接与所选任务源码。Codex 建议先按 B7-C01 拟定并冻结类型与样例，在审批后从同一契约提交开放两个实施工作树。Codex 写 Main/shared/preload，Antigravity 写 Renderer 和产品验收。M1/M2/S1 在 Batch 2 由同一 Main 权威分步发布，最后由 Codex 整合、Antigravity 复验。

尚需确认第一批实施授权、C01 的准确类型与错误语义、记忆分享与审计留存、路径/模块映射及证据覆盖、视觉 Artifact 的安全展示，以及两个 Runtime 的模型、数据范围和预算。批次 1 的完成条件是合成流和真实 IPC 下完成 v1→纠正→完整 v2→批准→执行观察与恢复，并通过正常 macOS 测试、类型检查和构建。

当前会话在此暂停，等待用户正式批准。
