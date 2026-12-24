# OmniHarness B7 最终开发路线图

**待批准** 这是 B7 的单一开发排期。现有宿主路径均沿用 B6.1 基线；真实 Native 和 OpenCode 模型执行分别待验收。

## 开发批次

| 批次 | 产品目标 | 完成条件 |
| --- | --- | --- |
| 1 | 最小意图对齐与可信执行闭环 | 在隔离 Electron 以合成模型完成复杂目标→v1→修正→v2→批准 Build→监控与恢复，并检查 Gate。 |
| 2 | 完整方案预览与历史证据 | 长方案可读、任意版本比较、多项目历史与证据来源一致。 |
| 3 | 适用技术/视觉预览与显式交接 | 安全版本绑定和可选预览、授权不继承的结构化交接；长期体验可按剩余工期裁剪。 |
| R | 独立 Runtime 真验收 | 按 Runtime 单独授权，实测配置、操作、用量和未覆盖范围。产品批次可在 fixture 环境推进，外部发布声明仍依真实证据。 |

### 第一批范围

- 首批批准以完整 v2 与显式批准后的可追溯执行为中心。复杂度是建议，风险是独立授权；只要审批保护和完整正文可用，就不等待全高面板、视觉引擎或新 schema。
- GAP-01/03/04/05/06 与意图闭环同批。GAP-09 映射、GAP-12 错误脱敏随其调用链一并验收，GAP-15 只处理阻碍首批的截断/标签。完整对比和界面细节随后。
- GAP-18 保留自适应预览目标，首批只交付阅读完整冻结方案。批次 2 完善方案预览和技术结构，批次 3 在可核验版本绑定与可用渲染路径成立后接入适用技术/视觉预览。
- 不开发 Shared Project Memory 或 ETA。GAP-10 按观察事实实施，机器化声明范围/偏离检测独立延期。真实模型门槛和宿主开发分开。

优先复用 Galaxy Code 的现有 IDE、文件树、Terminal、Agent 执行、PlanReview、Markdown、Git 与 Diff。保持每项变更在现有宿主框架之内。首批的完成判定是用户可看懂、纠正并批准一次真实通过 IPC 的隔离任务；此处模型可以用明确标注的合成响应。

## 数据权威与契约

- **方案与批准** TS Main ProposalManager + ProposalRepository 继续唯一权威。当前 ProposalVersion 保存完整规范化 Markdown 与内容哈希，保留原版本、父版本、来源与 goal。ApprovalRecord 用 proposalId/version/contentHash、approvalId 以及 project/chat、Runtime/workspace 策略和配置指纹批准。审批历史追加。
- **任务关联** Main 持久化 ExecutionTask 中的 ProposalBuildBinding，含版本引用与 approvalId；在受批准 Build 创建任务时保存任务初始能力快照 capabilitySnapshotId 和指纹。工作区准备后绑定 workspaceId/目录身份/基准；在实际启动时另存 executionCapabilitySnapshotId/指纹和 runtimeSessionId。当前代码的 ApprovalRecord 不直接持有快照 ID。
- **事件与代次** ExecutionGovernance 唯一创建、迁移和废止任务/代次；运行时及宿主入口重新验证。取消、撤销、修订或重启不会从历史 task 恢复授权。事件按 taskId/sequence/eventId 引用，保留 source/evidence。
- **Python Core** 保留既有 P0 sidecar 和健康接口，B7 的 Proposal、Approval、Task/Governance、Capability、Runtime 与 IPC 不依赖它。现有长期 Python 方向按独立决策保留；未来有明确需求及可证明的一次性切换才迁移单领域，禁双写和双审批。宿主 Gate 永远在实际操作入口。
- **Renderer 与 DTO** 保留 window.galaxy.proposals/execution 的类型化 IPC 与同源校验。Renderer 发送意图、用户决定、明确 ID/期望版本，而不是内容权威或授权布尔值。展示用 projection 只读，缺数据使用 null/unknown；Main 汇总历史绑定与当前准入，读取过程无副作用。

首批冻结对象和例子。冻结指双方按下表在 B7-C01 提交中确认精确 TypeScript 类型、输入验证、空值语义及示例。下表是工作契约，尚未写入源码。

