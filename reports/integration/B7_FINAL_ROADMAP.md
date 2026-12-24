# OmniHarness B7 最终开发路线图 · B7.3

**B7.3 首发范围已决定，实施待批准。** C01 v1.1 已冻结，等待 Antigravity 签收精确提交。 [范围决策](B7_3_SCOPE_REDUCTION.md)。 [共享数据契约](../contracts/B7_C01_CONTRACT.md) · [IPC 状态](../contracts/B7_C01_IPC_REFERENCE.md) · [Agent 边界](../contracts/B7_C01_AGENT_BOUNDARIES.md)。 产品目标是 Understand → Align → Execute → Verify → Remember。各能力共同支撑从提出需求、修订批准、核对结果到跨对话复用项目事实的用户流程。

## 批次与交付门槛

| 批次 | 产品目标 | 退出条件 |
| --- | --- | --- |
| 1 | Core Product Experience | 隔离 Electron 完成文本优先 Intent Preview、纠错生成完整 v2、相邻版本精确比较、独立批准 Build、Runtime 能力披露、实时 Monitor（含粗略 ETA）、Diff 和安全恢复。 |
| 2 | Cross-Runtime Intelligence & Verification | 证据比对、项目隔离 Memory MVP、可审计投影、重新授权的结构化 Runtime 交接通过联合宿主验收；Scope Deviation 展示事后核对。 |
| 3 | Advanced Experience（首发后） | 首发后候选，单独批准排期。包含任意版本比较、视觉 Artifact 评审与协作偏好。 |
| R | 独立 Runtime 验收 | Native 和 OpenCode 分别授权、实测、记录版本、配置、用量和未验证路径。Fixture 不计入 Live。 |

### 第一批推进方式

- 以 C01 v1.1 冻结契约推进。Antigravity 签收精确提交并获得用户实施批准后接线。M1/M2/S1 在批次 2 分别冻结。
- U01 复用 SidePanel、PlanReview 和 Markdown.tsx。冻结正文覆盖通俗目标、预期最终结果、主要实施步骤、预计涉及文件和模块、技术假设、不确定性。Markdown 首发支持已有 GFM 表格、列表、标题和代码块；旧版显示原文并明确未知。
- 四类纠错入口覆盖理解错误、目标偏差、需求遗漏、预期结果修改。Native Plan 说明误解并生成完整 v2，Main 保留不可变版本及旧批准历史，v2 独立批准并绑定版本哈希。
- U01 通过 C01 的 proposals.compareRefs 精确比较父版本 v1 与 v2。用户可以回看历史和差异，比较失败走既有错误语义。
- C03/U03 为现有 Monitor 增加 Main 权威的粗略 ETA：预计剩余区间、当前阶段、已执行时间、估计可信度、unknown，以及初始估计与动态更新。ETA 只提供参考。
- 批次 2 保留 Shared Project Memory MVP、Scope Deviation 和重新授权的跨 Runtime 交接。R 轨继续分别授权并真实验收 Native 与 OpenCode。

Monaco、文件树、Terminal、Git、基础 Agent 执行沿用 Galaxy Code。现有 B6.1 宿主测试是历史基线，不能作为本修订生产验收或真实 Runtime 证明。

## Authority、契约和双 Agent 协作

- **方案与批准** TS Main ProposalManager + ProposalRepository 继续唯一权威。当前 ProposalVersion 保存完整规范化 Markdown 与内容哈希，保留原版本、父版本、来源与 goal。ApprovalRecord 用 proposalId/version/contentHash、approvalId 以及 project/chat、Runtime/workspace 策略和配置指纹批准。审批历史追加。
- **任务关联** Main 持久化 ExecutionTask 中的 ProposalBuildBinding，含版本引用与 approvalId；在受批准 Build 创建任务时保存任务初始能力快照 capabilitySnapshotId 和指纹。工作区准备后绑定 workspaceId/目录身份/基准；在实际启动时另存 executionCapabilitySnapshotId/指纹和 runtimeSessionId。当前代码的 ApprovalRecord 不直接持有快照 ID。
- **事件与代次** ExecutionGovernance 唯一创建、迁移和废止任务/代次；运行时及宿主入口重新验证。取消、撤销、修订或重启不会从历史 task 恢复授权。事件按 taskId/sequence/eventId 引用，保留 source/evidence。
- **Python Core** 保留既有 P0 sidecar 和健康接口，B7 的 Proposal、Approval、Task/Governance、Capability、Runtime 与 IPC 不依赖它。现有长期 Python 方向按独立决策保留；未来有明确需求及可证明的一次性切换才迁移单领域，禁双写和双审批。宿主 Gate 永远在实际操作入口。
- **Renderer 与 DTO** 保留 window.galaxy.proposals/execution 的类型化 IPC 与同源校验。Renderer 发送意图、用户决定、明确 ID/期望版本，而不是内容权威或授权布尔值。展示用 projection 只读，缺数据使用 null/unknown；Main 汇总历史绑定与当前准入，读取过程无副作用。
- **项目记忆** TypeScript Main 独占按 projectId 的记忆库、写入确认与实际注入审计。Renderer 提交用户意图和受控选择。Restricted ACP 只接收已获授权的只读上下文。
- **范围核对** 仅从任务绑定的批准 ProposalVersion 与宿主实际 WorkspaceChangeEvent 派生只读分类，复用 Git/检查点辅助证据。分类不参与审批或事前拦截。

C01 只冻结第一批接口。M1、M2、S1 在批次 2 由同一 Main 权威分别冻结，Antigravity 签收后消费。相关批次的 fixture 可以提前验证展示，合并后的真实 IPC 验收仍是完成门槛。

