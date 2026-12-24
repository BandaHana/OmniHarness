# B7-C01 双 Agent 文件边界

C01 发布后等待用户批准及 Antigravity 签收相同的提交。先冻结类型，再从该提交建立各自开发工作树。当前分支只交付声明、测试与文档，未开始产品实现。

| 责任 | Codex | Antigravity |
| --- | --- | --- |
| 独占目录 | `galaxy-code/src/main/**`、`src/shared/**`、`src/preload/**`（均相对 `galaxy-code/`），`galaxy-code/tests/main/**`、`galaxy-code/tests/shared/**` | `galaxy-code/src/renderer/**`、`galaxy-code/tests/renderer/**` 与产品交互验收 |
| 关键文件 | `shared/b7C01.ts`、`shared/proposals.ts`、`shared/execution.ts`、`shared/api.ts`、`main/ipc.ts`、`preload/index.ts`、ProposalManager/Repository、ExecutionGovernance/Repository、Runtime Adapter、`executionApi.ts` | `PlanReview.tsx`、`SidePanel.tsx`、`Markdown.tsx` 消费点、`Composer.tsx`、`renderer/src/lib/plan.ts`、`execution/adapter.ts` 和 Monitor/任务与能力组件 |
| Batch 1 实施 | C02：Native Plan 纠错与完整版本。C03：只读预览、策略、任务、历史和恢复 DTO。I01：审核、集成并验证正常入口。 | U01：正式 GFM 预览、历史 ref、精确相邻比较及代次保护、四类纠错与收据后事件同步。U02：Native/Restricted 权限及快捷入口。U03：活跃 Monitor、可信来源、历史和恢复。 |
| 验收 | 校验 IPC 入站数据与所有者，Main 复验批准版本/hash、任务绑定、代次与运行时身份。重复纠错、失败撤销与旧任务恢复阻断；现有回归通过。 | 先以 C01 的类型编写隔离的 Renderer fixture，验证未知字段、旧版、GFM、差异、越权入口与取消恢复。联调前后分别验证合成模型流与真实 IPC，不宣称 Live Runtime。 |

- 发布分支与工作树为 `agent-a-b7-c01-contract`、`worktrees/agent-a-b7-c01-contract`。下一阶段建议沿用计划中的 `agent-a-b7-core` 与 `agent-b-b7-product` 分支和各自独立工作树。两方确认同一 C01 冻结提交后才开始共享开发。
- C02 与 U01 的 typed fixture 可并行。C02 通过后才挂接 U01 的生产纠错；C03 的实际 IPC 投影通过后，U02/U03 才由 fixture 切换；同一 Renderer 文件由 Antigravity 单线修改。B7-U03 负责逐步把 execution adapter、fixture、ViewModel 和 Monitor consumers 迁移到 `@shared/b7C01`，退役重复 DTO `RuntimeStatusRecord` 和 `ProposalStatusRecord`。确有界面展示差异时允许只读映射，不能复制 Main 权威类型、状态机或能力分组规则。
- M1/M2/S1 留给 Batch 2，由 Codex 用独立契约增量发布；Antigravity 在正式签收其类型后消费。Scope 只使用宿主观察，Memory 只读投影/Native 受控写入均不授予权限。
- U01 与 U03 的真 IPC 仍须后续 C02/C03 接线；修订后的 compareRefs、历史视图和任务失败代码先通过 typed fixture 签收。共享字段更改由 Codex 出单一补丁，附受影响生产调用、最小兼容策略和对应 fixture，经 Antigravity 确认再升级。不可在各工作树复制相似但不一致的实现。
- Codex 最终整合并记录两边 commit、差异、权限回归与相同构建的执行证据。Antigravity 保留独立产品验收记录。未批准不合并 main、不推送。

[数据契约](B7_C01_CONTRACT.md) · [IPC 参考](B7_C01_IPC_REFERENCE.md)
