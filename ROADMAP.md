# OmniHarness 开发路线图

## B7.1 当前产品排期（实施待批准）

[B7 Final Roadmap](reports/integration/B7_FINAL_ROADMAP.md) 是本轮开发排期。下文保留历史里程碑及架构方向；既有 Python P0 基础设施继续保留，B7 不依赖领域迁移。

1. **Batch 1 · Core Product Experience**。冻结 C01 契约。以正式 Intent Preview、引导纠错、新方案版本与独立批准完成可执行闭环，保留实时 Monitor、Runtime 能力披露和恢复。
2. **Batch 2 · Cross-Runtime Intelligence & Verification**。任务相关的结构化预览与已有证据之上，完成项目隔离的 Shared Project Memory MVP、可审计的上下文附送、重新授权的交接与只读 Scope Deviation。
3. **Batch 3 · Advanced Experience**。在安全复用和不可变版本绑定成立后扩展视觉 Artifact、交互预览与其他低优先级交互。ETA 和逐路径强制范围控制仍等待单独授权。
4. **R 轨**。实际 Native 和 OpenCode 分别确认环境、出站范围、模型和预算后独立验证。宿主/合成对端证据保持单独等级。

当前阶段只记录规划。没有改变生产代码、Task/Proposal 权威、Restricted ACP 或涉及竞态与外部副作用的既有限制。


## B4/B5 当前集成状态

执行任务与统一事件已接入 Execution Monitor 的真实 Electron IPC。任务详情、时间线、审批绑定、运行时摘要、取消及按任务工作区进行的变更审阅落在本地集成分支。验收与保留限制见 [B4/B5 集成报告](reports/integration/B4-B5_UI_INTEGRATION_REPORT.md)。B6 及后续阶段等待独立评审。


更新日期 2026-12-23 | 课程截止 2027-01-12

以 [PROJECT_BRIEF.md](PROJECT_BRIEF.md) 和 [OMNIHARNESS_ARCHITECTURE.md](OMNIHARNESS_ARCHITECTURE.md) 为依据，承接 [INTEGRATION_PLAN.md](INTEGRATION_PLAN.md) 中原有 P0/P1 排期。B0/B1/B2 已验收，B3 方案版本、审批与 Build 启动门禁已实施并通过回归。真实外部行为、完整任务治理和完全竞态保护仍有未验收项。日期是建议安排，实际取决于验收进度。

## 当前实施路线（2026-12-23 更新）

用户新确认 Python 为 OmniHarness 独立业务逻辑的主语言。下表是正式后续开发路线。原 B0–B3 已验收；下文原 B4–B7 排期与 P0/P1 产品功能优先级为历史设计参考。这里的新 P0–P5 指技术实施里程碑。

| 阶段 | 范围 | 状态 |
|---|---|---|
| P0 Python Core Foundation | Python 标准库服务、JSON-RPC 2.0、Main 生命周期、真实进程测试 | 已实施，等待本轮审查 |
| P1 Python Domain Migration | ProposalVersion、ApprovalRecord、Repository 与权限入口的逐个迁移，保持唯一权威 | 未开始 |
| P2 Execution Governance | Python 任务模型、持久化、启动授权、取消/恢复，与 TS 实际工具及 Runtime 边界集成 | 未开始 |
| P3 Capability and Event System | Python 能力快照与事件领域模型、TS 实际事件采集和宿主校验 | 未开始 |
| P4 Shared Project Memory | 项目记忆、来源、交接 | 未开始 |
| P5 Product Completion | 最小完整用户流程、真实 Runtime 验证及打包 | 未开始 |

P0 只有三个系统方法，B1–B3 业务与 Restricted ACP 不变。此前中断的 B4 TypeScript 草稿以本地 stash 保留，未纳入本轮执行。详见 [P0_TEST_REPORT.md](P0_TEST_REPORT.md)。每个阶段验收后等待用户决定下一阶段。

## 1. 已完成与当前状态

| 工作 | 状态 | 证据 |
|---|---|---|
| Galaxy Code 原始工程下载、依赖安装、构建和 macOS 启动 | 已完成 | 47344ad，原版 21/21 测试通过、typecheck/build、隔离 Electron IPC 验证 |
| 原版 Native 作业与模拟 ACP 安全探针 | 已完成第一轮 | 原版四项探针通过，包含已复现的直接 ACP 写入控制缺口及方案路径缺口 |
| 真实 OpenCode 1.18.18 ACP initialize/session/new | 已完成握手 | 真实 Agent 声明的能力与会话创建已检查，真实任务执行尚待验证 |
| 候选开源组件审查 | 已完成第一轮 | 许可证、源码、部分构建和测试见组件审查 |
| 文件操作和权限静态分析 | 已完成 | FILE_OPERATION_ARCHITECTURE、RUNTIME_PERMISSION_COMPARISON、APPROVAL_FLOW_ANALYSIS |
| 产品方向确认 | 已确定 | Native + OpenCode ACP、Restricted Runtime、宿主与外部能力分级、应用本地单机 |
| 正式架构与实现排期 | 本轮交付，待架构评审 | OMNIHARNESS_ARCHITECTURE.md、TECHNICAL_DECISIONS.md、ROADMAP.md |