| 接口 | 最小字段及语义 | 例子 |
| --- | --- | --- |
| ProposalRef, revision input | proposalId/version/contentHash, chatId, correctionText。首次 Plan 复用已有入口；修订预期引用在 Main 启动处校验。 | stale, cancel, invalid text, existing imported v1 |
| Proposal review and eligibility | 保留 ProposalReview 与既有 decide/compare/Build。扩展当前资格码、历史 task 绑定、可空版本/目标与安全行动。业务枚举例 approved_eligible / consumed / stale / scope_changed / revoked / superseded / rejected / draft_changed / unknown；传输错误走既有封套。 | 同一个任务历史上已批准而当前 revoked；缺方案或快照不可当成有效 |
| Runtime policy & historical capability | runtimeId、当前配置 profile/模式/权限提示、observedAt、逐路径 availability/classification/enforcement/evidence。任务区分 admissionSnapshotId 与 executionSnapshotId，保留原 DTO capabilitySnapshotId 语义；当前观察另列。 | Restricted 配置已知但 runtime live 未验；历史归档缺失返回 unknown |
| Task identity and event pagination | TaskSummary/TaskDetail 保留 taskId/projectId/chatId/status，增加可空展示标签和安全错误/行动码；事件固定 taskId/sequence/eventId/sources 和现有 cursor。批次 1 使用有界轮询与重读最新页，必要时逐页衔接到已知事件。 | 跨项目切换、活跃到终态、断线后恢复、重复或缺分页 |
| Error & recovery semantics | Main 负责脱敏错误码与当前可用操作；面板提供 inspect、review、revise 或重新批准入口。终止状态未确认时禁用涉及工作区继续执行的 CTA。 | 未知退出、取消、看变更、审批消费、Provider 不可用 |
| M1 项目记忆查询与受控更新 | B7-C07 冻结。projectId、memoryId、revision、source、confidence/freshness/status、用户更新意图与错误。 Main 派生及复核 projectId。 | 旧项目为空、路径重定位、同 ID 竞争、跨项目拒绝、陈旧来源、删除。 |
| M2 实际注入审计 | B7-C08 冻结。project/session/task/runtime/workspace、明确授权、条目版本/哈希、脱敏理由与发送状态。 | 只有 prepared、实际附送后的标识、授权撤销、两 Runtime 同项目、无权限不投影。 |
| S1 批准范围与证据投影 | B7-C09 冻结。approved ProposalRef、task/workspace、expectedPaths、observedPaths、coverage、四类行和 evidenceRefs。 | 明确完整、部分范围、rename 两端、缺失/截断、v1 批准而 v2 最新。 |

### 文件所有权和并行顺序

- **Codex** 负责 Main、shared、preload 与核心测试，独占记忆仓库、上下文投影和 Scope Deviation 分类。C01 已在 `worktrees/agent-a-b7-c01-contract` / `agent-a-b7-c01-contract` 冻结；普通核心开发用 `worktrees/agent-a-b7-core` / `agent-a-b7-core`。
- **Antigravity** 负责 Renderer、交互、视觉与产品验收，计划用 `worktrees/agent-b-b7-product` / `agent-b-b7-product`。两 Agent 从共同签收的 C01 提交起步。SidePanel、PlanReview、TaskDetail 和 adapter 由 Antigravity 单线修改。
- **最终整合** Codex 在 `worktrees/phase-b7-product` / `integration/phase-b7-product` 对签收后的 core、UI 提交逐项审阅接入。涉及文件不等于可跨 Agent 修改；契约有变更只由 Codex 出补丁，Antigravity 审阅并升级 fixture。下列均为计划工作树与分支。

可并行安排

- `B7-C02`, `B7-U01`, `B7-U03`。C01 后，规划/Monitor UI 消费契约与 fixture，Codex 实现 Main。U01 与 U03 文件区分；同一个 Antigravity 分支交错推进。
- `B7-C03`, `B7-U02`, `B7-U03`。保留原先的实现顺序和真实 IPC 验收要求。
- `B7-C04`, `B7-R01`。证据接口在 I01 后推进；R01 单独授权，可早于 I01。
- `B7-C09`, `B7-U10`。S1 冻结且 U05 完成后，Antigravity 用 fixture 开始，Main 不由 Renderer 改动。
- `B7-C07`, `B7-C08`, `B7-U09`。M1/M2 分别冻结后 UI 分段消费。C07 和 C08 由 Codex 串行。同一 Antigravity 分支上的 TaskDetail/adapter 变更与 U10、U07 串行。
- `B7-C06`, `B7-U09`。交接 Main 在 M2 后上手，UI 的记忆界面可同步验证；U07 统一消费。

必须串行的路径

- B7-C01 → B7-C02 → B7-C03 → B7-I01。原核心契约、纠错与任务状态序列。
- B7-C01 → B7-U01 → B7-U02 → B7-I01。原共用 Renderer 文件单线开发。I01 同时验收 U03 与 C03 的 ETA 联调。
- B7-C04 → B7-C09 → B7-C07 → B7-C08 → B7-C06。Codex 调度顺序。共同使用 Main IPC/manager/preload；范围与记忆本身没有彼此业务依赖，先冻结并完成范围 Core，再进入同文件的记忆与交接。
- B7-U05 → B7-U10 → B7-U09 → B7-U07 → B7-I02。Antigravity 调度顺序。TaskDetail/adapter 有交集；交接和记忆共用目标选择。
- B7-I02 → B7-C05 → B7-U06。首发后候选顺序，待单独产品及安全评审。
- B7-R01 → B7-R02。R02 另需 I01。Native 和 OpenCode 分别授权，不虚报已实测。

### 独立验收

- **Codex** 发布共享契约、通过 Main/共享权限回归、保留原生工具边界；集成前证明 clean worktree、已审 diff、无生产凭据。 给出两项目、项目重定位、上下文实际附送、Restricted 无写路径及批准 v1 与后续 v2 的范围投影证据。
- **Antigravity** 使用冻结契约和隔离 fixture 通过 Renderer 测试；记录复杂需求→纠错→批准、普通入口、Restricted 选项、双任务、恢复、浅深色等交互证据；在合并后的真实 IPC 上再验收。 用正式 SidePanel 验证六项评阅内容、纠错分类、项目记忆的可检查性与四类依据。
- **联合验收** Codex 从审阅通过的 core/UI 提交逐项整合，Antigravity 独立复验电子桌面。正常 macOS 运行 npm test/typecheck/build；验收失败不换夹具、不削弱规则。未实测的 Provider/ACP 能力不标完成。

## 任务表

