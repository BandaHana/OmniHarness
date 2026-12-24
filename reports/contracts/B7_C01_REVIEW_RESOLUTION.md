# B7-C01 v1.1 审查修订

Antigravity 的审查结论为 `approved_with_minor_revisions`。审查对象是 `95497ace342afdef69724e8a14e7570b71e9cb3d`。本次从同一分支的 `7ca2dfb014544401e8b78e362b4d78ab3446099f` 开始，两提交之间只有交接和验证报告。原始 `B7_C01_UI_REVIEW.json` 保留在 `agent-b-b7-c01-review` 的 `ad02435d42143bfc2737fa9d255d68a64e84509a`，未合并其分支。

| 条目 | 修订结果 | 验证与状态 |
| --- | --- | --- |
| CR-01 | 增加可选 `versions` 与 `planPath`。每项版本摘要返回原始 `ProposalRef`、父版本、时间和状态。序列化时区分路径缺省和显式 null。指定历史预览按精确 ref 向 Main 请求。 | 真实 Repository 读与旧的比较方法通过，历史哈希与持久化内容不变；旧批准无法跨版本。新增的 DTO 生产投影仍待接线。 |
| CR-02 | `CapabilityRouteSummary` 保留 Registry 的 `category` 和原 `phase`，按七组键分组，支持 analysis、execution、both。 | 覆盖类别与三种阶段的序列化和类型断言。未改变 Registry 或实际策略。 |
| CR-03 | IntentSummary 可选提供 `previousMisunderstanding`、`correctionCategory`，旧记录可不提供，缺证据用 null。 | 新增只读投影类型；不修改 ProposalVersion 或旧记录。 |
| CR-04 | UI 先订阅匹配聊天的事件，再提交并锁住重复请求。接收回执后消费相关事件，依次重读 review state 与 preview。STALE_PROPOSAL 保留原文本、类别和引用，需用户再次确认。 | 契约消费 fixture 验证事件顺序、聊天过滤、重复提交抑制与纠错草稿保留；U01 仍需实际接线。 |
| CR-05 | 保留原数字比较路由兼容性。冻结 `proposals.compareRefs`，用 chatId 与 from/to 两份包含 proposalId、version、contentHash 的 ref；后续 Main 在同一聚合核对并复用现有 diff。 | 现有 Main 拒绝缺失版本，契约 fixture 验证相邻选择与 A→B→A 的迟到响应保护。精确路由尚未注册。 |
| CR-06 | U03 明确迁移 Renderer consumers 到 `@shared/b7C01`，退役重复的 `RuntimeStatusRecord` 与 `ProposalStatusRecord`。 | 静态断言确认新只读投影不引入授权副本。现有 UI 文件仍由 Antigravity 在 Batch 1 迁移。 |
| CR-07 | 选用可选、可空且受控的 `ExecutionFailureCode`。未知诊断走 UNKNOWN 或通用安全文案，不解析旧 failureReason、不透出异常。 | 非枚举字符串静态拒绝；C03 生产映射待接线。 |
| CR-08 | 预留 `GalaxyApi.memory` 和 `execution.getScopeCheck(taskId)`，读写仍由 Main 校验项目、任务、批准版本和证据关联。 | 只冻结 namespace 约定，Memory 和 Scope Deviation 均未实现。 |

**验证** 22 个测试文件，183/183 项通过。TypeScript 项目及严格契约测试编译通过。Electron build 通过，保留 CSS 优化警告。新路由、未来 Renderer 行为仅有契约与 fixture 证据，未运行真实模型。

**剩余工作** Antigravity 签收 v1.1 提交并获得开启 Batch 1 的授权后，再接线精确历史/比较与纠错；C03/U03 继续真实投影和 Renderer 类型迁移。M1/M2/S1 仍留在 Batch 2。

[数据契约](B7_C01_CONTRACT.md) · [IPC 参考](B7_C01_IPC_REFERENCE.md) · [Agent 边界](B7_C01_AGENT_BOUNDARIES.md) · [结构化修订结果](B7_C01_REVIEW_RESOLUTION.json)