原版测试结果不计作 OmniHarness 新能力通过。真实模型执行、权限配置、工具拒绝、终止与恢复仍需实测。以前审查脚本中刻意验证旧缺口存在的断言，在正式修复后应调整为目标阻断行为。

## 2. 开发依赖顺序

```mermaid
flowchart TD
  A[Architecture review and confirmation] --> B[Local engineering baseline]
  B --> C[Capability Registry / Restricted ACP policy]
  C --> D[Governance record store / Proposal versions]
  D --> E[Approval + task admission at Main]
  C --> F[Controlled tool authorization / Bridge / worktree]
  E --> G[Version-bound ExecutionContext]
  F --> G
  G --> H[EventCollector / workspace observations]
  H --> I[Minimal PlanReview and execution monitor integration]
  I --> J[Two-runtime real execution / end-to-end P0]
  J --> K[Project memory / cross-runtime handoff / recovery]
  K --> L[Demo verification / packaging checks / buffer]
```

能力和边界的核验先于宣布支持。方案版本与写入入口的边界联动后才允许新的 governed task 进入完整执行。实际方案执行入口由 Main 统一检查，UI 延后至最小闭环即可。

## 3. 第一批代码实现（架构确认之后）

架构已获确认。下表保留各批次的开发目标及验收条件，实际进度见本节末尾。

| 批次 | 目标 | 拟接入源码 | 测试及验收 |
|---|---|---|---|
| B0 基线 | 确立 OmniHarness 独立本地开发历史及测试目录，保留可追踪 upstream | 根仓库与现有 galaxy-code/ 克隆 | 上游基线可重复编译，项目目录/用户内容不丢失。现有 Renderer/IDE 功能 smoke test 通过 |
| B1 能力表 | RuntimeCapability、CapabilityRegistry、两个轻量 adapter、能力快照 | main/agent/manager.ts、engines/native.ts、engines/acp.ts、shared/acp-registry.ts | 按路径区分四类能力，报告与实测分离，未知能力不标记已验证，配置变化可触发治理重新检查 |
| B2 Restricted ACP 宿主边界 | 禁用直接写入，限制直接读取与 Bridge 白名单，绑定活跃任务/phase，失败不回退 Local | engines/acp.ts、services/bridge.ts、services/git.ts、manager.ts | 临时目录中禁止写入前后字节一致，直接写接口拒绝，不合法路径及不在列表内的工具拒绝，实际 Worktree 建立失败时保持 Restricted |
| B3 Proposal 与 Repository | 不可变 content/hash、parentVersion、状态历史、原子更新、方案审批、Build 主进程门禁与最小版本 UI | main/omniharness/collaboration、agent/manager.ts、PlanReview、现有 util/store | 已验证 92/92；v1/v2 完整历史、竞态审批、旧版/撤销/草稿变化阻断 Build、真实 UI 及重启保存 |
| B4 批准及 ExecutionTask | 在 B3 已有方案级批准和启动门禁上增加持久化任务、操作级批准、能力快照引用、执行代次与恢复 | manager.ts send/runTurn/stop/resume、session.ts、approval.ts、tools/index.ts | 任意未批准版本、hash 错误、旧审批及其他项目/Runtime 授权均不能启动。修订、取消后旧队列、回调、Bridge 受控请求无法继续 |
| B5 宿主工具治理 | 在实际受控写入前校验路径、操作范围、风险与 grant，复用原 gate 和 approval UI | tools/index.ts、tools/fs.ts、tools/patch.ts、approval.ts、workspace helpers | Edit、Delete、Notebook 或已启用的其他可控写入路径逐项测试，拒绝后文件内容/文件列表不变，允许后实际生成正确结果，取消、部分失败有证据 |
| B6 观测 | AgentActivity / HostExecutionEvent / WorkspaceChangeEvent，Worktree 观测和补偿 | session.ts、native.ts、acp.ts、checkpoints.ts、review.ts、governance/EventCollector | 模拟原生事件及真实宿主操作不混淆，新增/修改/删除与范围偏离准确记录，外部变动记录为事后观察，重启恢复有未知状态 |
| B7 最小 UI 与真实两 Runtime | 现有 PlanReview/Build 绑定版本，版本历史、Approved 标识、Restricted 说明、Timeline/Diff 任务信息 | PlanReview.tsx、lib/plan.ts、ApprovalPrompt.tsx、renderer/store、shared/api.ts、preload/index.ts、ipc.ts | Native 和 OpenCode 各完成真实独立任务。Agent 权限测试通过，用户看到限制，取消和执行轨迹如实记录 |

