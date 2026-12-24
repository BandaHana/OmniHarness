# OmniHarness 正式架构设计

### B7.1 产品价值扩展（计划，尚未实施）

沿用 Electron Main 与 Renderer 的现有 IPC 边界。方案预览从同一冻结 ProposalVersion 正文投影到既有 SidePanel/Markdown，不另设审批存储。用户确认修订后，现有 Main 版本事务保留历史内容，新版本独立批准。涉及外部预览产物时单独评审版本和内容绑定与安全渲染。

项目记忆由 TS Main 以稳定 projectId 持有，在 userData 内复用原子文件持久化。Native 更新经过源和修订校验及用户确认。Restricted ACP 只读消费宿主为已授权连接选择的同项目上下文投影，没有额外文件读服务或写入工具。审计记录实际附送的条目版本与成功/失败边界，既有全局文件不自动变成项目事实。

Scope Deviation 走现有任务工作区核对入口。Main 读取 task 绑定的已批准 ProposalVersion，并将其中的明确预计范围与该任务可核验的 WorkspaceChangeEvent 和宿主观察比较。历史、当前或缺失证据分别表达。此只读派生不会改变审批、任务或宿主操作许可。

三项设计的模型、验收及已知限制见 [B7.1 产品价值修订](reports/integration/B7_1_PRODUCT_VALUE_REVISION.md)。B7 继续采用 TS Main 权威；本节不替换历史设计或已经验收的行为。


### B4/B5 执行监控集成

Electron Main 持久化审批绑定、任务、运行能力快照引用与三类执行事件。Preload 提供类型化查询与取消。Renderer 将共享 DTO 转为界面 ViewModel，按请求序列隔离任务切换、翻页、取消和数据源重置。缺失或失败的 IPC 显示连接错误。开发构建须显式配置并选择 Fixtures。

Changes 使用任务 ID 让 Main 验证持久化的工作区路径与目录身份。Git Diff 比较任务记录的基准提交，展示该工作区的已跟踪文件变更。文件导航同样由 Main 核验任务工作区。检查点观测与 Agent 自述独立显示。此路径复用 Galaxy 的 Git Diff 与文件编辑器，执行授权仍由现有宿主门禁负责。


**版本 v2.0（Python Core Foundation）**

日期 2026-12-23 | 目标 macOS 本地桌面应用 | 课程交付截止 2027-01-12

OmniHarness 是基于 Galaxy Code 的 AI Coding Workspace，以 Understand → Align → Execute → Verify → Remember 为统一协作流程。

当前产品方向已确认。保留 Galaxy Code 的 Electron、React、TypeScript 和现有 IDE。首发 Galaxy Native 与 OpenCode ACP，允许 Restricted Runtime，按实际能力明确宿主控制、外部运行时控制和观察范围。采用工作区隔离、工具能力限制及执行追踪，本地单机存储。

正式架构已确认，B0/B1/B2 已验收，B3 已实现方案版本与审批启动门禁。原 Galaxy Code 基线为提交 `47344ad9096980f50543dabc753f827c2ba9a0d3`，独立本地开发历史保留其 ancestry。以下初始设计和原版“现状”作为历史审查依据；实际 B2/B3 行为以实施说明为准。

### Python Core Foundation（P0）实施更新

根据新确认的课程与产品技术方向，OmniHarness 独立开发的领域业务将逐步迁移到 Python 3.10+。Electron Main 持有独立 Python 子进程，通过私有 stdin/stdout 管道交换 JSON-RPC 2.0，stderr 仅承载诊断信息。现有 TypeScript Runtime、IDE、Git、Worktree、Host Permission Gate 和 B1–B3 数据保持其现阶段权威。

```mermaid
flowchart LR
  R[React Renderer] -->|Typed IPC| M[Electron Main]
  M --> H[Existing host tools and Runtime engines]
  M --> B[B1–B3 TypeScript domain services]
  M --> C[SidecarLifecycle / JsonRpcClient]
  C <-->|JSON-RPC 2.0 / stdio| P[Python CoreServer / Dispatcher]
  P -.-> F[Future Python domain and application services]
```

当前 Python 实际注册 `system.getInfo`、`system.ping`、`system.shutdown`。Main 在应用启动后创建子进程，先验证协议版本、Python 版本和支持方法，再允许健康调用。启动失败或子进程退出时，Main 标记失败、拒绝请求并清理连接，界面显示错误。正常退出等待实际子进程关闭，超时依次终止直接子进程。Renderer 只有 status/ping 的具体 IPC，无法调用任意 RPC 或控制 Python 子进程。

P0 没有新增授权接口和业务存储。原 B3 的方案审批继续完全由原 TypeScript 主进程校验；Python 不会被当作审批通过的证据。后续每个领域迁移完成后，Python 成为相应实体唯一权威，由 Main 在真实操作入口执行授权判断结果，Core 不可用时阻止这些迁移后的受保护入口。Python 与同 OS 用户的宿主进程共享系统权限，现阶段没有项目修改方法。

下文 B0–B3 的源码对应和既有设计保留为历史依据。其中原 B4/B5 的拟定实施路径改为新的 P1/P2/P3 渐进迁移路线，详见 [ROADMAP.md](ROADMAP.md)。本次 P0 实施细节见 [PYTHON_CORE_FOUNDATION.md](PYTHON_CORE_FOUNDATION.md)、[JSONRPC_PROTOCOL.md](JSONRPC_PROTOCOL.md)、[SIDECAR_LIFECYCLE.md](SIDECAR_LIFECYCLE.md)。

### B3 实施摘要

- Collaboration：IntentProposal 稳定集合、完整 ProposalVersion、固定 UTF-8 Markdown 摘要、父版本与审批历史。Plan/Build 继续使用现有 artifact 及页面；旧 plan.md 是可变草稿。
- Persistence：每聊天单个 JSON 聚合、逐聊天串行事务、历史哈希与结构校验、唯一临时文件加原子替换。独立持久化版本及批准，保存失败阻断。
- Execution Governance：批准绑定 proposalId/version/hash/approvalId、项目与 Runtime/workspace 策略。Main 在入队、runTurn 准备及实际引擎启动处复核批准，运行正文来自冻结快照。撤销中断活跃授权并拒绝后续 Native 工具调用，B2 ACP 边界继续生效。
- Existing IDE：复用 ReviewPlan/Build 组件展示当前和历史版本、完整正文、差异、审批及撤销；真实 Electron UI 与同数据重启验证通过。
- B3 采用聊天作为临时目标标识，Turn/UserItem 保存 ProposalBuildBinding。完整持久化 ExecutionTask、Runtime 能力快照绑定及逐操作范围继续由 B4/B5 实施。

详见 [PROPOSAL_VERSIONING_DESIGN.md](PROPOSAL_VERSIONING_DESIGN.md)、[APPROVAL_LIFECYCLE.md](APPROVAL_LIFECYCLE.md)、[PROPOSAL_STORAGE_SCHEMA.md](PROPOSAL_STORAGE_SCHEMA.md) 和 [B3_TEST_REPORT.md](B3_TEST_REPORT.md)。

### B2 实施摘要

- 能力记录新增 operationOrigin、executionOwner、enforcementAuthority 三个独立维度，保留 B1 分类与证据等级。实际配置记录 Restricted handler、Bridge 白名单、连接状态及已核验工作树。
- OpenCode 主进程强制独立 worktree、失败拒绝，不开放直接写入；只读 handler 检查活跃绑定、真实路径及对象身份。Windows 宿主读取禁用。
- Restricted Bridge 先仅开放 Ask/TodoWrite，文件、Shell、Browser、Computer、递归 Agent 等工具默认拒绝。后续完成具体宿主参数治理后再开放 Edit 等入口。
- OpenCode 每轮新连接且轮末撤销宿主调用资格。只提供明确单次 external permission 答复，宿主不证明外部执行合规。Ask/Plan/Multitask 采用 Native。
- B2 采用聊天 ID 作为临时任务标识，应用内独立 JSON 保存绑定。执行后的固定基准 Diff 仍是观测事实。
- 真实 OpenCode 自有工具、OS 沙箱、完全原子的目录遍历、正式 proposal/approval 绑定尚未完成验收。

详见 [RESTRICTED_ACP_IMPLEMENTATION.md](RESTRICTED_ACP_IMPLEMENTATION.md)、[ACP_PERMISSION_BOUNDARIES.md](ACP_PERMISSION_BOUNDARIES.md)、[WORKTREE_LIFECYCLE.md](WORKTREE_LIFECYCLE.md)、[B2_TEST_REPORT.md](B2_TEST_REPORT.md)。

依据文档已逐份核对。

- [PROJECT_BRIEF.md](PROJECT_BRIEF.md)（产品定位及需求）
- [ARCHITECTURE.md](ARCHITECTURE.md)、[COMPONENT_AUDIT.md](COMPONENT_AUDIT.md)、[INTEGRATION_PLAN.md](INTEGRATION_PLAN.md)、[TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)（第一轮审查和决策记录）
- [FILE_OPERATION_ARCHITECTURE.md](FILE_OPERATION_ARCHITECTURE.md)、[RUNTIME_PERMISSION_COMPARISON.md](RUNTIME_PERMISSION_COMPARISON.md)、[APPROVAL_FLOW_ANALYSIS.md](APPROVAL_FLOW_ANALYSIS.md)（静态源码分析）

## 1. Overall Architecture

### 1.1 六层结构

| 层 | 职责 | 继承 Galaxy Code | OmniHarness 新增或扩展 |
|---|---|---|---|
| Existing IDE Layer | 用户与 Agent 的交互入口 | 文件树、Monaco、Terminal、Git、Diff、Composer、PlanReview、ApprovalPrompt、Timeline、Zustand | 方案版本展示、能力说明、任务追踪、批准与偏离提示 |
| Runtime Adapter Layer | 启动、发送、取消、能力探测与会话接续 | ChatManager、Session、Turn、Native 引擎、ACP 引擎、RpcProcess、MCP Bridge | RuntimeAdapter、CapabilityRegistry、Restricted ACP 配置与受控工具入口 |
| Collaboration Layer | 理解需求、澄清、方案及修订，选择预览策略 | Plan/Ask、现有对话、artifact、TodoWrite | Intent Engine、ProposalManager、版本记录、用户修订、协作偏好、Adaptive Preview |
| Execution Governance Layer | 批准检查、任务、实际操作控制与证据 | gate、Session.requestApproval、runTool、文件快照、Git review | ApprovalRecord、ExecutionTask、ExecutionGovernance、EventCollector、WorkspaceChangeTracker |
| Context and Memory Layer | 项目知识、历史检索、任务交接及上下文组装 | ChatDoc、gatherContext、历史检索、handoffTranscript | 项目隔离的 ProjectMemory、证据和有效性、结构化 Handoff |
| Persistence Layer | 持久化、恢复与一致性 | Store、userData、JSON、writeJsonAtomic、checkpoint blobs | 权限和方案业务记录、任务事件、项目记忆与工作区登记 |