| 任务 | 负责人 | 实现前置 | 契约 |
| --- | --- | --- | --- |
| `B7-C01` · 冻结 Main/Renderer 接触面 | Codex | 无 | 无 |
| `B7-C02` · Native Plan 纠错与完整版本 | Codex | `B7-C01` | `B7-C01` |
| `B7-C03` · 任务、批准、策略和恢复的宿主查询 | Codex | `B7-C01`, `B7-C02` | `B7-C01` |
| `B7-U01` · Intent Alignment 正式预览与纠错 | Antigravity | `B7-C01` | `B7-C01` |
| `B7-U02` · 治理快捷入口与 Restricted 选择 | Antigravity | `B7-C01`, `B7-U01` | `B7-C01` |
| `B7-U03` · 实时 Monitor 与可读证据 | Antigravity | `B7-C01` | `B7-C01` |
| `B7-I01` · 整合首批并验收宿主闭环 | Codex | `B7-C02`, `B7-C03`, `B7-U01`, `B7-U02`, `B7-U03` | `B7-C01` |
| `B7-C04` · 证据关联与历史任务检索接口 | Codex | `B7-I01` | `B7-C01` |
| `B7-U05` · 跨视图证据与历史产品体验 | Antigravity | `B7-I01`, `B7-C04` | `B7-C01` |
| `B7-C09` · 批准范围与宿主实际变化比对 | Codex | `B7-C04`, `B7-C02` | `B7-C01` |
| `B7-U10` · 范围核对与可追溯证据展示 | Antigravity | `B7-U05` | `B7-C01`, `S1` |
| `B7-C07` · 项目隔离记忆库与受控更新 | Codex | `B7-I01` | `B7-C01` |
| `B7-C08` · Native 与 Restricted ACP 的上下文投影 | Codex | `B7-C07` | `B7-C01`, `M1` |
| `B7-U09` · 项目记忆检索、纠正与注入明细 | Antigravity | `B7-C01`, `B7-I01` | `B7-C01`, `M1`, `M2` |
| `B7-C06` · 冻结交接简报与新授权 | Codex | `B7-C04`, `B7-I01`, `B7-C08` | `B7-C01`, `M1`, `M2` |
| `B7-U07` · 用户确认跨 Runtime 交接 | Antigravity | `B7-C06`, `B7-U05`, `B7-U10`, `B7-U09` | `B7-C01`, `M1`, `M2` |
| `B7-I02` · 跨 Runtime 记忆与核对联合验收 | Codex | `B7-C06`, `B7-C07`, `B7-C08`, `B7-C09`, `B7-U09`, `B7-U10`, `B7-U07` | `B7-C01`, `M1`, `M2`, `S1` |
| `B7-U04` · 任意版本比较与独立技术细节（延期） | Antigravity | `B7-I01` | `B7-C01` |
| `B7-C05` · 视觉预览版本绑定与适用规则（延期） | Codex | `B7-I02` | `B7-C01` |
| `B7-U06` · 可选的技术与视觉说明（延期） | Antigravity | `B7-C05` | `B7-C01` |
| `B7-U08` · 协作偏好和后台轻量提示（首发后） | Antigravity | `B7-U05`, `B7-U07`, `B7-I02` | `B7-C01` |
| `B7-R01` · 真实 Runtime 环境准备 | Codex | 无 | 无 |
| `B7-R02` · 两种 Runtime 分开真实验收 | Codex | `B7-R01`, `B7-I01` | `B7-C01` |

### 批次 1 · Core Product Experience

#### B7-C01 · 冻结 Main/Renderer 接触面

**P0 · Codex · 复杂度 medium**