每项完成后执行其定向测试及必要的原版回归。涉及生产源码改动时遵循 galaxy-code/AGENTS.md 的 npm test、npm run typecheck、npm run build，使用隔离临时工程及假凭证/模拟对端验证授权拒绝，再在已配置真实 Runtime 的演示工程做实际会话检查。缺少真实认证或功能不兼容时将能力标记为待验证并优先完成其他路径，在达到两 Runtime 实际能执行的验收之前保持 P0 未完成。

B2 先以受控测试上下文验证端点、配置和工作树限制，B4、B5 将其接入实际 ExecutionContext 后再验证正常产品入口。尚未完整治理的路径仅在开发测试中使用，不能据模块单测宣布整个产品具有强制权限能力。

### 本轮实施状态（2026-12-22）

- B0 已完成。根仓库保留 OmniHarness 独立开发历史，Galaxy Code 上游历史作为合并提交的父历史，导入基线 `6530d9d` 的应用树与上游完全一致。依赖锁文件未变动，桌面临时工程的 IPC、文件与 Git 回归探针通过。
- B1 基础实现已完成。两 Runtime 的 Adapter、能力分类、不变快照、配置指纹、证据关联和实际引擎观察入口已接入。新增测试包括模拟 Native 对话及合成 ACP JSON-RPC 对端的正常 ChatManager 入口验证。
- B1 的剩余工作与治理接入相关。实际外部 Runtime 工具行为、恢复及策略遵守尚未核验。快照目前驻留主进程内存，未来由 B3/B4 引用和保存审批相关快照；执行中的策略变化需要在 B2/B4 接入强制检查。
- B2 已完成首批宿主策略实施（2026-12-23）。直接写入禁止、受限读取、Ask/TodoWrite 白名单、独立 Git Worktree、失败停止、固定基准 Diff 及能力快照关联均有合成 ACP 对端与实际宿主测试。完整回归 64/64、typecheck/build 及真实 Electron Terminal/文件/Git 探针通过。
- B2 待验证范围见 [B2_TEST_REPORT.md](B2_TEST_REPORT.md) 与 [ACP_PERMISSION_BOUNDARIES.md](ACP_PERMISSION_BOUNDARIES.md)。真实 OpenCode 自有工具及会话行为、复杂并发路径竞态防护、OS 级隔离、跨重启治理尚需进一步验证。当前 P0 未完成。
- B3 已完成（2026-12-23）。方案及批准聚合持久化，真正 Build 入口多次验证、旧路径拒绝、历史计划迁移、撤销活跃受控执行及最小版本差异 UI。原有 64 项和新增 28 项合计 92/92 通过，真实 Electron UI 与同数据重启检查通过。详细证据见 [B3_TEST_REPORT.md](B3_TEST_REPORT.md)。
- B4 尚未开始。当前 ProposalBuildBinding 可以作为正式 ExecutionTask 的输入；完整持久化任务状态、Runtime 能力快照、逐操作范围与代次治理仍需实现。

## 4. 里程碑与建议排期

| 日期 | 阶段/批次 | 主要产出和完成条件 |
|---|---|---|
| 12-22 | 架构评审 | 本轮三份文件，明确四类能力、受限策略、版本与可信证据模型，待确认 |
| 12-23 至 12-24 | B0–B2 | Galaxy 基线、两 adapter、能力注册表、Restricted ACP 最小边界。宿主直接写入关闭、Worktree 绑定及隔离失败行为验证 |
| 12-25 至 12-28 | B3–B4 | 本地版本/审批/任务存储及执行前门禁。v1 修订到 v2 后只有批准的当前版本可以进入受控执行 |
| 12-29 至 01-02 | B5–B6 | 宿主操作治理、事件与实际文件观察。初始两种 Runtime 最小任务的验证准备就绪 |
| 01-03 至 01-05 | B7 · P0 主闭环 | 最小 PlanReview 改造，真实 Native + OpenCode ACP 任务执行及用户可见结果 |
| 01-06 至 01-09 | P1 最小差异化 | 复用现有交接与 history，结构化 handoff、项目记忆、恢复，按任务类型补 Preview |
| 01-10 至 01-12 | 验收、演示与缓冲 | Dashboard 完整用户旅程、回归、文档与第三方许可声明，如需打包，单独测试安装能力 |