整体实现仍是一个 Electron 应用。Renderer 负责界面，Main 负责启动 Agent、管理可信业务状态和执行权限判断，Preload 通过类型化 IPC 提供接口。外部 OpenCode 是 ACP 子进程。统一事件由 Main 内部采集并复用现有 IPC 通知 UI。

### 1.2 模块依赖关系图（设计）

```mermaid
flowchart TD
  USER[User] --> IDE[Existing IDE Layer / Renderer]
  IDE --> IPC[Preload / Main IPC]
  subgraph MAIN[Electron Main]
    IPC --> CO[Collaboration Layer]
    IPC --> GO[Execution Governance Layer]
    CO --> PM[ProposalManager]
    CO --> CM[Context and Memory Layer]
    PM --> REP[Persistence Layer]
    GO --> PM
    GO --> CAP[CapabilityRegistry]
    GO --> WK[WorkspaceChangeTracker]
    GO --> RA[Runtime Adapter Layer]
    GO --> REP
    RA --> GC[Existing ChatManager / Session / Turn]
    GC --> NATIVE[runNative]
    GC --> ACP[runAcp]
    RA -->|受控操作检查| GO
    NATIVE --> TOOL[Existing runTool / gate]
    ACP --> BR[Restricted Galaxy MCP Bridge]
    BR --> TOOL
    TOOL -->|受控执行检查| GO
    TOOL --> FS[Existing filesystem / Shell / Git services]
    GC --> EV[EventCollector]
    TOOL --> EV
    WK --> EV
    EV --> REP
    CM --> REP
    CM --> GC
    EV --> IPC
  end
  ACP --> EXT[OpenCode external process]
  EXT --> BR
  EXT -->|自身工具与命令| OS[OS files and processes]
  FS --> OS
  OS -->|observed workspace changes| WK
  REP --> DATA[(Local JSON and files)]
```

图中箭头为运行调用与事件转发关系。为避免代码模块循环依赖，RuntimeAdapter 和 Tool Runner 仅接收 ExecutionGovernance 提供的检查回调及不可变 ExecutionContext 接口，不直接导入治理服务实现。Composition Root（现有 Main 初始化入口）装配这些对象。EventCollector 订阅既有事件及宿主执行回调，UI 继续使用现有 ChatEvent 作为聊天展示来源。

### 1.3 设计目录及现有源码对应关系

下列目录为拟议位置。实际实现时优先复用对应的已有文件，保持改动局部化。