| 接口面 | 最小数据 | 必备样例 |
| --- | --- | --- |
| ProposalRef, revision input | proposalId/version/contentHash, chatId, correctionText。首次 Plan 复用已有入口；修订预期引用在 Main 启动处校验。 | stale, cancel, invalid text, existing imported v1 |
| Proposal review and eligibility | 保留 ProposalReview 与既有 decide/compare/Build。扩展当前资格码、历史 task 绑定、可空版本/目标与安全行动。业务枚举例 approved_eligible / consumed / stale / scope_changed / revoked / superseded / rejected / draft_changed / unknown；传输错误走既有封套。 | 同一个任务历史上已批准而当前 revoked；缺方案或快照不可当成有效 |
| Runtime policy & historical capability | runtimeId、当前配置 profile/模式/权限提示、observedAt、逐路径 availability/classification/enforcement/evidence。任务区分 admissionSnapshotId 与 executionSnapshotId，保留原 DTO capabilitySnapshotId 语义；当前观察另列。 | Restricted 配置已知但 runtime live 未验；历史归档缺失返回 unknown |
| Task identity and event pagination | TaskSummary/TaskDetail 保留 taskId/projectId/chatId/status，增加可空展示标签和安全错误/行动码；事件固定 taskId/sequence/eventId/sources 和现有 cursor。批次 1 使用有界轮询与重读最新页，必要时逐页衔接到已知事件。 | 跨项目切换、活跃到终态、断线后恢复、重复或缺分页 |
| Error & recovery semantics | Main 负责脱敏错误码与当前可用操作；面板提供 inspect、review、revise 或重新批准入口。终止状态未确认时禁用涉及工作区继续执行的 CTA。 | 未知退出、取消、看变更、审批消费、Provider 不可用 |

## 两个 Agent 的工作边界

- **Codex** 独立分支 `agent-a-b7-core`，基于经双方审阅的 B7-C01 契约提交。唯一负责 `galaxy-code/src/main/**`, `galaxy-code/src/shared/**`, `galaxy-code/src/preload/**`, `galaxy-code/tests/main/**`, `galaxy-code/tests/shared/**`, `整合 worktree 与端到端 harness`。
- **Antigravity** 独立分支 `agent-b-b7-product`，基于同一个 B7-C01 契约提交。唯一负责 `galaxy-code/src/renderer/**`, `galaxy-code/tests/renderer/**`, `产品验收记录与界面截图`。

具体目录归属优先于跨层验收任务的涉及文件。例如集成任务中的 Renderer 入口供核对，仍由 Antigravity 修改。PlanReview/Composer/SidePanel 只由 Antigravity 在同一分支逐项改动，executionApi/manager/共享类型只由 Codex 改动。双方共享变更需求通过契约补丁协调，不各自加字段或重定义模型。

### 可并行

- `B7-C02`, `B7-U01`, `B7-U03`。C01 冻结后可并行。前端可先走 typed fixture，U01 和 U03 为不同 Renderer 文件；Antigravity 一人用同一分支可交错推进。
- `B7-C03`, `B7-U02`, `B7-U03`。C02 后 Codex 串接 C03；U01 后 Antigravity 接 U02。U02 不写执行 adapter 或 TaskDetail；恢复卡由 U03 消费。
- `B7-U04`, `B7-C04`, `B7-R01`。B7-I01 宿主验收后完整评阅和历史接口分属两侧。R01 单独授权，可在首批期间开始。

### 必须串行

- B7-C01 → B7-C02 → B7-C03 → B7-I01。冻结输入，再接同一 manager/proposal/IPC 的写入序列，最后走真实 IPC。
- B7-C01 → B7-U01 → B7-U02 → B7-I01。Composer/PlanReview/SidePanel 使用同一作者的单线顺序。U03 的真实验收也必须等 C03。
- B7-U04 → B7-C05 → B7-U06。完整评阅先确定旧版和长文结构，再绑定示意内容与其版本。
- B7-C05 → B7-C06 → B7-U07。核心分支写相同 Proposal/审批文件须串行；跨 Runtime 真实结论另受 R 轨约束。
- B7-R01 → B7-R02。具备环境与独立授权才使用真实模型；R02 因首批产品流程验收还需要 B7-I01。

### 独立验收与最终整合