- **目标** 两个 Agent 可从相同契约开始，用户看到的批准和 Runtime 状态可追溯。
- **实施** 冻结可编译声明、现有/后续 IPC 界线、契约样例与 Agent 文件边界；不接线、不改变现有治理。批次 2 DTO 单独冻结。
- **工作树与分支** `worktrees/agent-a-b7-c01-contract` · `agent-a-b7-c01-contract`。最终整合 Codex。
- **涉及文件** [proposals.ts](../../galaxy-code/src/shared/proposals.ts) · [execution.ts](../../galaxy-code/src/shared/execution.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [omniharness.ts](../../galaxy-code/src/shared/omniharness.ts) · [index.ts](../../galaxy-code/src/preload/index.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts)
- **依赖** 实施 无。契约 无。额外联调 无。
- **测试要求** 类型检查、现有 IPC 兼容性契约测试、静态隔离 fixture。。
- **验收** 两 Agent 基于同一审阅过的 C01 契约提交开展共享实现。冻结 v1/v2、错误、未知、scope 与 authority 示例。 要求 U01 使用正式 SidePanel 评阅表达，不改变 ProposalVersion/Approval/ExecutionTask 权威；扩展字段不能使旧任务失败。

#### B7-C02 · Native Plan 纠错与完整版本

**P0 · Codex · 复杂度 medium**

- **目标** 用户能指出理解偏差，并读到完整的新方案。
- **实施** 复用 ChatManager 的 Native Plan 和 ProposalManager 的事务。显式纠错指向 expected ProposalRef 与纯文本意见，校验与启动作废处使用同一串行通道。要求复述误解、修正意图并产出完整 Markdown；保留现有产物写入边界及原始目标引用。不得从普通发送自动升级权限。 在完整冻结正文约定目标、结果、步骤、预计文件/模块、假设/不确定性和选用静态说明的章节。优先复用版本正文与版本对比。字段无法验证时不填伪精确范围。 首批按 C01 六段标题生成正文。预计文件尽可能列实际项目相对路径，例如 src/components/Dashboard.tsx；无法确定时明确标记未知。适用预览采用已支持的 GFM，不输出待渲染的 Mermaid。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [prompt.ts](../../galaxy-code/src/main/agent/prompt.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposalModel.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalModel.ts)
- **依赖** 实施 `B7-C01`。契约 `B7-C01`。额外联调 无。
- **测试要求** proposalManager 和 proposalIntegration 定向回归。用合成模型覆盖正常、失败、中断、排队、双重点击和并发修订。。
- **验收** 隔离项目 v1→完整 v2；v1 与旧批准保留为历史，旧代次后续受控操作被拒绝。 修订开始后模型失败或取消不复活旧批准。过时修订失败并返回最新引用；无批准请求不能创建受治理 Build。
- **注意** 必须显式选择 Native 规划；切换运行时前展示影响，审批适用的执行 Runtime 与工作区重新校验。

#### B7-C03 · 任务、批准、策略和恢复的宿主查询

**P0 · Codex · 复杂度 medium**

- **目标** 正在做什么、批准是否仍有效和还能采取什么措施均有可信来源。
- **实施** 复用 executionApi、TaskRepository 和 Registry。任务查询直接使用 taskId 与绑定，不调用可能捕获新草稿的 ProposalManager.review。提供可空项目/聊天/目标标签、当前能力及批准/运行绑定的历史快照摘要、脱敏原因与可用操作。保留现有分页和失败封套，首批配合有限轮询。 Main 负责粗略 ETA，只读使用现有时间戳、宿主事件和可比较的本地历史。若现有投影无法承载所需字段，先评审独立、可选的向后兼容投影，保持冻结 C01。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [taskRepository.ts](../../galaxy-code/src/main/omniharness/governance/taskRepository.ts) · [capabilityRegistry.ts](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts) · [executionGovernance.ts](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts)
- **依赖** 实施 `B7-C01`, `B7-C02`。契约 `B7-C01`。额外联调 无。
- **测试要求** governance/execution、proposalIntegration、capabilityRegistry 定向测试。覆盖缺失归档、陈旧 scope、已消费批准、未知终止和跨项目。 覆盖无历史、无可信输入、可比较历史、跨任务/代次、过期估计、取消与终态。
- **验收** 查询不写方案/批准/快照，不改变代次。历史绑定、当前准入和当前选择的策略分开返回。 当前/历史摘要只披露最小字段。已批准但已消费、撤销、被取代、工作区或 Runtime 不匹配、已失联分别有明确返回。 依据可信输入生成粗略区间，缺历史时标低可信度或在输入不足时返回 unknown；更新按 taskId/代次隔离。
- **注意** 已知 Restricted 静态模式可禁用，连接与配置未观察时保持未知。无批次内的策略改写。

#### B7-U01 · Intent Alignment 正式预览与纠错

**P0 · Antigravity · 复杂度 medium-high**

- **目标** 用户在执行前能读懂完整意图，随时提出纠正并单独批准修订版。
- **实施** 复用 SidePanel、PlanReview、Composer 和 Markdown.tsx，以冻结 Markdown 正式渲染六项内容。首发验证 GFM 表格、列表、标题和代码块。四类纠错为理解错误、目标偏差、需求遗漏、预期结果修改。旧版缺字段时保留完整正文并显示未知。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [Composer.tsx](../../galaxy-code/src/renderer/src/components/Composer.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [Markdown.tsx](../../galaxy-code/src/renderer/src/components/Markdown.tsx) · [plan.ts](../../galaxy-code/src/renderer/src/lib/plan.ts)
- **依赖** 实施 `B7-C01`。契约 `B7-C01`。额外联调 `B7-C02`。
- **测试要求** Renderer 交互测试和产品内合成响应验收，覆盖可读完整文本、取消纠错和过时请求。。
- **验收** 新用户可在同一 SidePanel 读懂目标、结果和实施范围，无需读原始 Markdown 弹窗。缺项标为未知并显示完整冻结正文。 至少用一条多步骤或 UI 任务验证可核对的静态预览，简单任务允许省略。 v1 内容和批准可只读查看，v2 从未批准状态开始。使用 v1、变更后的草稿或过期引用发起 Build 均由宿主拒绝。 通过 C01 compareRefs 比较相邻 v1→v2，迟到响应失效。正式渲染范围为 GFM 表格、列表、标题和代码块。
- **注意** 使用冻结 DTO 编写界面及 fixture 可与 C02 并行，真实 IPC 验收在 C02 落地后。

#### B7-U02 · 治理快捷入口与 Restricted 选择

**P0 · Antigravity · 复杂度 medium**

- **目标** 用户在取消、冲突、错误和 Runtime 选择时能采取安全下一步。
- **实施** 统一 Continue、Fix with Agent、冲突处理的可用动作。复用 U01 纠错入口，仅按 Main 的策略/eligibility 允许检查、复审或用户显式批准的新 Build；选择器区分订阅与 Runtime，并展示 Restricted 宿主与外部责任。清洗通用报错并解释 Python Core 健康提示。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [Composer.tsx](../../galaxy-code/src/renderer/src/components/Composer.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [SubscriptionPicker.tsx](../../galaxy-code/src/renderer/src/components/SubscriptionPicker.tsx) · [PythonCoreNotice.tsx](../../galaxy-code/src/renderer/src/components/PythonCoreNotice.tsx) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx)
- **依赖** 实施 `B7-C01`, `B7-U01`。契约 `B7-C01`。额外联调 `B7-C03`。
- **测试要求** 组件测试覆盖普通与受治理聊天、已消费/陈旧状态、OpenCode 模式切换和收窄的错误文案。。
- **验收** 受治理快捷入口不再调用普通 Build/send 绕路；OpenCode 的 Ask/Plan/Multitask 与 Native 权限选项不作为 ACP 可用操作。 允许点开检查/复审；终止不明时没有自动继续、改范围、合并或恢复执行。
- **注意** Main 门禁保留；U02 的真实 IPC 验收依赖 C03，U02 与 U01 涉及同一 Renderer 文件须串行。

#### B7-U03 · 实时 Monitor 与可读证据

**P0 · Antigravity · 复杂度 medium**

- **目标** 用户能分清两个项目的任务，及时看到进展、取消与事实来源。
- **实施** 复用 executionStore/adapter 和现有查询；活跃态启动有界轮询，按 taskId/请求代数隔离、去重并衔接旧游标，空闲/卸载停止。显示真实阶段和耗时；修复 task.lifecycle 与 tool.Read 标签/折叠，呈现历史批准和当前状态、恢复卡与脱敏错误。在触及活动面板时仅修复阻碍读写的截断和标签。 复用 Monitor 展示 Main 返回的粗略区间、可信度、初始/动态标签或 unknown，保留阶段和已执行时间；真实视图由 Main 估算。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts) · [executionStore.ts](../../galaxy-code/src/renderer/src/execution/executionStore.ts) · [viewModels.ts](../../galaxy-code/src/renderer/src/execution/viewModels.ts) · [ExecutionMonitorPane.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionMonitorPane.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [ExecutionTimeline.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionTimeline.tsx) · [RuntimeStatusPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/RuntimeStatusPanel.tsx) · [ProposalStatusCard.tsx](../../galaxy-code/src/renderer/src/components/execution/ProposalStatusCard.tsx)
- **依赖** 实施 `B7-C01`。契约 `B7-C01`。额外联调 `B7-C03`。
- **测试要求** 现有 Renderer execution 套件扩充。使用假时钟与乱序响应验证重叠轮询、分页、切换、断线、终态和取消幂等。 覆盖初始低可信度、动态区间、unknown 与旧版兼容。
- **验收** 两项目任务身份稳定，running/cancelling 自动刷新；经终态最后重取后停止轮询。归并页面无重复和永久缺口。 Host、Agent 自报、工作区观察保留来源。旧快照缺失和历史批准不以当前绿色有效替代。 展示初始估计和动态更新，旧格式、无历史、过期响应、取消及终态处理符合 ETA 边界。
- **注意** U03 只在 Antigravity 同一分支内由一人修改 adapter 和 Monitor；与 U01 核心文件隔离，可与 C02/C03 并行使用 fixture。

#### B7-I01 · 整合首批并验收宿主闭环

**P0 · Codex · 复杂度 medium**

- **目标** 提供可演示且可审计的首批产品路径。
- **实施** 按契约→Core→Renderer顺序集成到单独审阅分支。使用临时仓库、隔离 app 数据与本地合成模型流走正常 Electron 入口。Antigravity 执行独立交互验收，Codex 维护集成证据。
- **工作树与分支** `worktrees/phase-b7-product` · `integration/phase-b7-product`。最终整合 Codex。
- **涉及文件** [launch-execution-ui-audit.cjs](../../audit/launch-execution-ui-audit.cjs) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [ExecutionMonitorPane.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionMonitorPane.tsx)
- **依赖** 实施 `B7-C02`, `B7-C03`, `B7-U01`, `B7-U02`, `B7-U03`。契约 `B7-C01`。额外联调 无。
- **测试要求** 正常 macOS 构建环境执行 npm test、npm run typecheck、npm run build；隔离 Electron fixture 产品验收。。
- **验收** 新用户从复杂目标→v1→纠错→完整 v2→明确批准→执行已批准内容→可见事件/Diff→安全恢复；记录撤销、错误及旧审批拒绝。 验证无未经批准的项目实施写入，受治理批准/取消不可由 UI 绕过。记录真实模型待验状态。 Native 规划演示须在正式 SidePanel 内展示六项最低内容、适用静态预览与明确纠正入口。跨 Runtime 真实成功仍在 R 轨，不计入 fixture。 由真实 Electron IPC 验证粗略 ETA 的初始、动态、unknown 与取消终态，证据按 fixture 和 live 区分。


### 批次 2 · Cross-Runtime Intelligence & Verification

#### B7-C04 · 证据关联与历史任务检索接口

**P1 · Codex · 复杂度 medium**

- **目标** 跨对话找回结果并看见变化的来源与覆盖。
- **实施** 沿用 taskId 与 workspace identity、checkpoints 和 task review。查询在分页前按授权项目和已保存标签过滤；证据只按确定关联映射，来源未知不推断。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [taskRepository.ts](../../galaxy-code/src/main/omniharness/governance/taskRepository.ts) · [review.ts](../../galaxy-code/src/main/services/review.ts) · [execution.ts](../../galaxy-code/src/shared/execution.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖** 实施 `B7-I01`。契约 `B7-C01`。额外联调 无。
- **测试要求** 本地持久仓库、跨项目过滤、多页同名、tracked/untracked、缺失证据与路径身份回归。。
- **验收** 后续页的同名 task 可按项目和标题正确定位；已跟踪 Diff、未跟踪观察和外部 Runtime 自报可区分。

#### B7-U05 · 跨视图证据与历史产品体验

**P1 · Antigravity · 复杂度 medium**

- **目标** 聊天和 Monitor 的证据意思一致，界面可查找历史且容易浏览。
- **实施** 复用 Timeline、TaskList、Diff 和主窗口样式。增加项目/目标过滤、来源标签和工作树变化解释。合并空进度、浅色对比、窄栏、去 frontmatter 与入门提示。用 C03 摘要呈现简洁能力对比。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [Timeline.tsx](../../galaxy-code/src/renderer/src/components/timeline/Timeline.tsx) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [RuntimeStatusPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/RuntimeStatusPanel.tsx) · [ProgressPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/ProgressPanel.tsx) · [styles.css](../../galaxy-code/src/renderer/src/styles.css) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts) · [viewModels.ts](../../galaxy-code/src/renderer/src/execution/viewModels.ts)
- **依赖** 实施 `B7-I01`, `B7-C04`。契约 `B7-C01`。额外联调 无。
- **测试要求** Renderer 与隔离 Electron 窄/宽栏、暗/亮、带分页历史、仅 untracked 的验收。。
- **验收** 类似事件在两个视图保留相同证据来源，未观测的路径不显示确定归因。 过滤覆盖全部查询范围，空状态选 Plan 不启动执行。保留原始冻结正文，不显示无样本进度百分比。

#### B7-C09 · 批准范围与宿主实际变化比对

**P1 · Codex · 复杂度 medium**

- **目标** 用户能对照批准方案与观察变化，并理解什么时候证据不够。
- **实施** 冻结 S1 只读 DTO；从任务绑定的已批准 ProposalVersion 读明确范围，基于同任务/工作树的 WorkspaceChangeEvent 和可验证宿主观察生成 Expected、Unexpected、Uncertain、Unchanged。沿用 workspace identity、checkpoint 和 Git review。必要时为观察补足 operation 或 coverage 元数据，旧数据不补伪值。 预计文件来自获批版本的相对路径声明；不清晰或缺宿主证据时用 Uncertain，不将 AgentActivity 当作实变。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [events.ts](../../galaxy-code/src/main/omniharness/governance/events.ts) · [checkpoints.ts](../../galaxy-code/src/main/services/checkpoints.ts) · [review.ts](../../galaxy-code/src/main/services/review.ts) · [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [execution.ts](../../galaxy-code/src/shared/execution.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖** 实施 `B7-C04`, `B7-C02`。契约 `B7-C01`。额外联调 无。
- **测试要求** 完全符合预期；新增且未在明确完整预期中提及；修改预计之外文件；明确删除与仅 changed 的区分；明确 rename 的旧端和新端、只有路径变化时保留未知；工作树或项目路径变化及重定位；预期不明确、无法映射、部分范围；缺失/截断 WorkspaceChangeEvent 与 AgentActivity 不作证据；Native 和 Restricted ACP 多 Runtime 同证据规则；任务绑定 v1 后出现 v2，仍按批准 v1 核对；已观察未改变和没有观察到数据可区分。
- **验收** 范围不清楚、证据截断/缺失、路径无法匹配时返回 Uncertain。Unexpected 要求有真实观察和明确完整预期或明确排除。 从批准的 v1 核对，即使 v2 存在。无状态、审批或授权写入，过时路径不混入当前任务。

#### B7-U10 · 范围核对与可追溯证据展示

**P1 · Antigravity · 复杂度 medium**

- **目标** 能分别查看预期、实际、意外与未知，并展开每个分类的依据。
- **实施** 复用 TaskDetail Changes 和 DiffView。展示四类、批准版本、路径、来源、覆盖和诊断。固定注明“Scope Deviation 是事后只读核对，不是事前写入拦截”。 用户界面采用中文“在方案预计范围内、方案未明确提到、暂时无法判断、未观察到变化”，隐藏内部术语。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [ExecutionMonitorPane.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionMonitorPane.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts) · [viewModels.ts](../../galaxy-code/src/renderer/src/execution/viewModels.ts)
- **依赖** 实施 `B7-U05`。契约 `B7-C01`, `S1`。额外联调 `B7-C09`。
- **测试要求** S1 fixture 和真实 IPC，覆盖四类、版本切换、删除、重命名、缺证据、两 Runtime 下同规则。。
- **验收** 批准版本/哈希、观察时点与覆盖说明 预期文件/模块清单和宿主观察到的实际路径 四类筛选，突出 Unexpected 与 Uncertain 每项依据，可见原声明、来源、观察事件/快照及覆盖限制 只展开追溯与核对，不提供将差异判为权限违规或自动停/回滚的操作。
- **注意** 收到 S1 类型样例后可做 UI；联调验收需 C09。

#### B7-C07 · 项目隔离记忆库与受控更新

**P1 · Codex · 复杂度 medium**

- **目标** 同一项目能跨对话复用经核对的事实，用户可以追溯和修改。
- **实施** 在批次 2 率先冻结 M1 记忆模型与读写契约。复用 Electron userData、原子写与既有 Memory 工具审批入口。核验项目、记录、来源和 expectedRevision；存储、重启、项目重定位与旧记录安全回退按 Memory MVP 方案。 任务结果只产出有来源的候选条目。用户确认之后才保存；未确认无持久记忆效果。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [memory.ts](../../galaxy-code/src/main/services/memory.ts) · [galaxy.ts](../../galaxy-code/src/main/tools/galaxy.ts) · [store.ts](../../galaxy-code/src/main/store.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖** 实施 `B7-I01`。契约 `B7-C01`。额外联调 无。
- **测试要求** 项目隔离、跨项目 task 伪绑定拒绝、损坏 JSON、重启、路径迁移、新 ID、更新重试、并发冲突、用户拒绝和删除测试。。
- **验收** Native 在同项目可检索并经显式批准更新；只根据 Main 证据或用户确认设置可信等级。旧全局记忆未自动迁移。 过时、未验证或竞争修订不会覆盖新事实。每条记录可追溯来源、时间和 revision。

#### B7-C08 · Native 与 Restricted ACP 的上下文投影

**P1 · Codex · 复杂度 medium**

- **目标** 不同 Runtime 获得同项目的相关记忆，用户能核对实际附送内容。
- **实施** 冻结 M2 上下文/审计契约。复用 gatherContext 和现有 runtime dispatch。Native 读取项目投影，Restricted ACP 只读接收 Main 授权的少量记录。保持批准正文、宿主审批、工具集合和工作区读写策略不变。 每项目按 Runtime 维护默认拒绝的分享白名单。仍需核验确切投影授权；条目状态或修订、白名单变化时重新评估授权。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [prompt.ts](../../galaxy-code/src/main/agent/prompt.ts) · [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [native.ts](../../galaxy-code/src/main/engines/native.ts) · [acp.ts](../../galaxy-code/src/main/engines/acp.ts) · [memory.ts](../../galaxy-code/src/main/services/memory.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖** 实施 `B7-C07`。契约 `B7-C01`, `M1`。额外联调 无。
- **测试要求** 用两个项目与两个合成 Runtime 覆盖授权撤回、记忆 stale/revision 变化、竞态、敏感内容和缺日志失败。检查 Restricted Bridge/读写回归。。
- **验收** 审批前可预览上下文边界；发送后可按 task/turn 查到实际附送的条目、版本与证据，不宣称模型采用。 Restricted ACP 不能访问记忆仓库文件或调用新的写工具；拒绝、撤回或无同项目授权时不给上下文。

#### B7-U09 · 项目记忆检索、纠正与注入明细

**P1 · Antigravity · 复杂度 medium**

- **目标** 用户知道 Agent 记住什么、为什么，以及某次任务拿到了哪些上下文。
- **实施** 在现有 SidePanel 接入 M1/M2 IPC，显示项目条目、来源、更新时间、状态、冲突、过时、确认更新与删除。将注入明细与任务关联；用户先确认向目标 Runtime 分享的条目。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts)
- **依赖** 实施 `B7-C01`, `B7-I01`。契约 `B7-C01`, `M1`, `M2`。额外联调 `B7-C07`, `B7-C08`。
- **测试要求** 使用 M1/M2 fixture 及真实 IPC 分别覆盖两项目检索、陈旧、冲突、纠正、删除、撤销授权与注入追溯。。
- **验收** 两项目隔离且打开侧栏不会绕开共享授权。普通 Native 和 Restricted ACP 的选中上下文与实际附送记录一致。
- **注意** 先等 M1/M2 契约样例，再与 Codex 构建 fixture UI。接真 IPC 验收需 C07/C08。

#### B7-C06 · 冻结交接简报与新授权

**P1 · Codex · 复杂度 high**

- **目标** 切换 Runtime 后显式保持已审阅的必要上下文。
- **实施** 复用 handoff transcript、任务核对证据和明确授权的 ProjectMemory 上下文建立可预览简报。Main 绑定源任务及目标 Runtime/工作区，用户确认的简报与新的批准一致。只加用户允许分享的记忆条目 ID/revision，调用 C08 既有注入策略；用户没有选记忆时仍可完成交接。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposals.ts](../../galaxy-code/src/shared/proposals.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖** 实施 `B7-C04`, `B7-I01`, `B7-C08`。契约 `B7-C01`, `M1`, `M2`。额外联调 无。
- **测试要求** 合成双 Runtime 集成，覆盖旧授权不继承、终止未知、简报变化、跨项目拒绝及接入前确认。。
- **验收** 只有用户审阅的载荷可提交，目标 Runtime 必须新批准并新建 task，原工作区旧代次不可恢复。 终止未确认时阻止复用同一工作区。可使用现有证据，不要求项目记忆。 简报只带用户明确批准且仍可分享的记忆版本；内含记忆变更、过时或取消选择时重审或移除。
- **注意** 同一 manager/prompt/IPC 文件由 Codex 串行；交接不再等待 Batch 3 视觉 Artifact。真实外部接续另外核验。

#### B7-U07 · 用户确认跨 Runtime 交接

**P1 · Antigravity · 复杂度 medium**

- **目标** 用户能够先看清要共享的内容，再决定是否在新 Runtime 中继续。
- **实施** 复用 TaskDetail/PlanReview，显示目标 Runtime 策略、工作区、简报来源，提供撤回或新方案批准入口。 显示可纳入与排除的 ProjectMemory 条目、来源和所需新批准；不跨项目自动抓取。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts)
- **依赖** 实施 `B7-C06`, `B7-U05`, `B7-U10`, `B7-U09`。契约 `B7-C01`, `M1`, `M2`。额外联调 无。
- **测试要求** 合成双 Runtime Electron 流程。真实双向结论另依 R02 和明确的真实交接测试。。
- **验收** 用户取消不会发送简报，源不确定风险可见，不会将旧批准显示为目标已授权。

#### B7-I02 · 跨 Runtime 记忆与核对联合验收

**P1 · Codex · 复杂度 medium**

- **目标** 执行后能核对批准预期，并让下一个对话按授权继续使用项目上下文。
- **实施** 用隔离 profile、两个无敏感 Git 项目、合成 Native/ACP 通过真实 Electron IPC 串联验证。先做验证与记忆，再做经审阅交接；独立记录真正 OpenCode 或 Provider 未验的部分。
- **工作树与分支** `worktrees/phase-b7-product` · `integration/phase-b7-product`。最终整合 Codex。
- **涉及文件** [launch-execution-ui-audit.cjs](../../audit/launch-execution-ui-audit.cjs) · [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx)
- **依赖** 实施 `B7-C06`, `B7-C07`, `B7-C08`, `B7-C09`, `B7-U09`, `B7-U10`, `B7-U07`。契约 `B7-C01`, `M1`, `M2`, `S1`。额外联调 无。
- **测试要求** 正常 macOS 执行 npm test、typecheck、build；专项覆盖 restart、project move、conflict、missing evidence、permission denial、old approval 与 no Context 不越权。。
- **验收** 用户读到批准范围和四类观察，接续时预览记忆和新授权，第二项目无法读取第一项目。 Fixture 验证结果带标签。真实交接与模型实际行为需要 R02 之后另行授权实测。


### 批次 3 · Advanced Experience（首发后，待批准）

#### B7-U04 · 任意版本比较与独立技术细节（延期）

**P1 · Antigravity · 复杂度 medium**

- **目标** 长方案可审阅，多次修订可直接比对。
- **实施** 首发后评审长方案的独立技术细节视图和任意版本选择（例如 v1→v3）。拟复用 proposals.compareRefs 与冻结 Markdown。按任务类型定制独立预览的工作已删除。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [Markdown.tsx](../../galaxy-code/src/renderer/src/components/Markdown.tsx) · [plan.ts](../../galaxy-code/src/renderer/src/lib/plan.ts)
- **依赖** 实施 `B7-I01`。契约 `B7-C01`。额外联调 无。
- **测试要求** 隔离 Electron 验证长方案、v1/v3、窄栏与旧数据。
- **验收** 非相邻版本可独立选择，Main 校验两端完整引用。技术细节与冻结版本一致，旧版缺项标为未知。

#### B7-C05 · 视觉预览版本绑定与适用规则（延期）

**P1 · Codex · 复杂度 medium**

- **目标** 合适的任务有可核对的示意预览，用户知道预览对应哪版方案。
- **实施** 优先复用冻结 Markdown 内文本/图示。若引用 artifact，将不可变 ID、内容哈希和当前 chat/project 绑定到 Main 认可的版本；评阅时核验并对篡改或未知格式安全回退。先验证既有渲染边界。文本/配置任务可省略。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [prompt.ts](../../galaxy-code/src/main/agent/prompt.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposalModel.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalModel.ts) · [proposals.ts](../../galaxy-code/src/shared/proposals.ts)
- **依赖** 实施 `B7-I02`。契约 `B7-C01`。额外联调 无。
- **测试要求** 哈希/引用变更、旧版预览、安全拒绝、无预览回退、四类任务适配测试。。
- **验收** 预览与指定冻结版本严格对应，旧版本或变化内容不自动进入新批准。 现有渲染路径若无法受控展示不可信内容，保留静态 Markdown/文件清单。
- **注意** 是否需要将外部 artifact 纳入批准语义以及安全渲染范围，需为本任务独立评审。

#### B7-U06 · 可选的技术与视觉说明（延期）

**P1 · Antigravity · 复杂度 medium**

- **目标** 技术读者能展开细节，UI/流程需求有对应示意。
- **实施** 在 PlanReview 内复用 Markdown 和现有 VisualView 入口，以明确版本的模拟预览展示。重构显示文件变化摘要；无安全预览则显示完整方案。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [Markdown.tsx](../../galaxy-code/src/renderer/src/components/Markdown.tsx) · [VisualView.tsx](../../galaxy-code/src/renderer/src/components/VisualView.tsx)
- **依赖** 实施 `B7-C05`。契约 `B7-C01`。额外联调 无。
- **测试要求** 隔离 Electron 检查预览版本切换、无样本回退、简单任务不强塞预览与技术详情。。
- **验收** 检查工作区与 artifact 归属，哈希/版本失配或安全渲染不可用时回退到静态方案。 通过现有受约束 VisualView/Markdown 验证至少一种安全交互示意，无网络、脚本或高权限能力的扩张；最终依现有渲染能力和单独安全评审核验。

#### B7-U08 · 协作偏好和后台轻量提示（首发后）

**P2 · Antigravity · 复杂度 low**

- **目标** 用户可调整说明深度，且关闭 Monitor 时能看到待关注任务。
- **实施** 仅使用已存在的设置和宿主状态，偏好不能控制审批权限。以真实事件显示后台计数，重叠提示只针对能证实的共享目录或路径。
- **工作树与分支** `worktrees/agent-b-b7-product` · `agent-b-b7-product`。最终整合 Codex。
- **涉及文件** [Settings.tsx](../../galaxy-code/src/renderer/src/components/Settings.tsx) · [Sidebar.tsx](../../galaxy-code/src/renderer/src/components/Sidebar.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [executionStore.ts](../../galaxy-code/src/renderer/src/execution/executionStore.ts)
- **依赖** 实施 `B7-U05`, `B7-U07`, `B7-I02`。契约 `B7-C01`。额外联调 无。
- **测试要求** 设置默认和兼容性、状态切换、两个项目共享身份、关闭 Monitor 的显示。。
- **验收** 提示跟现有状态数据一致，协作设置保持既有批准策略。
- **注意** 首发后由所有者安排，复用 U05/U07 的状态和导航。


### 批次 R · 独立 Runtime 验收

#### B7-R01 · 真实 Runtime 环境准备

**P0 · Codex · 复杂度 medium**

- **目标** 明确真实验收版本、费用与可访问数据，宿主批次可独立实施。
- **实施** 在用户授权的隔离环境准备 Provider/模型和 OpenCode 二进制。先复核 real initialize/session/new、Bridge 工具和工作树协议，阶段内不发模型请求。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [native.ts](../../galaxy-code/src/main/engines/native.ts) · [acp.ts](../../galaxy-code/src/main/engines/acp.ts) · [restrictedPolicy.ts](../../galaxy-code/src/main/omniharness/runtime/restrictedPolicy.ts) · [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts)
- **依赖** 实施 无。契约 无。额外联调 无。
- **测试要求** 正常 macOS 回环和开销配置检查；放行前仅协议级别探测。。
- **验收** 记录版本、环境、数据出站、模型、辅助调用与预算上界。没有可验证上限时保留未知并等待批示。
- **注意** 所列文件仅备查。凭据和安装由用户授权；不会以历史 OpenCode 版本冒充当前。

#### B7-R02 · 两种 Runtime 分开真实验收

**P0 · Codex · 复杂度 high**

- **目标** 明确真正可用的执行路径和外部权限局限。
- **实施** 分别授权 Native 与 OpenCode 的最小任务，以独立 profile、non-sensitive Git 仓库和 OS 限制运行。运行中检查批准、一次 Edit 或安全等价验证、事件、取消、工作树与用量。实际权限偏差即停。
- **工作树与分支** `worktrees/agent-a-b7-core` · `agent-a-b7-core`。最终整合 Codex。
- **涉及文件** [native.ts](../../galaxy-code/src/main/engines/native.ts) · [acp.ts](../../galaxy-code/src/main/engines/acp.ts) · [executionGovernance.ts](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts) · [capabilityRegistry.ts](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts)
- **依赖** 实施 `B7-R01`, `B7-I01`。契约 `B7-C01`。额外联调 无。
- **测试要求** 对具体版本、配置、路径和外部副作用作实测，先验证宿主再看实际外部表现。。
- **验收** Native 与 OpenCode 分别给出用量、事件与 Host/Runtime 边界；只将匹配实测路径标 live-tested。 若一条 Runtime 路径被阻塞，记录尚未验收，另一条可独立验收。 有条件时记录真实运行中的阶段、耗时和粗略 ETA；证据不足时验证 unknown。
- **注意** 所列文件仅备查。终止、工作树外行为和硬费用上限不能从宿主通过推断。

## C01 落地的产品约束

- **U01** 复用正式 SidePanel/Markdown，显示六项内容和四类纠错。相邻 v1→v2 比较调用 C01 的 proposals.compareRefs；旧版缺项显示未知，简单任务无需复杂预览。静态说明使用现有 GFM 表格、列表、标题和代码块。
- **M1/M2** 项目 Runtime 分享白名单默认拒绝。Native 保存任务提炼候选记忆要用户确认；条目状态、修订或授权变化时重新核验。Restricted ACP 只读接收明确授权的投影，保留现有读写与 Bridge 边界，并审计实际附送内容。
- **S1** C02 要求在批准正文尽量列相对文件路径，并标未知。只从批准版本对照宿主观察，证据不足显示“暂时无法判断”。界面用中文解释事后范围核对，不展示内部字段名或承诺拦截。

## B7.3 范围、排期与 ETA

- **删除** U04 独立结构化预览、I02 对 U04 的门禁及 U08 对 U06 的调度依赖。自动架构图生成与独立视觉生成引擎不进入首发。
- **延期** 任意非相邻版本比较、独立技术细节、Artifact 绑定、Mermaid、自动架构图、HTML Artifact、交互预览与 U08，详见范围决策。
- **简化** U01 用同一冻结版本完成文本评阅和相邻差异；C03/U03 在现有 Monitor 加入 Main 权威的粗略 ETA，I01 验证。已有时间戳和阶段证据继续使用。无历史时估计标为粗略、低可信度，证据不足时显示 unknown。
- **排期** 视觉工作预计释放 3–5.5 人日，粗略 ETA 预计投入 1–1.5 人日，净释放约 1.5–4.5 人日。19 天是课程交付窗口。估算依据、Agent 分工与验收详见 [范围决策](B7_3_SCOPE_REDUCTION.md)。

## 安全与未决事项

- **Scope Deviation 是事后只读核对，不是事前写入拦截。**
- **AUTHORITY** TypeScript Main 唯一审批与任务权威，保持 Runtime Adapter 和 typed Electron IPC；无 FastAPI、Python Memory 和新持久化权威。
- **IMMUTABILITY** ProposalVersion 不可变，批准绑定版本哈希；新版本与目标 Runtime 要独立批准。
- **GATE** Memory、预览和范围观察不能发放权限、绕过宿主 Gate 或恢复旧 executionGeneration。
- **ACP** Restricted ACP 保留宿主写入硬拒绝、工作树受限读、Ask/TodoWrite 白名单。OpenCode 自有工具和 OS 边界不变。
- **TOCTOU** CORE-01 路径创建/删除竞态仍存在。
- **PARTIAL_PATCH** Native 多文件补丁可能部分应用。
- **DELEGATED** Native 子进程/委托操作及停止程度仍受外部能力限制。
- **LIVE** Fixture 与 Live 分别验收，真实用量、费用上限及运行时能力仍需独立核验。

待决定

- 用户是否批准 Batch 1 及 R 轨的独立环境、模型、OpenCode 路径、预算、数据出站。C01 双方签收精确类型后才开始共享实现。
- Batch 2 的记忆本地保存上限、可检查附送正文的默认保留/清除期限、Restricted ACP 分享授权交互。默认最小出站且隐私优先。
- 范围 Markdown 约定、哪些目录/模块映射可确认、现有快照对 rename 和路径级 coverage 的可证明性；无法确定时默认 Uncertain。
- 首发后评审外部 Artifact 的批准绑定与安全渲染。Python 迁移与硬范围拦截另议。

延期

- `AFTER-B7-ETA-CALIBRATION`。更精细的历史校准与预测模型等待足够样本；首发交付粗略区间。
- `AFTER-B7-ENFORCEMENT`。强制文件范围门禁需要独立安全设计。B7-C09/U10 只做事后核对。

[产品价值修订与设计细节](B7_1_PRODUCT_VALUE_REVISION.md) · [机器可读路线图](B7_FINAL_ROADMAP.json)