| 模块 | 建议新增位置 | 现有 Galaxy 接入点（现状） |
|---|---|---|
| IPC 与界面 | `src/shared/omniharness.ts`、既有 shared/api、preload、renderer/store 与组件的最小扩展 | [main/index.ts](galaxy-code/src/main/index.ts#L66)、[main/ipc.ts](galaxy-code/src/main/ipc.ts#L503)、[preload/index.ts](galaxy-code/src/preload/index.ts#L161)、[shared/api.ts](galaxy-code/src/shared/api.ts) |
| Runtime adapter | `src/main/omniharness/runtime/` | [manager.ts runEngine](galaxy-code/src/main/agent/manager.ts#L566)、[native.ts runNative](galaxy-code/src/main/engines/native.ts#L345)、[acp.ts runAcp/connect](galaxy-code/src/main/engines/acp.ts#L298)、[shared/acp-registry.ts](galaxy-code/src/shared/acp-registry.ts) |
| 协作和版本 | `src/main/omniharness/collaboration/` | [prompt.ts planMode](galaxy-code/src/main/agent/prompt.ts#L248)、[PlanReview.tsx](galaxy-code/src/renderer/src/components/PlanReview.tsx)、[renderer/lib/plan.ts buildPlan](galaxy-code/src/renderer/src/lib/plan.ts#L14) |
| 权限与任务 | `src/main/omniharness/governance/` | [manager.ts send/runTurn/stop](galaxy-code/src/main/agent/manager.ts#L368)、[session.ts requestApproval](galaxy-code/src/main/agent/session.ts#L230)、[approval.ts gate](galaxy-code/src/main/agent/approval.ts#L181)、[tools/index.ts runTool](galaxy-code/src/main/tools/index.ts#L282) |
| 工作区与事件 | `src/main/omniharness/governance/` | [services/git.ts createWorktree](galaxy-code/src/main/services/git.ts#L148)、[checkpoints.ts snapshot/changedFiles](galaxy-code/src/main/services/checkpoints.ts#L39)、[review.ts readReview](galaxy-code/src/main/services/review.ts#L199)、[session.ts add/update/append](galaxy-code/src/main/agent/session.ts#L157) |
| 项目记忆与交接 | `src/main/omniharness/context/` | [memory.ts](galaxy-code/src/main/services/memory.ts)、[prompt.ts gatherContext](galaxy-code/src/main/agent/prompt.ts#L56)、[manager.ts switchHarness](galaxy-code/src/main/agent/manager.ts#L242)、[handoffTranscript](galaxy-code/src/main/agent/manager.ts#L856) |
| 本地业务持久化 | `src/main/omniharness/persistence/` | [store.ts](galaxy-code/src/main/store.ts)、[util.ts writeJsonAtomic](galaxy-code/src/main/util.ts#L12) |

不替换现有引擎和会话模型。ChatManager 仍然负责处理对话及引擎调用，ExecutionGovernance 负责决定哪一轮可以进入执行、使用哪个已批准版本及授权范围。ToolItem、FileDiff、ChatEvent 和 checkpoint 继续复用。新数据通过 ID 引用它们。

## 2. Runtime Capability Registry

### 2.1 为什么需要能力注册表

相同的 Runtime 名称可能因版本、配置、工作区或启用工具不同而产生不同效果。用户看到的能力应体现当前连接的实际控制范围。以 OpenCode 为例，一次编辑可能由其自己的进程进行，也可能通过 Galaxy MCP Edit 工具进行，两条路径的权限能力不同。

现状依据为 [shared/acp-registry.ts](galaxy-code/src/shared/acp-registry.ts) 的 AcpAgentSpec、[engines/acp.ts](galaxy-code/src/main/engines/acp.ts#L237) 的 Connection、connect()、acpLaunch()，以及 [runtime 静态比较](RUNTIME_PERMISSION_COMPARISON.md)。现有 Registry 负责找到和启动 Agent，新增 CapabilityRegistry 管理实际运行能力。

### 2.2 四种能力类别

| 类别 | 含义 | 示例 |
|---|---|---|
| Host-controlled | 宿主拥有实际入口，经过其策略检查才可执行，或由宿主直接记录执行结果 | 经过已核验授权检查的 Galaxy Edit |
| Runtime-controlled | 实际操作由外部 Runtime 或委托程序控制，宿主可能收到请求/报告 | OpenCode 自身文件工具和 shell |
| Restricted | 某条能力因宿主配置或明确的策略范围而受到限制 | 只允许工作树内的宿主 ACP 读接口、仅部分 Bridge 工具可用 |
| Unsupported | 该入口目前未实现、被关闭，或当前配置不提供此能力 | Restricted ACP 的直接写入服务、ACP terminal/* 宿主接口 |

分类作用于**具体操作路径**。Restricted 是受限提供的能力，其实际控制者仍应明确，可能是宿主也可能是运行时。Unsupported 表示该入口不可用，不能据此推断外部进程不具备同类独立操作能力。

另设运行配置 profile。`managed` 用于 Native 已治理的首发入口，`restricted` 用于 OpenCode ACP。profile 是实际运行策略，四类能力是各项操作的分类。

### 2.3 数据契约（设计）

RuntimeCapability 采用 TypeScript 可判别的数据对象。以下为概念接口，具体实现按 shared 类型的风格调整。

```ts
type CapabilityClass =
  | 'host-controlled'
  | 'runtime-controlled'
  | 'restricted'
  | 'unsupported'

type Verification =
  | 'source-reviewed'
  | 'fixture-tested'
  | 'live-tested'
  | 'unverified'

type CapabilityEvidence = {
  id: string
  type: 'source' | 'host-config' | 'protocol-report' | 'fixture-test' | 'live-test'
  reference: string
  observedAt: string
  scope: string
  outcome: 'verified' | 'failed' | 'unverified'
}

type CapabilityRoute = {
  route: string
  classification: CapabilityClass
  controller: 'host' | 'runtime' | 'none'
  availability: 'enabled' | 'disabled' | 'unknown'
  phase: 'analysis' | 'execution' | 'both'
  enforcement: 'pre-operation' | 'runtime-policy' | 'post-observation' | 'none'
  verification: Verification
  evidenceIds: string[]
  limitations: string[]
}

interface RuntimeCapability {
  runtimeId: string
  runtimeType: 'native' | 'acp'
  profile: 'managed' | 'restricted'
  capabilitySnapshotId: string
  policyVersion: string
  implementationVersion: string
  configurationFingerprint: string
  observedAt: string
  evidence: CapabilityEvidence[]
  fileReadCapability: CapabilityRoute[]
  fileWriteCapability: CapabilityRoute[]
  hostApprovalCapability: CapabilityRoute[]
  externalToolControl: CapabilityRoute[]
  eventReportingCapability: CapabilityRoute[]
  sessionResumeCapability: CapabilityRoute[]
  workspaceIsolationCapability: CapabilityRoute[]
}
```

runtimeId 是稳定的运行机制标识，初始为 `galaxy-native` 和 `opencode-acp`。模型配置与 Runtime 分离。一次实际连接另有 runtimeInstanceId（或现有 ACP connection/session 标识），一次实际执行具备 taskId/turnId。capabilitySnapshotId 固定当时能力配置和证据的版本，ExecutionTask 与批准记录保存该标识。

CapabilityRegistry 职责包括：

1. 将固定的宿主代码能力与有效配置组合为能力条目。读取 ACP 严格版本、有效进程参数、启用的工具、工作区设置和会话能力。
2. 接收 ACP initialize 的协议声明，并将其标记为 protocol-report。宣称的能力只有在宿主具备对应路径、已启用且证据满足验收门槛时才可显示为已验证。
3. 记录测试环境及结果。普通模型/ACP 模拟探针只能说明被测宿主路径，真实 Agent 执行才能验证真实 Runtime 行为。
4. 实际策略、实现版本、工作区绑定要求或验证结果变化时生成新快照。重复探测得到相同实质配置和能力不应仅因时间戳变化而重新要求用户批准。运行中影响授权范围的变化需要暂停后续受控操作并重新检查。
5. 向 UI 返回可读的能力摘要和限制。未知、未验证、已关闭是明确状态，用户不需要自行解释 ACP 的协议字段。

目前不存在以上对象，故此处为新增设计。

### 2.4 首发能力矩阵

下表区分**实际基线证据**和**目标受限策略**。目标列是设计，实施和相应用例通过后才能标记为生效。

| 能力 | Galaxy Native 当前证据 | OpenCode ACP 当前证据 | 首发目标 |
|---|---|---|---|
| 文件读取 | Host-controlled 路径存在，Read/Grep/Glob/List 有显式域外审批规则，但物理路径边界仍需验证 | 直接宿主 fs/read_text_file 路径存在且未调用 gate，外部自身读取行为未验证 | Native 按路径治理，ACP 宿主读取 Restricted，只限工作树及明示的读取范围，自有读为 Runtime-controlled |
| 文件写入 | 普通 Edit 由 Main 执行，模拟模型测试证明拒绝与允许路径的实际文件结果。其他工具和间接写入未全部验证 | 模拟 ACP 测试复现直接 fs 写入缺少 gate。真实 OpenCode 写入方式待验证 | Native 普通结构化写入 Host-controlled，ACP 的 Galaxy Edit 路径 Host-controlled（待验证），直接 ACP fs 写入 Unsupported，自有写为 Runtime-controlled |
| 宿主审批 | Session/gate 和 Tool Runner 的普通操作级流程经 fixture 测试 | 显式 permission 请求可由宿主答复，模拟测试已验证，宿主无法由答复确认对端最终遵守 | 统一任务授权及受控工具批准，外部 permission 属 Runtime-controlled 执行，宿主只确认自己的决定 |
| 外部工具控制 | Native 注册列表可控，外部 MCP 的副作用不由宿主逐项执行 | ACP Bridge 注册 ALL_TOOLS，外部 MCP 可能直接传给 Agent | Restricted 工具白名单，未知或未获准的外部接入关闭，外部 Agent 自身工具仍是 Runtime-controlled |
| 事件上报 | Session、ToolItem、ChatEvent 与实际工具测试通过 | 模拟 ACP 的 tool/plan/text 报告映射通过，真实 OpenCode 全流程上报待验证 | 宿主事件 Host-controlled，ACP 活动 Runtime-controlled，工作区观测 Restricted，覆盖范围需披露 |
| 会话恢复 | ChatDoc 保存 Native history，本轮真实重启继续未验证 | 真实 OpenCode 1.18.18 initialize 报告 loadSession，session/new 成功，session/load 实际继续未验证 | Native 通过现有历史组装恢复，ACP 提供经测可用的恢复能力，失败时使用已批准范围内的结构化交接 |
| 工作区隔离 | Session.cwd 已支持 worktree，Shell 启动无 OS 沙箱 | 子进程可获 cwd，未见宿主 OS 文件系统隔离机制 | Restricted worktree 独立工作目录，OS 级强制隔离目前 Unsupported |

首轮验证依据 [ARCHITECTURE.md 第 8 节](ARCHITECTURE.md#8-实际验证清单) 及 [audit/README.md](audit/README.md)。真实 OpenCode 已完成协议握手及新会话创建。真实模型执行、文件操作、取消、重连和权限配置是否按预期生效都尚未完成验收。

### 2.5 界面说明示例

对应实际生效能力，Runtime 选择器可显示以下摘要文案。

- Galaxy Native · 宿主工具受控（已验证的工具另列）。
- OpenCode ACP · Restricted（宿主直接写入关闭，Agent 自有操作由 OpenCode 控制，工作树监控用于发现实际变化）。

若能力证据不足，显示“待验证”。若某项不适用于当前模式，显示“已关闭”。执行前审批的保证只出现在被验证的具体宿主操作上。

## 3. Restricted ACP Architecture

**B2 状态（2026-12-23）。** 以下为原架构设计及其演进依据。生产代码已经落实 direct write 拒绝、独立只读服务、两项 Bridge 白名单、独立 worktree 与固定基准 Diff。真正文件工具的受控参数校验及方案任务授权属于 B4/B5，现阶段未开放 Galaxy Edit。读取使用实际描述符身份与目录链复核，复杂并发命名空间竞态仍需更强的 OS 原语。当前外部工具权限 unverified。

### 3.1 三条操作路径与控制范围

```mermaid
flowchart TD
  GO[ExecutionGovernance / Active task context] --> A[OpenCode ACP adapter]
  A --> X[External OpenCode process]
  X -->|Galaxy MCP| B[Restricted Bridge / allowlist]
  B --> H[runTool + governance check]
  H --> F[Host file operations in worktree]
  X -->|ACP fs/read_text_file| R[Host read boundary]
  X -->|ACP fs/write_text_file| D[Reject in Restricted profile]
  X -->|Own tools / processes| E[Runtime-controlled operations]
  X -->|session/request_permission| P[Host policy decision]
  P --> X
  X -->|session/update| AA[AgentActivity]
  F --> W[Independent Git worktree]
  E --> W
  E --> OUT[Other OS paths may be accessible]
  W --> O[WorkspaceChangeTracker]
  O --> WC[WorkspaceChangeEvent]
  H --> HE[HostExecutionEvent]
```

现状为 [acp.ts](galaxy-code/src/main/engines/acp.ts#L608) 的显式 permission、[fs/read_text_file / fs/write_text_file](galaxy-code/src/main/engines/acp.ts#L651) 的独立请求，[bridge.ts](galaxy-code/src/main/services/bridge.ts#L119) 的 Galaxy 工具执行与 [jsonrpc.ts](galaxy-code/src/main/engines/jsonrpc.ts#L41) 的直接 spawn。前期模拟 ACP 测试证实宿主写入缺少授权关联。

首发策略由以下小范围变更组成。

| 路径 | Restricted 设计 | 约束责任 |
|---|---|---|
| Galaxy MCP 工具 | 按当前 phase 注册明确工具列表，执行端再次验证 active task、phase 和参数，Bridge token 绑定当前上下文 | 宿主 |
| ACP direct read | 保留只读服务，限定真实路径在已登记工作树内，用户明确授权的附件通过独立的有限读取机制提供。检查空路径、范围、符号链接、大小和活跃会话 | 宿主 |
| ACP direct write | 默认关闭，initialize 宣告 writeTextFile:false。即使对端仍发送该请求，onRequest 也拒绝，记录拒绝、不写入 | 宿主 |
| ACP terminal/* | 保持客户端禁用 | 宿主 |
| 外部 Agent 自有工具 | 提供明确 Restricted 配置，不启用 Full access，尽可能要求外部权限请求，依据 scope 返回同意/拒绝。不对未收到的请求声称有审批能力 | 外部 Runtime 执行，宿主仅控制协议回答 |
| 用户配置的外部 MCP | 默认不从 mcpServerList 直接转发，未知能力的工具不在首发任务中启用 | 宿主配置，运行时自有插件仍需验证 |
| 连接中止 | 使授权及 Bridge token 立即失效，拒绝后续宿主请求，发送 cancel、必要时处置连接 | 宿主控制可访问的入口及进程，外部后代终止结果待验证 |

对于 direct read，该设计需实现独立的权限校验，现有 resolvePath 本身仅解析字符串。执行前采用 canonical/realpath 检查、拒绝无法解析的危险目标、限制目录与尺寸，同样在授权后、实际打开前重新检查。读取不允许以原系统范围作为默认许可。

### 3.2 关闭宿主直接写入的决定

建议首发始终关闭 Restricted ACP 的 fs/write_text_file。它与显式 permission 请求是当前两个没有授权凭据绑定的分支，关闭比给不明确的对端调用增加一套隐式授权更易验证。Galaxy MCP Edit 是统一宿主写入入口，可以沿用工具审批、补丁、FileDiff 和时间线。

| 选择 | 优点 | 代价 |
|---|---|---|
| 关闭 direct write，使用已治理的 Galaxy Edit | 控制点集中，能实际检查拒绝后不写盘，减少宿主暴露面 | 某些 ACP Agent 可能依赖文件协议，真实 OpenCode 兼容性需验证 |
| 将 direct write 改造为统一受控写入服务 | 能兼容更多 ACP 客户端接口 | 需要定义完整操作请求、路径、内容摘要、授权生命周期，并验证协议分支和所有状态 |
| 保持原实现 | 接入兼容性较高 | 已发现主进程权限缺口，与首发约束不兼容 |

首发采用第一种，第二种保留后续选择。关闭服务必须同时落实到能力宣告和请求处理，不能仅改 initialize 标志。验证需在真实 OpenCode 连接下确认其可使用 Galaxy MCP Edit 或自身工具完成受限任务。遇到不兼容时显示能力限制并优先提供 Native 执行选择，暂不自动恢复未受控的宿主写入。

### 3.3 工具与阶段限制

建议 P0 的 Native 规划 phase 只允许有可解释读取范围的 Read/Grep/Glob/List、Ask、TodoWrite 及当前聊天计划 artifact 的受限编辑。Lint、普通 Bash、任意文件写入、Memory 原始全局写入、Computer、任意外部 MCP 和可执行子 Agent 在规划 phase 排除。安全的辅助工具按验证结果增加。Preview 是方案记录的派生内容。

默认由 Galaxy Native 执行意图研究与修订，用户选择 OpenCode 作为实施 Runtime 不改变这一默认协作路径。OpenCode 的自身 Plan 行为尚未验证，在需要仅研究而未批准实施时，P0 不启动可自主写入的外部 Agent。用户仍可在批准后使用 OpenCode 真实执行，不将自主管理的模式当成宿主只读保证。

执行 phase 的 Native 和 Galaxy ACP Bridge 共用受控操作检查，P0 的 ACP Bridge 允许通过治理的 Read、Grep、Glob、List、Edit，以及必要的 Ask/TodoWrite/Present 等非执行性能力。对 Read/Grep/Glob/List 或 Present 的实际读取/打开位置同样做校验。Edit 的补丁可能涉及新增、改名、删除等，每个源和目标都进入范围检查。初期禁用 ACP Bridge Bash、Computer、Browser 控制、任意 MCP、递归子 Agent 等超出必要范围的功能。Native 的执行工具逐项通过相应受控测试后启用。其中 shell 的启动和命令文本可预审，其进程完整文件行为仍属于间接执行的限制。

ACP 原有 session/request_permission 分支依据对端的候选 option 和 action 判断。受限策略应检查有效 session/task/phase、严格匹配允许或拒绝选项，未知选项返回拒绝或 cancelled，禁止从普通聊天继承宽泛的 sessionAllow。在已知外部自主操作请求中明确告知用户由 Runtime 执行。对未知目标或高风险请求要求操作级审阅或拒绝。批准结果只证明宿主决定与协议回复，后续真实行为仍需观测。

实现位置是 [tools/index.ts toolsForMode/runTool](galaxy-code/src/main/tools/index.ts#L170)、[acp.ts ACP_TOOLS/connect/mcpServerList](galaxy-code/src/main/engines/acp.ts#L19)、[bridge.ts register/buildServer](galaxy-code/src/main/services/bridge.ts#L91)、[approval.ts gate](galaxy-code/src/main/agent/approval.ts#L181)。Restricted 采用新策略选择列表，正常受支持的原版业务能力继续由现有实现提供。

### 3.4 独立 Git Worktree

Worktree 可以理解为同一 Git 仓库的一份独立检出目录。Agent 在独立目录和分支中工作，用户原有工作目录不会因正常目标内编辑自动同步变化。Git 对象和部分仓库元数据仍共享，外部程序还可能访问操作系统允许的其他路径。

现状 [services/git.ts createWorktree()](galaxy-code/src/main/services/git.ts#L148) 基于 HEAD 创建 `galaxy/<slug>` 分支，放在 `~/.galaxy/worktrees/` 下。需要已有 Git 提交。[manager.ts prepareWorktree()](galaxy-code/src/main/agent/manager.ts#L541) 失败时当前会退回 local。Restricted 必须改为失败时停止准备，明确提示原因。

P0 工作区生命周期（设计，优先单一 Git 仓库。如果登记的项目路径是仓库内子目录，应保存其相对映射并验证实际工作根，避免扩大已批准范围）：

1. 批准前记录 Project.id、原始仓库 realpath、用于任务研究的基准 commit、是否存在未提交内容和授权目标范围。用户可以看到依据。
2. 批准后、执行前使用现有 createWorktree 对明确确认的基准创建分支与独立目录，以项目/任务稳定 ID 关联其登记记录。原实现以 HEAD 为起点，需确认 HEAD 与批准基准一致或为辅助函数传入确切 commit。用户工作区中未提交/未跟踪内容不会默认进入新 Worktree。若任务依赖这些修改，暂停并让用户确认纳入基准的方式。无 Git 或无提交时仍可使用 Native 适合的本地任务路径，Restricted ACP 不自动退回原目录。
3. 保存 WorkspaceBinding（workspaceId、projectId、taskId/goalId、root、repoRoot、branch、baseCommit、baseBranch、createdAt、baselineRef、状态），从 Session.cwd 确保 Agent、Bridge、文件树和快照都指向该绑定目录。限制同一工作树的活跃执行所有者，避免不同 Runtime 并发改同一任务文件。
4. ACP 子进程按受限配置在 Worktree cwd 启动。连接绑定工作区、profile、任务及授权代次，切换任务或策略时重新准备连接或验证，不得沿用旧请求。执行完成后解除授权，保留工作树及验证材料供用户审阅。
5. 合并、更新基准、删除工作树是独立动作。复用已有 Git review 和 mergeWorktree/updateWorktree 机制，但先确认目标分支、基准、冲突、用户确认的 diff 与当前结果。原 removeWorktree() 带 force、mergeWorktree() 可包含 commit/reset，不能把聊天删除、后台清理或普通完成直接当成删除/合并授权。
6. 交接时优先在同一 Worktree 继续，先结束前一运行授权、记录已观察状态并确认新 Runtime 的执行范围，再由下一 ExecutionTask 接管。需要独立新工作树时，明确迁移已验证的提交或补丁，避免丢失未提交工作。

依据 [git.ts create/removeWorktree](galaxy-code/src/main/services/git.ts#L148)、[mergeWorktree](galaxy-code/src/main/services/git.ts#L212)、[session.ts cwd](galaxy-code/src/main/agent/session.ts#L111) 及 [projectFiles.ts projectRoot](galaxy-code/src/main/services/projectFiles.ts#L8)。

### 3.5 文件变化追踪

拟新增 WorkspaceChangeTracker，以现有 Git review/checkpoints 作为基础。

| 时点 | 观测内容 |
|---|---|
| 执行前 | 固定 baseCommit、首次 manifest、Git 已跟踪和未跟踪文件的状态并记录覆盖范围 |
| 执行中 | 在 macOS 评估内置文件监听，将短时间重复通知合并，并以重新读取/比较结果确认变更。文件监听本身需验证 |
| 结构化宿主写入 | 记录实际目标、操作开始和结果，逐文件取得写入后可观察内容或差异，并与工具记录关联 |
| 轮末/停止/交接 | 对工作树进行补偿扫描，与起始基线和上一检查点比较。Git Diff 使用固定基准而非仅当前 HEAD，以保留提交后变化，未跟踪文件纳入状态检查 |
| 重要目录偏离 | 工作区内路径与批准范围比较，记录新增/修改/删除及覆盖不足。对异步观察到的重要偏离暂停后续受控操作，提示用户检查 |

现状 [checkpoints.ts](galaxy-code/src/main/services/checkpoints.ts#L39) 具有目录排除、5 MiB 单文件上限、40,000 文件上限、size/mtime 缓存、SHA-1 及前后 manifest。P0 可复用快照格式及 Git 差异计算，在审计关键文件补充独立内容校验并报告不可读、排除、超限和扫描中断。对需要验证的范围应明确哈希算法与覆盖，关键的方案内容使用独立 SHA-256（第 5 节）。

工作树变动仅说明被观察到的磁盘状态变化。没有明确的宿主操作关联时，来源标为 unknown，用户修改与 Agent 修改可能同时存在。瞬时创建后删除、监听丢失、忽略目录、仓库共享元数据、工作树外修改均可能超出监测范围。Git diff 不可阻止文件写入。

### 3.6 能降低的风险与剩余限制

| 措施 | 降低的风险 | 仍有的限制 |
|---|---|---|
| 关闭 ACP direct write | 减少宿主无 gate 写入的入口 | 外部 Agent 有独立的 OS 访问能力 |
| Bridge 白名单与实际参数校验 | 限制宿主工具的执行范围 | 外部进程、其插件和已启动命令的副作用未逐项控制 |
| 独立 Worktree | 隔离正常项目文件修改、便于审阅和恢复 | 共享 Git 元数据、绝对路径、系统文件访问仍受 OS 用户权限决定 |
| 减少继承的环境与配置工具 | 减少无关凭证和工具暴露 | 无法据此保证外部进程不能读取用户可访问的文件 |
| 实际工作区监测 | 发现可观测变更及重要范围偏离 | 可能发生未观测的变化，无法承诺事前阻断 |
| 失效 Bridge 授权并取消进程 | 停止新的受控操作，降低旧任务继续的风险 | 已执行操作及未确认停止的外部子进程可能继续产生效果 |

**Git Worktree 不是操作系统安全沙箱。** 需要限制整个外部进程的文件访问时，另行验证 macOS 上实际执行主体的 OS 级隔离能力。该能力尚未实现或验证，不是首发对外承诺。

## 4. Execution Governance

### 4.1 任务与授权的关联

ExecutionGovernance 是 OmniHarness 主进程的业务入口，负责解答用户批准了什么、程序现在在做什么以及产生了哪些有证据的变化。

| 需要回答的问题 | 权威记录（设计） |
|---|---|
| 当前任务对应哪个用户目标？ | ExecutionTask.goalId、projectId、chatId、sourceUserItemId，引用 IntentProposal.content 中保存的原始需求 |
| 使用哪个方案版本？ | proposalId、proposalVersion、contentHash |
| 用户批准什么？ | ApprovalRecord.approvalId、proposalRef、approvalScope、决定、时间、实际 Runtime 能力快照 |
| 当前哪一个 Runtime 执行？ | runtimeId、runtimeInstanceId、capabilitySnapshotId、当前 turnId，必要时原生 session ID |
| 实际发生什么文件变化？ | WorkspaceChangeEvent、宿主实际文件操作记录、baselineRef、最终 Git/文件快照 |
| 是否超出范围？ | 期望 Scope 与操作/观察事实比较，产生范围判断及 evidenceId，标明检测是在执行前还是执行后 |

现有 Chat 和 UserItem 仍为对话来源，ExecutionTask 只保存跨轮任务状态及引用。Chat.status 继续驱动 UI，不能作为任务授权或进程停止的唯一依据。

建议 ExecutionTask 包含：

- taskId、goalId、projectId、chatId、sourceUserItemId。
- proposalId、proposalVersion、contentHash、approvalRecordId。
- runtimeId、runtimeInstanceId（准备后绑定）、capabilitySnapshotId、workspaceBindingId。
- status、executionGeneration（授权代次）、startedAt、endedAt、activeTurnId。
- steps、event 比较/快照引用、modifiedFiles 摘要、testEvidence、errors、unresolvedIssues。
- scopeVersion（追加操作级批准的有效范围记录引用）以及 parentTaskId（交接时使用）。

这些字段均为新增业务模型，源数据来自现有 Chat/FileDiff/ToolItem 及新记录，不再建立第二套 Agent 对话与工具类型。

### 4.2 主流程（用户目标到执行与核验）

```mermaid
flowchart TD
  U[User goal] --> A[Native analysis / clarification]
  A --> P[Persist proposal version]
  P --> B{User accepts displayed version?}
  B -->|Correction| R[Explain misunderstanding / new full proposal]
  R --> P
  B -->|Explicit approval| AP[Save ApprovalRecord and task]
  AP --> C{Latest version / hash / scope / capability valid?}
  C -->|No| WAIT[Stop and request applicable review]
  C -->|Yes| W[Prepare bound worktree and baseline]
  W --> G[ExecutionGovernance grants active context]
  G --> RUN[Runtime adapter / existing agent loop]
  RUN --> O{Operation enters host control?}
  O -->|Yes| CHECK[Verify grant / phase / target / policy]
  CHECK -->|Allowed| EXEC[Host tool executes]
  CHECK -->|Review needed| REQUEST[Existing operation approval UI]
  REQUEST --> CHECK
  CHECK -->|Rejected| DENY[Reject and record]
  O -->|External autonomous| ACT[Runtime-controlled activity]
  EXEC --> EV[EventCollector]
  ACT --> EV
  RUN --> WS[Workspace observation]
  WS --> EV
  EV --> DEV{Important deviation observed?}
  DEV -->|Yes| PAUSE[Pause new controlled work / request stop and review]
  DEV -->|No| VERIFY[Verify actual files and test results]
  VERIFY --> MEM[Task record / evidence / project memory]
```

简单且明确的任务应保持 PROJECT_BRIEF 的低交互要求。一旦真实执行需要 ExecutionTask，仍保存一个最小 IntentProposal（目标、精确范围、预期结果），并以具备授权含义的用户请求生成版本绑定记录。该快捷路径仅适用于宿主可确定范围和风险、明确目标且用户已授权执行的简单动作，记录 approvalBasis=explicit-simple-request 和 sourceUserItemId，先向用户说明理解。Agent 的自动复杂度建议本身不构成批准。不确定范围、复杂修改、高风险动作或受限 Runtime 的额外限制仍走相应确认，已批准版本的检查始终有效。

规划/澄清运行具有独立 phase=analysis 和 goalId，可以使用现有聊天与事件生成提案，尚未获得批准时不会创建处于执行状态的 ExecutionTask。

### 4.3 Scope 与两层审批

ProposalScope 描述方案中的预期范围，ApprovalScope 是用户确认后冻结的实际授权范围，两者均采用相对于绑定工作区的路径结构。ApprovalScope 可在主进程明确限制 ProposalScope 内的操作，但不能在用户未确认的情况下扩张。建议包含以下字段。

- allowPaths（具体文件或确认的目录范围）、denyPaths（优先级更高的排除路径）。
- allowedOperations、预期结果、明确不改变的功能/文件，运行策略及测试范围。
- allowedRuntimeId/profile、capabilitySnapshotId、workspaceBindingId 或预批准的工作区策略及基准。工作区尚未创建时批准记录先保存预期 root 策略和 baseCommit，实际绑定形成后再校验并写入 task。
- 风险限制及操作级审批要求。

方案级批准绑定目标、范围、版本和运行能力。操作级批准处理具体的超范围但可以重新获准的动作，以及删除重要文件、危险命令、系统权限、合并发布等高风险行为。作用于不同确认层次，原版 ApprovalPrompt 继续承载单次操作交互。

ExecutionGovernance 的检查顺序（设计）：

1. 验证当前有效 phase、task/version/hash、批准记录、Runtime 能力快照、工作区和执行代次。
2. 从**实际工具参数**规范化目标路径、操作种类和命令信息，检查对应路径权限及当前能力白名单。未知目标无法作为确定的范围内文件编辑。
3. 按批准范围及风险判断。明确禁止的操作拒绝。允许单独确认的操作或高风险操作等待独立人工批准。如果拟议操作改变了原方案的功能、预期范围或用户审阅的重大风险，先生成新版本并取得新批准。一般范围内动作可复用 Galaxy gate 的 ask/auto 等策略。
4. 在等待审批后重新检查有效授权和操作参数，在受控写入或进程启动前重新检查关键路径状态。被拒绝的操作不进入具体 execute。多文件补丁需要先整体校验，避免 beforeApproval 对项目文件提前执行。允许写入的宿主计划 artifact 与项目任务写入使用独立范围。
5. 宿主实际执行时发出 HostExecutionEvent，操作完成后记录成功/错误或部分效果，结合 WorkspaceChangeEvent 判断可观测偏离。

对于 governed task，新的检查优先于原版 full、accept-edits、auto、sessionAllow 及 ToolDef 无 approval 的快捷分支。简单的预批准工作范围仍可免不必要的交互。但原来的字符串 sessionAllow 不是某个 proposalVersion 的授权凭证。首发仅在当前任务上下文复用明确批准的特定操作或有边界的范围，跨聊天/项目/Runtime 不自动继承授权。对明确拒绝的操作保留当前代次的拒绝记录，直到用户明确重新授权或提交修订范围。

现状接入点是 [gate](galaxy-code/src/main/agent/approval.ts#L181)、[runTool](galaxy-code/src/main/tools/index.ts#L282)、[Edit.beforeApproval](galaxy-code/src/main/tools/fs.ts#L355)、[applyEditPatch](galaxy-code/src/main/tools/patch.ts#L81)、[Session.resolveApproval](galaxy-code/src/main/agent/session.ts#L271)。新检查必须覆盖实际可写入口，包括 Delete、EditNotebook、保存 artifact、MCP、Shell 启动。首发对未验证的间接工具选择关闭或明确标为 Runtime-controlled，打开、展示、读取、文件恢复等入口按其实际操作来源分类。

### 4.4 执行前校验与状态管理

RuntimeAdapter 只接受 main 创建的 ExecutionContext。Context 含 taskId、proposalRef、approvalRecordId、runtimeId、workspaceBindingId、capabilitySnapshotId、executionGeneration、phase、signal 及必要的授权检查回调。Renderer 仅提交用户决定和版本标识，Main 从持久化来源读取已批准内容。

必须在所有能进入写入执行的正常入口联动校验，特别是：

- Build、普通执行消息，ChatManager.send() 入队与 runTurn() 真正启动。
- 后台 Event/resume、子 Agent 创建或下一轮、Runtime 切换后的继续。
- runTool、beforeApproval、具体文件写入、ACP 请求和 Bridge、运行态变化后的连接复用。
- 同步用户提交、修改或撤销方案后恢复等待的审批。

现状依据 [manager.ts send](galaxy-code/src/main/agent/manager.ts#L368)、[resume](galaxy-code/src/main/agent/manager.ts#L618)、[runTurn](galaxy-code/src/main/agent/manager.ts#L657)、[finally 调度队列](galaxy-code/src/main/agent/manager.ts#L766)、[team.ts](galaxy-code/src/main/agent/team.ts)。

任务状态建议：

```mermaid
stateDiagram-v2
  [*] --> Approved: User approves exact version
  Approved --> Preparing: start checks pass
  Approved --> Cancelled: revoke approval
  Preparing --> Running: workspace / capabilities ready
  Preparing --> Failed: preparation error
  Running --> Paused: operation approval or deviation
  Paused --> Running: checks pass with valid context
  Running --> Verifying: runtime reports end
  Verifying --> Completed: evidence / result review complete
  Verifying --> Failed: errors or required verification failed
  Running --> Failed: execution error
  Running --> Stopping: cancel or version superseded
  Paused --> Stopping: cancel or version superseded
  Preparing --> Stopping: cancel or version superseded
  Stopping --> Cancelled: controlled work stopped
  Stopping --> Interrupted: termination unconfirmed or crash
  Running --> Interrupted: crash
  Verifying --> Interrupted: crash
  Interrupted --> Preparing: explicit recovery with valid approval
  Completed --> [*]
  Failed --> [*]
  Cancelled --> [*]
```

ExecutionTask 只能在用户授权并持久化具体方案版本后由 Main 创建，初始状态为 Approved。尚未批准的需求和方案保留在 goalId 与 IntentProposal 的状态中。批准时原子创建任务，实际工作区准备成功后才发放 TaskAuthorization 和进入 Running。Completed 表示已整理所要求的实际验证结果。测试或验证不完整时记录 Failed/Paused/Interrupted 或有明确未验证事项的结果，不能由 Agent 的完成声明直接认定。

暂停/中止必须先在主进程使 authorization 失效，再通知运行时并清理可控进程和待审批回调。外部进程情况未确定时标为 Interrupted（终止未确认），禁止自动重新启动，保留工作区、显示待核实状态，即便 Chat 已变为 idle。重新继续前核验权限、实际文件、进程和基线，防止重复执行已发生的操作。

## 5. Proposal Versioning

**B3 实际约定。** 下方原架构仍是目标设计。B3 实现将 IntentProposal 集合与 ProposalVersion 分离，content 保存完整 Markdown，规范化仅 LF 换行，按 UTF-8 计算 SHA-256。ApprovalRecord 历史追加，状态由决定事件和当前版本推导。审批在 Main 启动前强制验证，且在排队和工作区准备之后再次验证。ProposalBuildBinding 作为后续 ExecutionTask 的最小接入接口，结构化 ProposalContent、能力快照、逐文件 scope 与持久化执行代次仍属于后续设计。

### 5.1 不可变版本模型

主方案包含稳定 proposalId 与一组按序保存的版本。同一个用户目标可产生 v1、v2、v3，修改正文、受影响范围、实际预期或用户已审阅的风险时创建完整新版本。旧内容与旧审批档案保留。

```ts
interface ProposalContent {
  schemaVersion: 1
  originalRequest: string
  interpretedGoal: string
  expectedOutcome: string
  functionalChanges: string[]
  technicalApproach: string
  implementationSteps: string[]
  affectedFiles: string[]
  risks: string[]
  assumptions: string[]
  uncertainties: string[]
  clarificationSummary?: string
  previousMisunderstanding?: string
  scope: ProposalScope
  previewRefs: Array<{ id: string; contentHash: string; type: string }>
}

interface IntentProposal {
  proposalId: string
  projectId: string
  chatId: string
  goalId: string
  sourceUserItemId: string
  version: number
  content: Readonly<ProposalContent>
  contentHash: string
  parentVersion: number | null
  createdAt: string
  status: 'draft' | 'awaiting-clarification' | 'awaiting-approval'
    | 'approved' | 'rejected' | 'superseded' | 'cancelled'
}
```

ProposalContent 保留通俗说明与可展开技术内容，CLI/ACP 自身 plan 事件仅作为生成素材，主进程保存的完整版本作为审批对象。版本记录的 content、contentHash、version、parentVersion、createdAt 与身份字段不可覆盖。status 是基于版本状态事件的当前投影，可以在审批、拒绝、替换时变化。保存状态历史而无需重写旧版本正文。

contentHash 由 Main 对确定的 canonical JSON（UTF-8、明确 schemaVersion、稳定的对象字段排序，保留正文等字符串的实际值）计算 SHA-256。包括完整方案、范围、风险、步骤及需要用户审阅的预览引用哈希。展示与运行使用同一来源，需要外部文件作为批准内容时保存审核时的内容/摘要或显式引用其 hash，不依赖将来变化的路径文本。使用稳定序列化函数和测试向量校验可复现性。 Repository 通过只读副本或深层不可变快照返回内容，避免调用方修改嵌套数组或 scope。

原版单一 plan.md 可继续作为生成或编辑草稿。确定版本时冻结 Main 读取的全部方案内容。PlanReview 展示冻结记录及指定版本，普通保存草稿和版本提交的逻辑明确。Build 由主进程取已批准记录的 content，不再次任意读取已变化的 plan.md。来源 [renderer/lib/plan.ts buildPlan](galaxy-code/src/renderer/src/lib/plan.ts#L14)、[tools/index.ts PLAN_FILE](galaxy-code/src/main/tools/index.ts#L139)、[Approval 流程分析](APPROVAL_FLOW_ANALYSIS.md)。

### 5.2 ApprovalRecord 与 ExecutionTask

```ts
interface ProposalRef {
  proposalId: string
  version: number
  contentHash: string
}

interface ApprovalRecord {
  approvalRecordId: string
  proposal: ProposalRef
  projectId: string
  chatId: string
  decision: 'approve' | 'reject' | 'revoke'
  approvalBasis: 'explicit-review' | 'explicit-simple-request'
  userDecisionAt: string
  sourceUserItemId?: string
  approvalScope: ApprovalScope
  runtimeId: string
  capabilitySnapshotId: string
  workspacePolicyRef: string
  supersedesApprovalId?: string
}

interface TaskAuthorization {
  taskId: string
  proposal: ProposalRef
  approvalRecordId: string
  runtimeId: string
  capabilitySnapshotId: string
  workspaceBindingId: string
  executionGeneration: number
}
```

ApprovalRecord 的 proposal 引用包含具体版本和内容哈希。ExecutionTask 必须保存该引用与 approvalRecordId，只有 decision=approve、当前有效且符合范围的记录可以建立 TaskAuthorization。拒绝、撤销及追加审批作为新决定记录保留，历史批准记录可用于追溯当时发生过的操作。

单次操作批准另形成与 taskId、proposalRef、执行代次、runtimeId、标准化操作及其具体参数/目标摘要关联的 OperationApprovalRecord，可以引用原 Session approvalId，记录是否批准和何时消费。对外部 permission 答复标明实际操作由 Runtime 控制。它与原聊天的 sessionAllow 语义分离，防止简单同类操作许可自动扩展最终授权。

### 5.3 版本修订和执行门禁

```mermaid
sequenceDiagram
  participant U as User
  participant UI as Existing PlanReview
  participant PM as ProposalManager
  participant REP as GovernanceRepository
  participant G as ExecutionGovernance
  participant R as RuntimeAdapter
  U->>UI: Review v1
  UI->>PM: Revise with correction and expected latest v1
  PM->>REP: Atomic append v2 / mark v1 superseded
  PM-->>UI: Display immutable v2 and hash
  U->>UI: Approve v2
  UI->>G: Approve proposalId, v2, contentHash
  G->>REP: Compare latest version and hash
  G->>REP: Atomically record approval and approved task
  G->>REP: Recheck at execution admission
  G->>R: Execute frozen v2 with active generation
  U->>UI: New correction v3
  UI->>PM: Request revision
  PM->>G: Invalidate v2 execution authorization
  G->>R: Request cancel / invalidate queued actions and bridge
  PM->>REP: Persist v3 / supersede v2
  Note over R: In-flight external effects remain subject to observation
  G-->>UI: Review v3 before any new execution
```

具体约束：

1. 同一方案并发修订或审批采用 expectedLatestVersion + hash 校验，并在项目串行的持久化更新中比较。过期 UI 请求被拒绝，当前版本重新展示。
2. Main 在创建获批 task 与开始运行的两处检查 proposal 最新版本、SHA-256、批准记录、项目、Runtime、能力快照和有效 scope。
3. 当前 v2 已批准后，修订生成 v3，v3 的默认状态为 awaiting-approval。旧批准记录用于历史追溯，不能授权 v3，也不能再次启动已替换的 v2。
4. 提交新版本之前使旧运行代次失效。与版本状态的关键变更在同一项目治理事务中持久化。若仍有旧运行请求，拒绝后续受控操作，清除相关排队/Event/回调并发出取消请求。
5. Agent 已开始执行的系统调用或外部命令无法由撤销记录自动撤回。保留操作结果与观测变化，停止未确认时不得自动切换、合并或重启。
6. Runtime 交接验证最新批准范围。原方案内容、目标和范围相同，可重新明确批准该版本适用于新的 Runtime/能力/工作区并建立新 ExecutionTask。内容有变化或需扩大批准的功能、路径，则生成并审批新版本。
7. Build 的旧入口 plan?:string 仅保留作为原版展示路径或迁移来源，在 governed task 中不能凭裸路径直接进入执行。

### 5.4 不可变的实际含义

应用通过唯一版本、规范化哈希、仓库接口限制和持久化一致性保护历史内容，阻止误覆盖、陈旧 UI 和正常接口中的未授权启动。用户本机同等 OS 权限的程序可能修改应用数据，因此内容哈希是完整性检查与内容关联依据。它无法单独证明记录未经同权限主体篡改。OS 级隔离及更强防篡改设计如有需要再独立研究。

## 6. Unified Event Model

### 6.1 复用现有事件

现状 [shared/types.ts 的 ChatEvent](galaxy-code/src/shared/types.ts#L769) 包含 chat、item、delta、items-reset 和 chat-removed。Session.add/update/append 更新 timeline，Main IPC 广播，Renderer 的 store.applyChatEvent 更新 UI。Native 与 ACP 都使用此模型，ACP 的 applyToolCall 把外部通知转为 ToolItem，并对 Bridge 显示重复项去重。依据 [session.ts:157](galaxy-code/src/main/agent/session.ts#L157)、[acp.ts:485](galaxy-code/src/main/engines/acp.ts#L485)、[renderer/store.ts:379](galaxy-code/src/renderer/src/store.ts#L379)。

EventCollector 作为现有事件的观察者，补充实际执行点和工作区观察点，生成治理事件。原 ChatEvent 服务用户对话，新增事件用于 task、批准及证据关联。两者使用同一现成 Item ID 或相关性 ID，不重复实现聊天流式传输。

### 6.2 三类事件的含义和证据

| 事件类别 | 谁提供数据 | 可证明的事情 | 不确定的事情 |
|---|---|---|---|
| AgentActivity | Native 模型意图或 ACP session/update、工具/计划报告 | 收到某条 Agent 活动、声称的操作与输出 | 实际本地执行、真正磁盘状态、声称完成的测试是否发生 |
| HostExecutionEvent | 主进程实际控制点、Gate 与工具/文件服务的执行回调 | 宿主收到请求、批准/拒绝、调用实际操作、观察到返回/退出结果 | 被启动的外部进程内部每一个操作及完整副作用 |
| WorkspaceChangeEvent | 宿主独立读取到的工作区状态、快照、Git、重新扫描 | 某相对路径在观察点之间发生的变化 | 未观测范围和瞬态变化、缺少直接证据时的实际操作者 |

来源可信度表示证据的来源和证明范围。它与结果的成功/失败不同。Agent 上报 diff 或测试通过保持 agent-report 来源。Host 工具执行成功及实际测试的退出码是 host-observed 事件。文件实际比较结果是 workspace-observed，只有直接验证证据才能将任务结果标记为 verified。不能笼统将三类数据视为同等可信的执行事实。

### 6.3 统一数据结构（设计）

```ts
type EventType = 'AgentActivity' | 'HostExecutionEvent' | 'WorkspaceChangeEvent'
type EventSource = 'agent-report' | 'host-observed' | 'workspace-observed'

interface ExecutionEvent {
  schemaVersion: 1
  eventId: string
  sequence: number
  eventType: EventType
  timestamp: string
  reportedAt?: string
  projectId: string
  goalId: string
  taskId: string | null
  runtimeId: string
  runtimeInstanceId?: string
  chatId: string
  turnId?: string
  itemId?: string
  proposalRef?: ProposalRef
  approvalRecordId?: string
  workspaceId?: string
  executionGeneration?: number
  operation: { kind: string; phase: string; description: string }
  filePath?: string
  status: 'requested' | 'awaiting-approval' | 'allowed' | 'denied'
    | 'started' | 'completed' | 'failed' | 'cancelled'
    | 'observed' | 'interrupted' | 'unknown'
  result?: {
    summary: string
    exitCode?: number
    errorCode?: string
    beforeHash?: string
    afterHash?: string
    changeKind?: 'created' | 'modified' | 'deleted' | 'renamed'
    evidenceRefs: string[]
  }
  source: EventSource
  attribution: 'host-operation' | 'user-operation' | 'agent-reported' | 'unknown'
  detectionStage?: 'pre-operation' | 'post-observation'
  relatedEventIds?: string[]
}
```

Main 生成 eventId、timestamp 和顺序号。sequence 在单个任务事件流内递增，规划事件在对应 goalId 流内递增，跨流用 eventId 与 relatedEventIds 关联。reportedAt 保留 Agent 自身的时间戳，不能用于覆盖 Main 时间。taskId 在真实执行事件中必填且来自上下文，规划和用户独立操作尚无执行任务，使用 null 并关联已存在的 goal/chat。workspace 观察 runtimeId 表示当时的任务 Runtime，若无执行上下文，则以保留标识 host 表示宿主观察，attribution=unknown，不将其误记为某 Agent 的文件操作。

operation 以工具种类和执行阶段表达实际语义，例如 edit、permission、command、scan、verify。filePath 适用时必填，以项目/工作区相对路径保存，不适用时省略。无法取得内容哈希或结果尚未产生时明确缺失或待验证，不生成虚假值。涉及多个文件时记录子事件，每个目标可独立关联操作。外部路径以明确分类和必要的脱敏表示记录。result 只保存核验需要的字段、摘要与引用，避免将所有长命令输出、完整日志或潜在密钥复制到事件文件。状态使用可比较的枚举，不能用 Agent 报告的 done 替代实际测试通过。

### 6.4 同一次 Edit 的事件序列示例

| sequence | eventType | operation / status | 含义 |
|---|---|---|---|
| 41 | AgentActivity | edit/requested | 预告工具对 Dashboard.tsx 的修改 |
| 42 | HostExecutionEvent | permission/awaiting-approval | 主进程实际等待操作级批准 |
| 43 | HostExecutionEvent | permission/allowed | 用户决定已被 Main 解析并用于具体请求 |
| 44 | HostExecutionEvent | edit/started | 受控工具开始操作 |
| 45 | HostExecutionEvent | edit/completed | 宿主实际函数的返回，附操作或文件结果 |
| 46 | WorkspaceChangeEvent | file/observed | 独立观察到 Dashboard.tsx 的内容变化 |
| 47 | HostExecutionEvent | verify/completed | 实际测试程序运行并返回退出码，证据另存 |

若使用 OpenCode 自有工具，41 可能收到外部活动，42/43 仅在其确实发出权限请求时出现，44/45 只有宿主执行时才生成对应文件操作事件。46 可记录在工作区检测到的变化，对于未知实际操作者不强行与 41 归因。若检测到范围外路径，事件记录 detectionStage=post-observation，宿主可以暂停后续受控操作并提出复审。

### 6.5 事件采集接入点

- AgentActivity 来自 Native stream/tool 意图和 ACP session/update，在映射时保留原始来源及关联。Session ChatEvent 可用于统一展示。
- HostExecutionEvent 在 governance/gate 的实际授权判断、runTool 执行边缘、文件操作的实际成功/失败、Shell 启停、宿主 ACP 文件端点读写/拒绝、Git 和用户手动受治理动作生成。
- WorkspaceChangeEvent 来自 WorkspaceChangeTracker 的实际变化确认，保留 baselineRef、扫描覆盖及观察批次。复用 [checkpoints.ts changedFiles](galaxy-code/src/main/services/checkpoints.ts#L70)、[review.ts](galaxy-code/src/main/services/review.ts) 与独立必要的内容读取。
- Bridge 去重保持现有 UI 体验，但不把外部报告转换成宿主事实。事件持久化使用独立 eventId/sequence。批量增量 UI 可以合并，持久化关键权限/执行/变化状态不因 items-reset、聊天回退、删除或重复上报而覆盖原记录。

目前实际测试仅证明原 Native/模拟 ACP 已具有共同时间线和真实文件快照能力。以上三类增强事件仍是待实施的设计。

## 7. Object-Oriented Design

### 7.1 核心类和接口

| 对象 | 类型及职责 | 复用理由 |
|---|---|---|
| RuntimeAdapter | TypeScript 接口。准备连接、执行已准许 Turn、取消、可选恢复、获取实测能力及事件关联 | 包装现有 runNative/runAcp 和 Session，不重写模型协议循环 |
| NativeRuntimeAdapter | Adapter 实现，连接现有 Native 工具系统及宿主权限检查回调 | runNative、ToolEnv、runTool |
| OpenCodeAcpAdapter | Adapter 实现，负责受限启动策略、连接和能力报告 | runAcp、RpcProcess、Bridge、ACP Registry |
| RuntimeCapability | readonly 数据契约，描述每项能力的来源、类别和验证状态 | 在 AcpAgentSpec/Connection 之上形成对用户可理解的能力快照 |
| CapabilityRegistry | 主进程类，注册两种 adapter 及其能力、计算有效配置、保存能力快照、判断功能可用性 | 原版 Registry 保留启动职责 |
| IntentProposal | 不可变领域数据对象（正文与版本），关联状态投影 | 引用原 UserItem / plan artifact，避免另建聊天对象 |
| ProposalManager | 创建初始方案、修订、查询版本、比较与状态转移，检查 expectedVersion，协同撤销旧运行 | 现有 Plan/Ask/Preview |
| ApprovalRecord | 不可变决定对象，绑定具体 proposalRef、scope、Runtime 与能力快照 | Session 批准等待用于交互，持久授权另行保存 |
| ExecutionTask | 有明确状态转移的任务实体，保存现有会话、方案、Runtime、工作区及证据引用 | Chat/Turn 继续负责对话实际运行 |
| ExecutionGovernance | 批准/启动/恢复/中止业务服务，发放并验证 ExecutionContext，协调受控操作和偏离处理 | 调用现有 ChatManager、gate、Session、Git/runtime adapter |
| EventCollector | 观察并规范化现有聊天事件、宿主执行和磁盘变化，持久化关键事实 | 现有事件驱动机制与 IPC 通知 |
| WorkspaceChangeTracker | 绑定 Worktree、采集基线和差异、监测覆盖/偏离 | checkpoints、Git review |
| ProjectMemory | 项目相关知识记录及证据来源、验证与有效性属性 | 现有 memory.ts 和 gatherContext，参考 Cross-Agent Memory |
| ContextService | 检索当前项目记录、组装上下文和交接摘要 | 现有 ChatDoc、handoffTranscript |
| GovernanceRepository / MemoryRepository | 负责本地治理记录和知识的读写与一致性（持久化接口可由一个文件实现支撑） | Store 和 writeJsonAtomic |

### 7.2 核心类关系图

```mermaid
classDiagram
  class RuntimeAdapter {
    <<interface>>
    +runtimeId
    +prepare(context)
    +getCapabilities()
    +runTurn(session, turn, context)
    +cancel(context)
    +resume(context)
  }
  class NativeRuntimeAdapter
  class OpenCodeAcpAdapter
  RuntimeAdapter <|.. NativeRuntimeAdapter
  RuntimeAdapter <|.. OpenCodeAcpAdapter
  class RuntimeCapability {
    +runtimeId
    +capabilitySnapshotId
    +profile
    +evidence
  }
  class CapabilityRegistry {
    +register(adapter)
    +snapshot(runtimeId)
    +checkCapability(context, operation)
  }
  CapabilityRegistry o-- RuntimeAdapter
  CapabilityRegistry --> RuntimeCapability
  class IntentProposal {
    +proposalId
    +version
    +contentHash
    +parentVersion
    +status
  }
  class ProposalManager {
    +create()
    +revise(expectedVersion)
    +getVersion()
    +getLatest()
  }
  ProposalManager --> IntentProposal
  class ApprovalRecord {
    +approvalRecordId
    +proposalRef
    +scope
    +runtimeId
    +capabilitySnapshotId
    +decision
  }
  ApprovalRecord --> IntentProposal : version / hash
  ApprovalRecord --> RuntimeCapability : snapshot
  class ExecutionTask {
    +taskId
    +proposalRef
    +approvalRecordId
    +status
    +executionGeneration
  }
  ExecutionTask --> ApprovalRecord
  ExecutionTask --> IntentProposal
  class ExecutionGovernance {
    +approve()
    +start()
    +authorizeOperation()
    +pause()
    +cancel()
    +recover()
  }
  ExecutionGovernance --> ProposalManager
  ExecutionGovernance --> ExecutionTask
  ExecutionGovernance --> CapabilityRegistry
  ExecutionGovernance --> RuntimeAdapter
  class EventCollector {
    +observeAgentActivity()
    +recordHostExecution()
    +observeWorkspaceChange()
  }
  EventCollector --> ExecutionTask : correlation
  RuntimeAdapter ..> EventCollector : activity callback
  class WorkspaceChangeTracker
  WorkspaceChangeTracker ..> EventCollector : observations
  ExecutionGovernance --> WorkspaceChangeTracker
  class ProjectMemory {
    +id
    +projectId
    +content
    +source
    +verificationStatus
    +validityStatus
  }
  class ContextService
  ContextService --> ProjectMemory
  ContextService --> ExecutionTask
  class GovernanceRepository {
    <<interface>>
  }
  ProposalManager --> GovernanceRepository
  ExecutionGovernance --> GovernanceRepository
  EventCollector --> GovernanceRepository
  class MemoryRepository {
    <<interface>>
  }
  ContextService --> MemoryRepository
  MemoryRepository --> ProjectMemory
```

图中 IntentProposal、ApprovalRecord、RuntimeCapability 和 ProjectMemory 可直接使用 TypeScript readonly interface 配合 Zod 校验。存在实际生命周期或状态行为的 Manager/Governance/Task 才使用类封装。RuntimeAdapter.resume 应由能力表决定是否可用，未支持时返回明确结果，不能悄悄建立新的执行。

### 7.3 模式应用与实现边界

- Adapter 用于统一现有两个 Runtime 的接口，底层共享 Session/Turn。
- Strategy 用于不同任务的预览选择，P0 Markdown/任务清单/文件范围策略即可，P1 扩展视觉、数据流和 schema 预览。
- Repository 用于隐藏本地 JSON 存储路径和原子更新过程，保障领域对象与持久化的边界，不需要多个独立数据库。
- Observer 用于 EventCollector 订阅 Session 与工作区检查结果，使用已有事件通知。
- 状态机用显式 TypeScript 枚举和有校验的转移函数维护 proposal/task，初期无需为每个状态构造子类。

课程设计以可运行的协作流程、功能边界与测试作为 OOP 例证。前述对象可以逐步实现，依赖图不要求新增一层通用框架。

## 8. Data Persistence

**B3 实际存储。** 在现有 userData 中新增 `omniharness/proposals/<sha256(chatId)>.json` 聚合，保存版本和决定历史。每聊天单实例串行事务进行全量验证及原子 JSON 替换；Chat.proposalId 是缺失检测指针，聊天异步 flush 不承担方案批准的权威状态。详细 schema 与耐久限制见 [PROPOSAL_STORAGE_SCHEMA.md](PROPOSAL_STORAGE_SCHEMA.md)。

### 8.1 Galaxy 现有机制（现状）

| 数据 | 实际存储 |
|---|---|
| 设置 | `app.getPath('userData')/settings.json` |
| 项目列表 | `projects.json` |
| 会话索引 | `chats.json`，包含 Chat |
| 每个会话 | `chats/<chatId>.json`，ChatDoc.items 和 EngineState |
| 快照 | `checkpoints/<chatId>/snapshots/*.json` 与 blobs 内容 |
| 计划等 artifact | `~/.galaxy/<chatId>/artifacts/` |
| 全局记忆 | `~/.galaxy/MEMORY.md` |
| API 凭证 | Store 的 secrets.bin，通过 safeStorage（不可用时源码有明文回退，正式分发须核验） |

依据 [store.ts](galaxy-code/src/main/store.ts#L121)、[EngineState](galaxy-code/src/main/store.ts#L10)、[store.doc()/flushDocs](galaxy-code/src/main/store.ts#L262)、[checkpoints.ts](galaxy-code/src/main/services/checkpoints.ts#L27)、[memory.ts](galaxy-code/src/main/services/memory.ts#L6)。

原版 writeJsonAtomic() 通过临时文件加 rename 写入，聊天索引和聊天文档采用不同的延迟 flush，且启动时会清除未完成状态及队列。该机制适合现有聊天存储，方案授权、任务状态与批准决定之间需要更严格的一致性及错误处理。

### 8.2 业务数据存储规划（设计）

P0 在应用实际 userData 下增加 OmniHarness 子目录，按项目 id 保存结构化 JSON。位置如下。

```text
userData/
  settings.json                         existing
  projects.json                         existing
  chats.json                            existing
  chats/<chatId>.json                   existing
  checkpoints/<chatId>/...              existing
  omniharness/
    settings.json                       collaboration profile / policy settings
    projects/<projectId>/
      governance.json                   proposals, decisions, tasks, workspace bindings
      events/<taskId>.jsonl             ordered execution evidence
      events/planning/<goalId>.jsonl    relevant analysis / approval context
      evidence/<evidenceId>.json        structured verification metadata where needed
      memory/
        index.json                      project-scoped topics / validity
        topics/<memoryId>.md            verified knowledge content
```

这是拟议结构，目录名及格式细节可以由具体 Repository 实现小范围调整。计划预览和原有文件 artifact 保持其现有用途，冻结 ProposalContent 在治理记录中持久化。期望引用的预览内容以摘要或明确保存版本关联即可。

| 数据 | 持久化策略 |
|---|---|
| IntentProposal 完整版本及状态历史 | 必须保存，保证修订可回看、审批可复验 |
| ApprovalRecord、OperationApprovalRecord、撤销、授权代次 | 必须保存，用于审阅和恢复 |
| ExecutionTask、WorktreeBinding、已知状态与关联 ID | 必须保存，工作区和任务恢复依据 |
| RuntimeCapability 绑定的快照及证据 | 必须保存，说明批准时实际能力与限制。实时探测、活跃实例状态可重新获取 |
| HostExecutionEvent、WorkspaceChangeEvent、必要 AgentActivity | 关键事项持久化，按事件 ID/序号关联。展示用增量按原 ChatEvent/ChatDoc 保存 |
| 流式 UI、等待 Promise、当前连接、文件监听通知缓存 | 内存或实时生成，重启重新建立 |
| ProjectMemory 与 Handoff 摘要 | 按项目保存，依据确认和验证选择内容、保留有效性与来源 |
| 方案可视化、统计、当前权限摘要、FileDiff 展示 | 可从原始记录和实际状态派生，必要的审核图内容保留引用与摘要 |

### 8.3 一致性与恢复

P0 治理记录由唯一 Main Repository 写入，按 projectId 串行化更新。一个治理 aggregate 包含版本内容、当前版本指针、审批记录、撤销状态、任务与工作区登记。事务函数读取并校验预期版本、生成下一完整状态，然后等待原子写入完成才返回或发放 TaskAuthorization。使用现有 util.writeJsonAtomic 的理念，必要时扩展为可等待、处理错误和针对关键记录的持久刷新。普通聊天的延迟写盘不参与业务授权判定。

关键状态变更（新版本+旧版本撤销，批准+任务建立，任务停止+授权代次失效）通过一次治理记录更新完成。文件、Git 和外部进程属于独立的外部副作用，无法与 JSON 实现真正的跨资源事务。先保存准备/操作记录，再执行外部动作，随后保存结果和证据。若启动/执行中途出错，记录失败或待核实状态，保护已有证据。重复提交使用唯一请求 ID 或幂等校验，不重复启动实际副作用。

事件日志按 taskId 追加并保持顺序，日志与治理 aggregate 是两个数据文件。使用 evidenceId/eventId 关联，启动时检查损坏尾部、孤立事件、未完成操作和实际工作区。关键执行起始/授权事件落盘失败时暂不进行相关新宿主操作。已进行但结果未写入的外部副作用标为未知，重新扫描并让用户决定恢复路径，避免重新执行同一不确定操作。

Git Worktree 内容保留在实际工作树目录，不因为聊天删除直接删除任务证据或未合并文件。强制恢复、清理或合并前重新核验工作区。文件数据使用当前 OS 用户存储范围和适当私有权限，版本 hash、原子更新和校验保护普通业务一致性，具体系统隔离限制见第 9 节。

### 8.4 项目记忆与交接

现状 memoryPath() 忽略 projectPath，gatherContext 会读取全局 Markdown。P1 采用项目 ID 隔离的本地索引与主题文件。ProjectMemory 建议字段包括 id、projectId、type、content、sourceRef、verificationStatus、validityStatus、verifiedAt、verifiedAgainst、createdAt、updatedAt、supersededBy（适用时）。

ContextService 只组装与当前目标相关的已授权项目记录，并关联 workspace/base commit 或测试事实。有冲突时当前源代码、实际工作区状态和已验证测试优先，过时知识标记 historical/superseded。用户协作偏好单独保存在设置里，每条普通对话不需要变为永久知识。外部 Runtime 需获知相关目标、批准方案、证据和待办，交接生成结构化摘要，原 manager.handoffTranscript() 仍是历史上下文辅助。

参考 [Cross-Agent Memory 与 TaskHandoff 的源码审查](COMPONENT_AUDIT.md)，保留其知识生命周期和交接结构渐进适配。P0 做最低限度的任务交接与工作区引用。P1 补充资料索引、项目记忆查询、可选文件格式导出及恢复。数据库选型仍以现有本地 JSON 为主，若后期实际遇到无法通过局部改善解决的复杂查询或事务需求，再独立评估。

## 9. Security and Trust Boundaries

### 9.1 可信边界图

```mermaid
flowchart LR
  subgraph UI[Renderer - Review and display]
    U[User decision]
    V[Plan / timeline]
  end
  U --> IPC[Typed IPC + source validation]
  subgraph HOST[Electron Main - Host policy boundary]
    IPC --> GOV[ExecutionGovernance]
    GOV --> STORE[Proposal and approval records]
    GOV --> H[Host tool / canonical path check]
    H --> HG[Host execution]
    EV[EventCollector]
    HG --> EV
  end
  subgraph RUNTIME[External Runtime process]
    X[OpenCode ACP]
    XT[Own tools / plugins / shell]
    X --> XT
  end
  X -->|Bound RPC or restricted MCP| GOV
  X -->|Reported activity| EV
  HG --> W[Worktree filesystem]
  XT --> W
  XT --> SYS[Other OS paths / process effects]
  W --> OBS[Independent workspace scan]
  OBS --> EV
  EV --> V
```

Renderer 的点击与显示状态由 Main 解释和校验，现状窗口启用 contextIsolation、关闭 nodeIntegration，但 Electron sandbox 设置为 false，[ipcMain.handle](galaxy-code/src/main/ipc.ts#L503) 验证请求窗口并分派。设计中需在治理 IPC handler 额外验证输入 schema、项目和记录对应关系、目标 Runtime/版本/权限。禁止把 Renderer 或 Agent 提供的 approved 标志直接作为可执行授权。

Bridge 的本地 token 及 RPC 连接标识用于识别、绑定请求来源。用户批准动作只由现有可信 UI/IPC 入口提交，外部工具和普通聊天消息不能修改 ApprovalRecord。宿主内部工具调用前检查真实 ExecutionContext、并在失效后拒绝。方案和任务状态由 Main 保存，UI 提示重视实际限制。

编辑器、文件树、手动 Terminal 与 Git 服务仍可由用户通过原版界面主动操作，其 IPC 路由与 Agent ToolRunner 独立。对活跃任务工作树的手动编辑或 Git 操作需要保留用户操作来源并触发工作区状态复查。合并、更新、清理涉及正在执行的工作区时，先检查任务是否已经停下及对应的明确用户决定。外部 Agent 的工具请求不能借用户手动操作入口取得新的任务授权。

### 9.2 四种权限与检测边界

| 类别 | 首发设计能力 | 证据/限制 |
|---|---|---|
| 宿主可强制 | 拒绝未批准版本启动，拒绝过期授权，校验受控写入范围，禁用直接 ACP 写接口、控制 Bridge 工具白名单，允许/拒绝由 Main 发出的明确请求 | 需要在主进程全部受治理正常入口完成实际测试，目标为宿主路径 |
| 外部 Runtime 管理 | OpenCode 自身读写/命令/插件、外部配置与取用的权限策略 | 宿主可配置和回应 permission，但真实遵守情况、完整操作覆盖依赖 Runtime 和 OS 约束，尚待验证 |
| 事后检测 | Worktree 文件扫描、Git Diff、快照和报告关联、偏离提示及受控后续暂停 | 说明观察到的事实、观察时点和归因可信度。不可将文件结果等同预审批 |
| 目前无法验证或没有强制能力 | OpenCode 完整文件写入路径、全部后台进程终止、系统级文件访问隔离、覆盖所有瞬时/工作树外活动 | 启动前明确披露能力限制，不标成已验证。若用户对任务要求强制隔离，而选定 Runtime 不能提供，应停止该执行路径并提供适合的受控选择 |

### 9.3 受控路径检查与高风险操作

设计中只对明确可控的宿主路径作“执行前阻断”保证。普通编辑要规范化目标、源和目标路径（包括移动、删除及符号链接），以登记的实际工作目录为根，通过实际路径及父目录校验，在授权等待结束后、调用实际操作之前再确认。无法校验或发生变化则重新准备或拒绝。已有 [approval.ts workspaceEdit()/physicalPath()](galaxy-code/src/main/agent/approval.ts#L82)、[projectFiles.ts](galaxy-code/src/main/services/projectFiles.ts#L8) 可复用部分判断，但现有覆盖和处理方式仍需测试。高风险文件修改、系统权限、重要删除、Git 合并、对外动作要求明确操作授权。命令审批只能约束由宿主控制的命令入口与已知参数，已启动进程的完整行为需要外部隔离能力。

模型返回的内容、工具输出、外部 Agent 上报的 permission 提示和 repo 文件内的说明均作为输入信息处理。它们可用于分析但不能产生用户批准。Auto 判分可以辅助普通工具判断，永远先满足任务版本、当前权限与强制限制。项目记忆与从其他 Runtime 传入的上下文也不能继承授权。

### 9.4 本地信任假设

P0 为单机用户应用，Main 内部状态负责授权，对同一 OS 用户下任意外部程序没有已验证的强防篡改边界。Worktree 不限制绝对路径、共享 Git 数据或其他进程行为，私有 app userData 存储、最小环境与工具配置可减少暴露，但不是 OS sandbox。文件快照和事件只支持已观察的事实。

密钥与用户的私有会话不进入源代码仓库。能力快照只保存配置指纹和必要字段，不保存实际 API Key。事件记录脱敏且隔离，项目上下文只注入需要的事实。发布前核对 Galaxy 及采用代码的许可证，包括已审查的 Claude SDK 独立许可条件。

### 9.5 首发验收和后续验证

- Native 确认拒绝受控 Edit 后目标字节未变，批准后才产生预期变化。普通/特殊文件路径、符号链接、临时项目、跨版本、并发批准与取消纳入测试。
- Restricted ACP 宿主 direct write 关闭后，声明和 handler 均验证。Bridge 白名单、read 校验、ACL 逻辑及无效连接/代次拒绝需测试。真实 OpenCode 的现行配置、工具请求、会话、执行和终止效果需在隔离测试项目以真实模型完成。
- 验证 worktree 创建失败不回退，已发生真实变化与 Agent 报告分别存在，重要偏离正确标明是事后检测。
- 验证 v1 修订为 v2 后旧审批不可执行，内容 hash 不匹配阻断，旧队列/回调/桥接请求不再获准，未确认已停止的外部任务不会自动续跑。
- 测试重启与交接时保留上下文和真正验证结果，避免复用旧任务授权。运行、取消、恢复能力按实际结果更新 CapabilityRegistry。

本阶段只有架构设计、来源核对和文档一致性检查。上述能力的生产实现与验收安排见 [ROADMAP.md](ROADMAP.md)。