进度紧张时压缩 P1 额外预览与外部历史导入等内容，保留完整的意图确认、版本审批、真实执行与可见变化闭环以及最低限度的上下文交接。P2 延后。任何未实现/未测试能力在演示和报告中如实说明。

## 5. P0 验收矩阵

### 5.1 业务与权限

| 编号 | 场景 | 可检查结果 |
|---|---|---|
| P0-1 | 原版主应用 | 可在 macOS 启动，文件树、文件读写、编辑、Terminal 与 Git 基本流程可用 |
| P0-2 | 用户复杂 Dashboard 请求 | Native 分析并保存完整 IntentProposal v1，展示目标、改动、风险和预览，尚未获准时无项目实施写入（在受控规划范围内） |
| P0-3 | 用户纠正理解 | v2 包含全新完整方案及误解说明，v1 内容及批准历史可读取 |
| P0-4 | 试图启动旧版/未批版/错 hash | Main 拒绝，实际受控项目文件内容和授权记录符合预期 |
| P0-5 | 用户批准 v2 | Task 与 proposalId/version/hash/ApprovalRecord/Runtime/Workspace 一致，批准后才允许执行 |
| P0-6 | 受控内外路径和高风险操作 | 合规 Edit 成功，不允许的请求被拒绝或等待单次批准，拒绝后独立检查文件内容 |
| P0-7 | Restricted ACP | direct write 声明关闭且实际请求拒绝，Bridge 白名单及辖区验证通过，Worktree 独立、无自动 Local 回退 |
| P0-8 | 两种真实 Runtime | 在隔离项目完成真实 Native 与 OpenCode 任务，明确显示各自能力及局限。真实外部模型行为记录实测 |
| P0-9 | 实际变化与偏离 | 活动、自身执行、工作区实际变化三类证据可区分，越界宿主操作前限制，发现其他变化后报告/暂停后续动作 |
| P0-10 | 取消、修订、重启 | 无效代次不得开启新受控操作，不自动续跑被拒方案。外部终止未知时保留 Interrupted 状态和工作区 |

所有“已拒绝不改文件”断言限定到具体受控路径和独立测试项目，外部自主操作必须以实际观测说明，不由一次权限请求推断全链路安全。

### 5.2 技术验证证据

每次测试记录版本、Runtime 版本、profile/能力快照、workspace 基准、输入、预期、实际结果和文件变化/退出码。可从 ExecutionTask 跳转到相关事件与证据。通过的定向代码测试、模拟 Agent 测试、真实 Runtime 测试是不同粒度证据。

现有第一轮测试 [audit/README.md](audit/README.md) 提供源码探针与 GUI 验证基础。后续以真正业务入口覆盖旧版本、hash、操作权限、物理路径、桥接、外部事件及失败恢复等测试。

## 6. P1 和演示范围

最小完整演示继续沿用 PROJECT_BRIEF 第 10 节的 Dashboard 情景：

1. 用户描述目标、Agent 理解、生成 v1，用户纠正后生成 v2。
2. 方案获得批准，实际运行、重要文件变动及执行结果可见。
3. 在另一 Runtime 继续剩余任务，保持正确项目与已审阅内容，明确其新能力范围。旧会话授权不随交接继承。
4. 通过真实项目上下文、已批准方案、文件证据与待办完成下一步，展示持久化任务和必要的项目记忆。
5. 关闭重启后查看历史与恢复状态，确认已知结果及待验证事项。

P1 参考 Cross-Agent Memory 的知识生命周期，以及 TaskHandoff 的最小可移植记录。Adaptive Preview 先使用现有 PlanReview 和文件 Diff，再根据任务类型逐步引入 Overture 的图结构与差异逻辑。chat-across 和 Swain 的外部日志/历史能力在主流程确有需求时接入。详见 [COMPONENT_AUDIT.md](COMPONENT_AUDIT.md)。

P2 包括 ETA、高级记忆去重和冲突识别、跨 Runtime 分析与额外可观测服务。截止日前优先保证用户目标确认到实际修改的完整、可复现闭环。

## 7. 开发纪律

- 属性及数据契约以当前正式架构、代码实际控制流和验证结果为准。
- 小模块独立验证和更新文档，保持原有 IDE 与 Agent 能力可运行。
- 预设范围的限制首先落实到主进程，再由现有 UI 展示。
- 留存上游 LICENSE、NOTICE、SDK 单独许可信息及来源，新增依赖固定版本。
- Git 历史与源码分支安排见技术决策记录。未经用户批准不进行 GitHub 推送或正式发布。
- 阶段结束汇报已修改文件、测试通过项与待验证限制。

原 B3 阶段到此结束。当前实施路线以本文顶部 Python P0–P5 为准。