- **Codex** 发布共享契约、通过 Main/共享权限回归、保留原生工具边界；集成前证明 clean worktree、已审 diff、无生产凭据。
- **Antigravity** 使用冻结契约和隔离 fixture 通过 Renderer 测试；记录复杂需求→纠错→批准、普通入口、Restricted 选项、双任务、恢复、浅深色等交互证据；在合并后的真实 IPC 上再验收。
- **联合验收** Codex 从审阅通过的 core/UI 提交逐项整合，Antigravity 独立复验电子桌面。正常 macOS 运行 npm test/typecheck/build；验收失败不换夹具、不削弱规则。未实测的 Provider/ACP 能力不标完成。

Codex 负责最终集成。两个 Agent 各自在隔离工作树提供文件清单、实际测试和提交。批准审阅后按契约、Main、Renderer 顺序应用到指定集成分支；没有自动合并 main 或推送。真实运行证据和 fixture 验收分别记录。

## 任务清单

### 批次 1 · 最小意图对齐与可信执行闭环

#### B7-C01 · 冻结 Main/Renderer 接触面

**P0 · Codex · 复杂度 medium**

- **产品目标** 两个 Agent 可从相同契约开始，用户看到的批准和 Runtime 状态可追溯。
- **实现范围** 现有 proposals/execution API 加法扩展。在独立契约提交冻结输入、只读 DTO、错误枚举、分页语义和最小示例。定义显式修订与冻结版本引用；先冻结接口与 fixture，再接 Main 实现。
- **涉及文件** [proposals.ts](../../galaxy-code/src/shared/proposals.ts) · [execution.ts](../../galaxy-code/src/shared/execution.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [omniharness.ts](../../galaxy-code/src/shared/omniharness.ts) · [index.ts](../../galaxy-code/src/preload/index.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts)
- **依赖与来源** 前置 无。GAP `GAP-01`, `GAP-02`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-06`, `GAP-12`。
- **测试** 类型检查、现有 IPC 兼容性契约测试、静态隔离 fixture。
- **验收** 两 Agent 用同一版契约和同一锁定提交开分支。主进程拥有授权，UI fixture 按开发开关明确标识。 返回值能分别表达历史批准、当前准入、Runtime 配置与证据。旧记录、未知、缺失与错误均有样例。

#### B7-C02 · Native Plan 纠错与完整版本

**P0 · Codex · 复杂度 medium**

- **产品目标** 用户能指出理解偏差，并读到完整的新方案。
- **实现范围** 复用 ChatManager 的 Native Plan 和 ProposalManager 的事务。显式纠错指向 expected ProposalRef 与纯文本意见，校验与启动作废处使用同一串行通道。要求复述误解、修正意图并产出完整 Markdown；保留现有产物写入边界及原始目标引用。不得从普通发送自动升级权限。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [prompt.ts](../../galaxy-code/src/main/agent/prompt.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposalModel.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalModel.ts)
- **依赖与来源** 前置 `B7-C01`。GAP `GAP-01`, `GAP-02`, `GAP-05`, `GAP-16`。
- **测试** proposalManager 和 proposalIntegration 定向回归。用合成模型覆盖正常、失败、中断、排队、双重点击和并发修订。
- **验收** 隔离项目 v1→完整 v2；v1 与旧批准保留为历史，旧代次后续受控操作被拒绝。 修订开始后模型失败或取消不复活旧批准。过时修订失败并返回最新引用；无批准请求不能创建受治理 Build。
- **注意** 必须显式选择 Native 规划；切换运行时前展示影响，审批适用的执行 Runtime 与工作区重新校验。

#### B7-C03 · 任务、批准、策略和恢复的宿主查询

**P0 · Codex · 复杂度 medium**

- **产品目标** 正在做什么、批准是否仍有效和还能采取什么措施均有可信来源。
- **实现范围** 复用 executionApi、TaskRepository 和 Registry。任务查询直接使用 taskId 与绑定，不调用可能捕获新草稿的 ProposalManager.review。提供可空项目/聊天/目标标签、当前能力及批准/运行绑定的历史快照摘要、脱敏原因与可用操作。保留现有分页和失败封套，首批配合有限轮询。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [taskRepository.ts](../../galaxy-code/src/main/omniharness/governance/taskRepository.ts) · [capabilityRegistry.ts](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts) · [executionGovernance.ts](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts)
- **依赖与来源** 前置 `B7-C01`, `B7-C02`。GAP `GAP-01`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-06`, `GAP-12`。
- **测试** governance/execution、proposalIntegration、capabilityRegistry 定向测试。覆盖缺失归档、陈旧 scope、已消费批准、未知终止和跨项目。
- **验收** 查询不写方案/批准/快照，不改变代次。历史绑定、当前准入和当前选择的策略分开返回。 当前/历史摘要只披露最小字段。已批准但已消费、撤销、被取代、工作区或 Runtime 不匹配、已失联分别有明确返回。
- **注意** 已知 Restricted 静态模式可禁用，连接与配置未观察时保持未知。无批次内的策略改写。

#### B7-U01 · 最小意图对齐与纠错界面

**P0 · Antigravity · 复杂度 medium**

- **产品目标** 用户在执行前能读懂完整意图，随时提出纠正并单独批准修订版。
- **实现范围** 复用 Composer、PlanReview、SidePanel 现有加载与 Markdown。复杂或不清楚时建议显式 Native Plan，风险提示独立；保留简单任务原有路径。展示目标、预期结果、建议范围、风险/未知项及完整冻结文本，提供纠错入口和旧版回看。首批可用现有方案页面和安全的纯文本后备。
- **涉及文件** [Composer.tsx](../../galaxy-code/src/renderer/src/components/Composer.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [plan.ts](../../galaxy-code/src/renderer/src/lib/plan.ts)
- **依赖与来源** 前置 `B7-C01`。GAP `GAP-01`, `GAP-02`, `GAP-16`。
- **测试** Renderer 交互测试和产品内合成响应验收，覆盖可读完整文本、取消纠错和过时请求。
- **验收** 从复杂需求发现 Plan，阅读完整 v1，指出误解，读到完整 v2，v2 需显式审批。 简单任务入口和审批策略不变；无法解析的旧版完整展示，通俗说明与完整正文不会来自不同版本。
- **注意** 使用冻结 DTO 编写界面及 fixture 可与 C02 并行，真实 IPC 验收在 C02 落地后。

#### B7-U02 · 治理快捷入口与 Restricted 选择

**P0 · Antigravity · 复杂度 medium**

- **产品目标** 用户在取消、冲突、错误和 Runtime 选择时能采取安全下一步。
- **实现范围** 统一 Continue、Fix with Agent、冲突处理的可用动作。复用 U01 纠错入口，仅按 Main 的策略/eligibility 允许检查、复审或用户显式批准的新 Build；选择器区分订阅与 Runtime，并展示 Restricted 宿主与外部责任。清洗通用报错并解释 Python Core 健康提示。
- **涉及文件** [Composer.tsx](../../galaxy-code/src/renderer/src/components/Composer.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [SubscriptionPicker.tsx](../../galaxy-code/src/renderer/src/components/SubscriptionPicker.tsx) · [PythonCoreNotice.tsx](../../galaxy-code/src/renderer/src/components/PythonCoreNotice.tsx) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx)
- **依赖与来源** 前置 `B7-C01`, `B7-U01`。GAP `GAP-01`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-12`。
- **测试** 组件测试覆盖普通与受治理聊天、已消费/陈旧状态、OpenCode 模式切换和收窄的错误文案。
- **验收** 受治理快捷入口不再调用普通 Build/send 绕路；OpenCode 的 Ask/Plan/Multitask 与 Native 权限选项不作为 ACP 可用操作。 允许点开检查/复审；终止不明时没有自动继续、改范围、合并或恢复执行。
- **注意** Main 门禁保留；U02 的真实 IPC 验收依赖 C03，U02 与 U01 涉及同一 Renderer 文件须串行。

#### B7-U03 · 实时 Monitor 与可读证据

**P0 · Antigravity · 复杂度 medium**

- **产品目标** 用户能分清两个项目的任务，及时看到进展、取消与事实来源。
- **实现范围** 复用 executionStore/adapter 和现有查询；活跃态启动有界轮询，按 taskId/请求代数隔离、去重并衔接旧游标，空闲/卸载停止。显示真实阶段和耗时；修复 task.lifecycle 与 tool.Read 标签/折叠，呈现历史批准和当前状态、恢复卡与脱敏错误。在触及活动面板时仅修复阻碍读写的截断和标签。
- **涉及文件** [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts) · [executionStore.ts](../../galaxy-code/src/renderer/src/execution/executionStore.ts) · [viewModels.ts](../../galaxy-code/src/renderer/src/execution/viewModels.ts) · [ExecutionMonitorPane.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionMonitorPane.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [ExecutionTimeline.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionTimeline.tsx) · [RuntimeStatusPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/RuntimeStatusPanel.tsx) · [ProposalStatusCard.tsx](../../galaxy-code/src/renderer/src/components/execution/ProposalStatusCard.tsx)
- **依赖与来源** 前置 `B7-C01`。GAP `GAP-03`, `GAP-05`, `GAP-06`, `GAP-09`, `GAP-12`, `GAP-15`。
- **测试** 现有 Renderer execution 套件扩充。使用假时钟与乱序响应验证重叠轮询、分页、切换、断线、终态和取消幂等。
- **验收** 两项目任务身份稳定，running/cancelling 自动刷新；经终态最后重取后停止轮询。归并页面无重复和永久缺口。 Host、Agent 自报、工作区观察保留来源。旧快照缺失和历史批准不以当前绿色有效替代。
- **注意** U03 只在 Antigravity 同一分支内由一人修改 adapter 和 Monitor；与 U01 核心文件隔离，可与 C02/C03 并行使用 fixture。

#### B7-I01 · 整合首批并验收宿主闭环

**P0 · Codex · 复杂度 medium**

- **产品目标** 提供可演示且可审计的首批产品路径。
- **实现范围** 按契约→Core→Renderer顺序集成到单独审阅分支。使用临时仓库、隔离 app 数据与本地合成模型流走正常 Electron 入口。Antigravity 执行独立交互验收，Codex 维护集成证据。
- **涉及文件** [launch-execution-ui-audit.cjs](../../audit/launch-execution-ui-audit.cjs) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [ExecutionMonitorPane.tsx](../../galaxy-code/src/renderer/src/components/execution/ExecutionMonitorPane.tsx)
- **依赖与来源** 前置 `B7-C02`, `B7-C03`, `B7-U01`, `B7-U02`, `B7-U03`。GAP `GAP-01`, `GAP-02`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-06`, `GAP-09`, `GAP-12`, `GAP-15`。
- **测试** 正常 macOS 构建环境执行 npm test、npm run typecheck、npm run build；隔离 Electron fixture 产品验收。
- **验收** 新用户从复杂目标→v1→纠错→完整 v2→明确批准→执行已批准内容→可见事件/Diff→安全恢复；记录撤销、错误及旧审批拒绝。 验证无未经批准的项目实施写入，受治理批准/取消不可由 UI 绕过。记录真实模型待验状态。

### 批次 2 · 完整方案预览与历史证据

#### B7-U04 · 完整方案审阅和任意版本比较

**P1 · Antigravity · 复杂度 medium**

- **产品目标** 长方案可审阅，多次修订可直接比对。
- **实现范围** 完善现有 SidePanel 评阅容器。组织通俗目标、结果、影响、风险和逐段技术正文，复用现有 proposals.compare 和 Diff。首批冻结内容契约保持兼容。
- **涉及文件** [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [Markdown.tsx](../../galaxy-code/src/renderer/src/components/Markdown.tsx) · [plan.ts](../../galaxy-code/src/renderer/src/lib/plan.ts)
- **依赖与来源** 前置 `B7-I01`。GAP `GAP-02`, `GAP-13`。
- **测试** 组件测试与隔离 Electron 长方案、v1/v3、窄栏及无结构旧数据。
- **验收** 用户可展开技术细节，必要时回看完整冻结正文，任意比较不改变批准，迟到结果不覆盖当前版本。

#### B7-C04 · 证据关联与历史任务检索接口

**P1 · Codex · 复杂度 medium**

- **产品目标** 跨对话找回结果并看见变化的来源与覆盖。
- **实现范围** 沿用 taskId 与 workspace identity、checkpoints 和 task review。查询在分页前按授权项目和已保存标签过滤；证据只按确定关联映射，来源未知不推断。
- **涉及文件** [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts) · [taskRepository.ts](../../galaxy-code/src/main/omniharness/governance/taskRepository.ts) · [review.ts](../../galaxy-code/src/main/services/review.ts) · [execution.ts](../../galaxy-code/src/shared/execution.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖与来源** 前置 `B7-I01`。GAP `GAP-10`, `GAP-11`。
- **测试** 本地持久仓库、跨项目过滤、多页同名、tracked/untracked、缺失证据与路径身份回归。
- **验收** 后续页的同名 task 可按项目和标题正确定位；已跟踪 Diff、未跟踪观察和外部 Runtime 自报可区分。

#### B7-U05 · 跨视图证据与历史产品体验

**P1 · Antigravity · 复杂度 medium**

- **产品目标** 聊天和 Monitor 的证据意思一致，界面可查找历史且容易浏览。
- **实现范围** 复用 Timeline、TaskList、Diff 和主窗口样式。增加项目/目标过滤、来源标签和工作树变化解释。合并空进度、浅色对比、窄栏、去 frontmatter 与入门提示。用 C03 摘要呈现简洁能力对比。
- **涉及文件** [Timeline.tsx](../../galaxy-code/src/renderer/src/components/timeline/Timeline.tsx) · [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [RuntimeStatusPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/RuntimeStatusPanel.tsx) · [ProgressPanel.tsx](../../galaxy-code/src/renderer/src/components/execution/ProgressPanel.tsx) · [styles.css](../../galaxy-code/src/renderer/src/styles.css) · [App.tsx](../../galaxy-code/src/renderer/src/App.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts) · [viewModels.ts](../../galaxy-code/src/renderer/src/execution/viewModels.ts)
- **依赖与来源** 前置 `B7-I01`, `B7-C04`。GAP `GAP-10`, `GAP-11`, `GAP-14`, `GAP-15`, `GAP-17`。
- **测试** Renderer 与隔离 Electron 窄/宽栏、暗/亮、带分页历史、仅 untracked 的验收。
- **验收** 类似事件在两个视图保留相同证据来源，未观测的路径不显示确定归因。 过滤覆盖全部查询范围，空状态选 Plan 不启动执行。保留原始冻结正文，不显示无样本进度百分比。

### 批次 3 · 适用技术/视觉预览与显式交接

#### B7-C05 · 视觉预览版本绑定与适用规则

**P1 · Codex · 复杂度 medium**

- **产品目标** 合适的任务有可核对的示意预览，用户知道预览对应哪版方案。
- **实现范围** 优先复用冻结 Markdown 内文本/图示。若引用 artifact，将不可变 ID、内容哈希和当前 chat/project 绑定到 Main 认可的版本；评阅时核验并对篡改或未知格式安全回退。先验证既有渲染边界。文本/配置任务可省略。
- **涉及文件** [prompt.ts](../../galaxy-code/src/main/agent/prompt.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposalModel.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalModel.ts) · [proposals.ts](../../galaxy-code/src/shared/proposals.ts)
- **依赖与来源** 前置 `B7-U04`。GAP `GAP-02`, `GAP-18`。
- **测试** 哈希/引用变更、旧版预览、安全拒绝、无预览回退、四类任务适配测试。
- **验收** 预览与指定冻结版本严格对应，旧版本或变化内容不自动进入新批准。 现有渲染路径若无法受控展示不可信内容，保留静态 Markdown/文件清单。
- **注意** 是否需要将外部 artifact 纳入批准语义以及安全渲染范围，需为本任务独立评审。

#### B7-U06 · 可选的技术与视觉说明

**P1 · Antigravity · 复杂度 medium**

- **产品目标** 技术读者能展开细节，UI/流程需求有对应示意。
- **实现范围** 在 PlanReview 内复用 Markdown/Mermaid 和现有 VisualView 入口，以明确版本的模拟预览展示。重构显示文件变化摘要；无安全预览则显示完整方案。
- **涉及文件** [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [SidePanel.tsx](../../galaxy-code/src/renderer/src/components/SidePanel.tsx) · [Markdown.tsx](../../galaxy-code/src/renderer/src/components/Markdown.tsx) · [VisualView.tsx](../../galaxy-code/src/renderer/src/components/VisualView.tsx)
- **依赖与来源** 前置 `B7-C05`, `B7-U04`。GAP `GAP-02`, `GAP-18`。
- **测试** 隔离 Electron 检查预览版本切换、无样本回退、简单任务不强塞预览与技术详情。
- **验收** 四类预览路由和退化状态清楚，模拟示意与实际变更/验证分开展示，预览无需执行或隐式批准。

#### B7-C06 · 冻结交接简报与新授权

**P1 · Codex · 复杂度 high**

- **产品目标** 切换 Runtime 后显式保持已审阅的必要上下文。
- **实现范围** 复用交接 transcript 和任务证据生成可审阅简报。Main 绑定源任务及目标 Runtime/工作区，用户确认后的内容与新的批准一致；保留受治理 Build 排除普通 replay 的保护。
- **涉及文件** [manager.ts](../../galaxy-code/src/main/agent/manager.ts) · [proposalManager.ts](../../galaxy-code/src/main/omniharness/collaboration/proposalManager.ts) · [proposals.ts](../../galaxy-code/src/shared/proposals.ts) · [api.ts](../../galaxy-code/src/shared/api.ts) · [ipc.ts](../../galaxy-code/src/main/ipc.ts) · [index.ts](../../galaxy-code/src/preload/index.ts)
- **依赖与来源** 前置 `B7-C04`, `B7-I01`, `B7-C05`。GAP `GAP-07`。
- **测试** 合成双 Runtime 集成，覆盖旧授权不继承、终止未知、简报变化、跨项目拒绝及接入前确认。
- **验收** 只有用户审阅的载荷可提交，目标 Runtime 必须新批准并新建 task，原工作区旧代次不可恢复。 终止未确认时阻止复用同一工作区。可使用现有证据，不要求项目记忆。
- **注意** C05→C06 为同一 Proposal 文件写入序列；C05 如撤出批次，可由 Codex 显式移除该文件调度依赖，交接业务不需要视觉预览。

#### B7-U07 · 用户确认跨 Runtime 交接

**P1 · Antigravity · 复杂度 medium**

- **产品目标** 用户能够先看清要共享的内容，再决定是否在新 Runtime 中继续。
- **实现范围** 复用 TaskDetail/PlanReview，显示目标 Runtime 策略、工作区、简报来源，提供撤回或新方案批准入口。
- **涉及文件** [TaskDetail.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskDetail.tsx) · [PlanReview.tsx](../../galaxy-code/src/renderer/src/components/PlanReview.tsx) · [adapter.ts](../../galaxy-code/src/renderer/src/execution/adapter.ts)
- **依赖与来源** 前置 `B7-C06`, `B7-U05`。GAP `GAP-07`。
- **测试** 合成双 Runtime Electron 流程。真实双向结论另依 R02 和明确的真实交接测试。
- **验收** 用户取消不会发送简报，源不确定风险可见，不会将旧批准显示为目标已授权。

#### B7-U08 · 协作偏好和后台轻量提示

**P2 · Antigravity · 复杂度 low**

- **产品目标** 用户可调整说明深度，且关闭 Monitor 时能看到待关注任务。
- **实现范围** 仅使用已存在的设置和宿主状态，偏好不能控制审批权限。以真实事件显示后台计数，重叠提示只针对能证实的共享目录或路径。
- **涉及文件** [Settings.tsx](../../galaxy-code/src/renderer/src/components/Settings.tsx) · [Sidebar.tsx](../../galaxy-code/src/renderer/src/components/Sidebar.tsx) · [TaskList.tsx](../../galaxy-code/src/renderer/src/components/execution/TaskList.tsx) · [executionStore.ts](../../galaxy-code/src/renderer/src/execution/executionStore.ts)
- **依赖与来源** 前置 `B7-U05`, `B7-U06`, `B7-U07`。GAP `GAP-16`, `GAP-20`。
- **测试** 设置默认和兼容性、状态切换、两个项目共享身份、关闭 Monitor 的显示。
- **验收** 提示跟同一数据源一致；无 ETA 数据采集，协作设置不改变批准策略。
- **注意** 依赖 U06/U07 属同一 Agent 的批次文件调度，可经所有者审阅调整。

### 批次 R · 独立 Runtime 真验收

#### B7-R01 · 真实 Runtime 环境准备

**P0 · Codex · 复杂度 medium**

- **产品目标** 明确真实验收版本、费用与可访问数据，宿主批次可独立实施。
- **实现范围** 在用户授权的隔离环境准备 Provider/模型和 OpenCode 二进制。先复核 real initialize/session/new、Bridge 工具和工作树协议，阶段内不发模型请求。
- **涉及文件** [native.ts](../../galaxy-code/src/main/engines/native.ts) · [acp.ts](../../galaxy-code/src/main/engines/acp.ts) · [restrictedPolicy.ts](../../galaxy-code/src/main/omniharness/runtime/restrictedPolicy.ts) · [executionApi.ts](../../galaxy-code/src/main/omniharness/governance/executionApi.ts)
- **依赖与来源** 前置 无。GAP 无。
- **测试** 正常 macOS 回环和开销配置检查；放行前仅协议级别探测。
- **验收** 记录版本、环境、数据出站、模型、辅助调用与预算上界。没有可验证上限时保留未知并等待批示。
- **注意** 所列文件仅备查。凭据和安装由用户授权；不会以历史 OpenCode 版本冒充当前。

#### B7-R02 · 两种 Runtime 分开真实验收

**P0 · Codex · 复杂度 high**

- **产品目标** 明确真正可用的执行路径和外部权限局限。
- **实现范围** 分别授权 Native 与 OpenCode 的最小任务，以独立 profile、non-sensitive Git 仓库和 OS 限制运行。运行中检查批准、一次 Edit 或安全等价验证、事件、取消、工作树与用量。实际权限偏差即停。
- **涉及文件** [native.ts](../../galaxy-code/src/main/engines/native.ts) · [acp.ts](../../galaxy-code/src/main/engines/acp.ts) · [executionGovernance.ts](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts) · [capabilityRegistry.ts](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts)
- **依赖与来源** 前置 `B7-R01`, `B7-I01`。GAP 无。
- **测试** 对具体版本、配置、路径和外部副作用作实测，先验证宿主再看实际外部表现。
- **验收** Native 与 OpenCode 分别给出用量、事件与 Host/Runtime 边界；只将匹配实测路径标 live-tested。 若一条 Runtime 路径被阻塞，记录尚未验收，另一条可独立验收。
- **注意** 所列文件仅备查。终止、工作树外行为和硬费用上限不能从宿主通过推断。

## 本路线之外

| 延期项 | GAP | 重新评审条件 |
| --- | --- | --- |
| AFTER-B7-MEMORY | `GAP-08` | 独立立项。项目事实与全局偏好分离、来源有效性与 ACP 可审阅投影需用户批准。无 B7 强依赖。 |
| AFTER-B7-SCOPE | `GAP-10` | 可机读声明范围尚未成为有约束力的批准字段。定义单一版本语义后再做事后观察告警，强制路径另行审查。 |
| AFTER-B7-ETA | `GAP-19` | 等待真实分组样本、阶段口径、独立授权。本 B7 只显示已耗时/已知阶段，不做 ETA 采集或估算。 |

## 风险与未决决定

- CORE-01 创建/删除 TOCTOU 与 Native 多文件 patch 可能部分应用。
- ACP 自有工具和外部进程、Native 子进程与服务器委托效果没有逐项宿主管控。Git Worktree 提供目录/分支隔离，外部访问仍取决于 OS。
- 真实 Provider、OpenCode 和单任务硬费用上限未经验证。只有 R 轨独立授权且实际记录覆盖后才提高证据等级。
- 队列/修订与审批存在竞态风险。Main 同一串行边界校验期望引用、revocation 和实际启动；状态变更不会恢复历史代次。
- 不可信视觉 artifact、早期结构化 scope 和 Python 写权迁移扩大范围。需要独立设计评审，缺前置保留文本和旧格式。
- 旧记录缺少项目标签或历史快照，Renderer 要明确未知并维持读取兼容。Monitor 查询失败不得静默混入 fixture。

以下事项仍需确认。

- 用户是否批准第一批产品任务和两个独立开发工作树。代码开始前两 Agent 冻结 C01 精确 DTO 示例与出错契约。
- 真实分支环境、Provider/模型和费用、OpenCode 路径/版本、数据出站、独立 OS 权限范围。各 Runtime 可独立审批与验收。
- 批次 3 外部视觉 artifact 是否进入批准哈希，以及既有 VisualView 安全复用范围；如果无法核验，只上线文本/Mermaid 安全路径。
- 长期 Python 领域迁移是否另立阶段。B7 保留 TS 唯一权威；结构化事实、范围约束与记忆/ETA 则另行评审。

[机器可读路线图](B7_FINAL_ROADMAP.json) · [候选对照与取舍](B6_2_ROADMAP_RECONCILIATION.md)
