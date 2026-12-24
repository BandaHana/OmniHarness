# OmniHarness B7 拟议路线图

状态为待审阅。B7 实施和真实模型调用均待另行授权。

## 开发顺序

- **W0** 独立 Runtime 验收门槛。每个 Runtime 分开授权，和宿主产品任务可各自评审。
- **W1** 优先修复真实用户闭环。Main 先冻结契约，界面逐项消费。
- **W2** 完成版本对比、证据一致性、交接及检索。
- **W3** 另行批准项目记忆。
- **W4** 体验打磨与需要样本的长期能力。

W0 与 W1 的独立部分可分别批准。W1 自身的离线验收可使用合成模型流。向用户宣称真实 Runtime 可用或晋升某项能力的证据等级，需要 W0 对应 Runtime 的真实结果。

复用 Galaxy Code 的 Electron/React 框架、Monaco、Terminal、文件树、Git、Agent 执行、Plan UI 和 Markdown/Diff/VisualView。继续使用现有 Main 持久化和授权检查。项目记忆、权威模型迁移和更强 OS 隔离需独立评审。

## 契约与验证

- 正常 macOS npm test、typecheck 和 Electron build；隔离 Electron 用本地 fixture 检验端到端行为。
- B7-RT-01/02 逐 Runtime 记录用量、版本、数据范围与权限实际结果。
- Agent A 负责 Main 与共享契约。Agent B 负责 Renderer。跨层任务由所列 Agent 主责，另一方只改其明确拥有的文件。TS 仍为基线唯一方案权威，任何迁移需另行批准。

## W0

### B7-RT-01 · 准备真实 Runtime 与用量边界

**P0 · Agent A · medium**

- **问题** Native 账号与模型未确认，OpenCode 当前没有已确认的可执行文件或有效配置。单任务费用上限未知。
- **方案** 记录版本、Provider/模型、数据范围、辅助请求及可执行的费用边界。复用 ACP 初始化与工作树流程，在回环可用且外网受限的环境先验证协议和 Bridge。需要真实模型的部分单独授权。
- **模块** ACP launch/connect, Restricted Bridge, Native provider routing, Capability Registry。
- **前置** 无其他路线图任务。
- **来源** B6 Runtime Readiness Audit。
- **验收** 记录 OpenCode 二进制来源和实际版本，真实 initialize/session/new 的 cwd 与绑定一致，记录 Galaxy MCP 工具清单。 离线检查不发送 session/prompt。发出真实模型请求前须确认账号、数据、费用边界和可能的辅助请求。 外部权限选择与宿主边界可核对。无法执行硬上限时保留未知状态，要求批准可接受的预算约束。

### B7-RT-02 · 分 Runtime 完成最小真实验收

**P0 · Agent A · high**

- **问题** 两种 Runtime 的模型流、实际工具行为与取消终止均缺真实证据。
- **方案** 拆成两个可独立放行的验收路径。使用一次明确批准的最小任务和独立应用数据与临时 Git 仓库。ACP 自有动作仅在受控 OS 环境验证。
- **模块** Native stream/runTool, ACP session/prompt/cancel, Execution Governance, Capability Registry, Task workspace review。
- **前置** B7-RT-01。
- **来源** B6 Runtime Readiness Audit。
- **验收** Native 路径逐项核对流式响应、一个已有文件的授权 Edit、撤销、取消、Diff 和实际用量。 OpenCode 路径逐项核对实际会话、宿主只读/直接写拒绝、Bridge、外部 permission 答复、取消与宿主观察。权限异常即停止相关测试。 分别记录真实版本、配置、操作、证据和未覆盖路线。只对逐条实测成功的能力登记 live-tested。


## W1

### B7-01 · 发布方案、Runtime 与恢复状态契约

**P0 · Agent A · medium**

- **问题** 现时方案状态和历史绑定被混读，运行时 IPC 没有提供快照。通用失败文案与 canBuild 无法表达真实原因。
- **方案** Main 扩展既有类型化 IPC。分别查询任务绑定状态、当前方案资格和当前/历史能力证据，返回最小只读摘要以及稳定脱敏的失败码、受理条件和下一步。
- **模块** shared/execution.ts, shared/proposals.ts, executionApi, ProposalManager, CapabilityRegistry, Main IPC。
- **前置** 无其他路线图任务。
- **来源** GAP-03, GAP-05, GAP-12。
- **验收** 陈旧版本、撤销、已消费审批、作用域变更、未知或缺失快照各有可区分结果。 切换聊天或项目后按任务 ID 返回原绑定信息。旧任务和不可读快照有安全回退。 能力声明、配置观察、fixture、live 可识别。返回值不含凭据、完整原始日志或未经授权文件路径。

### B7-02 · 修复受治理聊天入口与安全恢复

**P0 · Agent B · medium**

- **问题** Continue、冲突处理和 Fix with Agent 会走普通发送，任务恢复提示缺有效动作，原始 IPC/sidecar 错误难以理解。
- **方案** 复用 Composer、PlanReview 和任务详情，把受治理入口指向检查变更、审查原方案、Native Plan 修订或新批准流程。消除错误堆栈直出并解释 Python Core 异常的实际影响。
- **模块** Composer, App ErrorDialog, SidePanel WorktreeBar, PlanReview, TaskDetail, PythonCoreNotice, execution adapter。
- **前置** B7-01。
- **来源** GAP-01, GAP-05, GAP-12。
- **验收** 三个旧按钮在受治理聊天上不再触发普通写入流程，普通聊天行为保留。 旧代次维持失效。终止未确认时显示 Recovery Required，提供检查或复审路径，不自动重放或发起 Build。 未消费/已消费批准、Scope 变化、断连和 IPC 失败的下一步不同。用户可见错误脱敏。

### B7-03 · 统一 Runtime 选择与权限说明

**P0 · Agent B · medium**

- **问题** 订阅、Runtime、能力证据及权限语义混在同一视图。Restricted ACP 界面显示不适用的操作。
- **方案** 复用现有订阅和 Composer 控件，独立展示 Runtime 策略与方案状态。按 Main 提供的已知能力收敛入口，在受限模式中展示只读的宿主与外部责任说明。
- **模块** SubscriptionPicker, Composer, RuntimeStatusPanel, ProposalStatusCard, execution adapter。
- **前置** B7-01。
- **来源** GAP-03, GAP-04。
- **验收** OpenCode 不呈现可用的 Ask/Plan/Multitask 或 Native Full Access/Accept Edits。Main 仍独立执行门禁。 方案历史记录不会被当前绿色状态覆盖，缺失/未实测的能力保持清楚的未知标记。 无需等待真实 OpenCode 即可验证受限产品入口，真实能力标签依赖 B7-RT-02 对应证据。

### B7-04 · 提供任务身份和增量事件接口

**P0 · Agent A · medium**

- **问题** 任务摘要缺可读项目/会话/目标，运行中更新和历史分页没有可靠的同步契约。
- **方案** 为已持久化事件定义最小更新通知和按游标重取接口，复用现有列表/详情查询。任务身份以持久化引用解析，历史记录允许缺省。
- **模块** executionApi, ExecutionTaskRepository, events, Main IPC, preload, shared/execution.ts。
- **前置** B7-01。
- **来源** GAP-06。
- **验收** 两个项目并发时任务身份稳定，旧任务缺字段仍可读。 按任务和游标重取时顺序稳定且无重复。更新可从持久化记录重建。 事件通知不携带原始工具输入、凭据或无关项目数据。

### B7-05 · 让活跃 Monitor 持续可用

**P0 · Agent B · medium**

- **问题** 运行中需手动刷新，时间线原始操作名和生命周期卡片降低可读性。
- **方案** 复用 executionStore，订阅更新并用有限轮询补断，展示项目目标和真实已耗时。规范化操作显示名并收叠重复启动阶段，保留原始事件详情。
- **模块** executionStore, ExecutionMonitorPane, TaskList, ExecutionTimeline, viewModels。
- **前置** B7-04。
- **来源** GAP-06, GAP-09。
- **验收** 两个任务并发时，正在运行和取消中的列表、详情、Timeline 会刷新。切换或关闭面板不串数据。 断线、事件分页和重连后无重复或丢页，停止后已耗时冻结。 覆盖 task.lifecycle、tool.Read 与来源标记，Runtime 自报保持自报。

### B7-06 · 完成意图对齐和方案修订最小闭环

**P0 · Agent B · high**

- **问题** 用户难以发现误解，拒绝后需要手动找 Plan，原始 Markdown 难读。
- **方案** 复用 Native Plan、现有 PlanReview、Markdown 与 SidePanel。提供任务分流建议、通俗目标与可展开的技术影响，并引导纠正后生成完整新版本。首版消费现有冻结内容和契约；持久结构化字段须单独决定唯一权威。
- **模块** Composer, PlanReview, SidePanel, Markdown, Plan mode, ProposalManager。
- **前置** B7-01, B7-02。
- **来源** GAP-02。
- **验收** 隔离 Electron 中可从复杂需求进入 Plan，检视 v1、指出误解、收到对误解的复述和完整 v2，并独立批准 v2。 产生新版本后的旧审批与旧受控代次不可用，实际执行取冻结内容。 分流建议与协作偏好不能授权执行。当前未知的文件范围和风险明确说明。


## W2

### B7-07 · 开放任意两个方案版本对比

**P1 · Agent B · low**

- **问题** 现有 UI 只对比相邻版本，用户难以追踪多次纠正。
- **方案** 复用 proposals.compare 和现有 Markdown/Diff 展示，在 PlanReview 中切换任意两个不可变版本。
- **模块** PlanReview, SidePanel, proposals.compare IPC, DiffView。
- **前置** B7-06。
- **来源** GAP-13。
- **验收** 可比较 v1 与 v3，版本切换不串用旧请求，查看比较不改变批准或当前版本。

### B7-08 · 统一聊天证据来源和工作区变化展示

**P1 · Agent B · medium**

- **问题** 主聊天缺来源提示，Changes 与 Git Diff 对未跟踪文件的涵盖不同。
- **方案** 沿用主进程事件来源和 Task Workspace Review。主聊天展示可关联证据，区分已跟踪 Diff、未跟踪检查点和外部自述。
- **模块** Timeline, TaskDetail, ExecutionMonitorPane, Task Workspace Review。
- **前置** B7-01, B7-05。
- **来源** GAP-10。
- **验收** 同一任务的宿主操作、工作区观察、外部自述在两个视图语义一致。 仅有 untracked 变化时仍可说明证据来源和 Git Diff 为空的原因。

### B7-09 · 验证观察变化与声明范围的差异

**P1 · Agent A · medium**

- **问题** 当前批准不含可执行的逐文件允许列表，直接渲染越界标签会夸大保障。
- **方案** 在确定 Proposal 权威后，为批准版本定义可验证的声明范围并与任务绑定。仅比较已观察路径，标注范围未知或观察不完整。逐操作强制范围另立架构验收。
- **模块** ProposalVersion, ApprovalScope, Execution Workspace Review, WorkspaceChangeEvent。
- **前置** B7-06, B7-08。
- **来源** GAP-10。
- **验收** 同一冻结版本的声明范围和实际观察能复现。旧方案显示范围未知。 测试能区分未声明路径、无证据和来源不明的变化；偏差提示不宣称已预防外部写入。

### B7-10 · 显式跨 Runtime 交接

**P1 · Agent A · high**

- **问题** 受治理 Build 丢弃普通 replay，自动携带旧上下文会破坏冻结批准。
- **方案** 复用现有 handoff transcript、任务事件与变更引用，建立可预览、可勾选的交接简报。按目标 Runtime 和 worktree 新建批准与任务。Shared Project Memory 作为后续可选来源。
- **模块** ChatManager.switchHarness, handoffTranscript, ProposalManager, ExecutionGovernance, TaskDetail。
- **前置** B7-01, B7-03, B7-06, B7-08。
- **来源** GAP-07。
- **验收** 合成对端验证交接可见、可取消及工作区身份隔离，旧授权不会继承。 发送内容等于用户复审的冻结简报，排除秘密及劣化边界的上下文。 宣称 OpenCode 真实交接可用前还需 B7-RT-02 的 ACP 证据和一次独立交接验收。

### B7-12 · 跨对话查找历史执行

**P1 · Agent B · medium**

- **问题** 目前难以跨对话按项目、目标、变更定位旧任务。
- **方案** 沿用任务存储与分页。在 TaskList 提供项目与标题/目标筛选，文件查找使用实际观察记录。
- **模块** TaskList, executionStore, Execution API, ExecutionTaskRepository。
- **前置** B7-04, B7-05。
- **来源** GAP-11。
- **验收** 未加载的后续页面仍可按过滤条件找到任务。不同项目同名任务明确可区分。 检索只消费已保存的任务元数据与已观察文件，不扫描仓库内容。


## W3

### B7-11 · 项目级 Shared Project Memory

**P1 · Agent A · high**

- **问题** 当前记忆文件全局复用，存在跨项目上下文混用风险。Restricted ACP 跳过该记忆读取。
- **方案** 独立立项。确认单一持久权威，区分用户全局偏好和项目事实。项目记忆保留来源、核验和陈旧状态，由宿主按项目生成显式可审查投影。
- **模块** memory service, Prompt context, local project persistence, SidePanel。
- **前置** B7-01。
- **来源** GAP-08。
- **验收** 两个项目读写相互隔离。全局历史内容不自动当作项目事实迁移。 来源与有效期可追溯。ACP 只消费明确允许的数据投影，保持现有读边界。


## W4

### B7-13 · 整理任务概览、面板与入门入口

**P2 · Agent B · medium**

- **问题** 不可用占位、窄窗隐藏、浅色对比、原始 frontmatter 和空状态影响可读性。
- **方案** 复用当前样式和解析器，收起无样本的进度面板、记录可理解的隐藏反馈。空任务页指向 Plan，基于现有能力摘要作并排对比。
- **模块** ProgressPanel, TaskList, RuntimeStatusPanel, ExecutionMonitorPane, App, Timeline, styles.css。
- **前置** B7-03, B7-05, B7-06。
- **来源** GAP-14, GAP-15, GAP-17。
- **验收** 无样本时只展示可核对的状态和耗时，界面不显示虚构百分比。 浅色与窄屏保持主要操作可达，Build 摘要去除 frontmatter，保留源方案文本。 能力对比与当前 IPC 一致，导航不启动任务。

### B7-14 · 保存可理解的协作偏好

**P2 · Agent B · medium**

- **问题** 用户无法选择说明深度及分流建议方式。
- **方案** 复用 Settings 与 Prompt 对说明深度和建议做轻量偏好选项。批准策略继续由 Main 控制。
- **模块** Settings, settings store, Plan prompt。
- **前置** B7-06。
- **来源** GAP-16。
- **验收** 偏好可保存并影响解释层次与建议，不改变审批、Restricted 策略或历史方案内容。

### B7-15 · 给冻结 Proposal 增加可选视觉预览

**P3 · Agent B · high**

- **问题** 涉及布局、结构或数据流的方案难只靠文本理解。
- **方案** 复用 VisualView 与 Markdown。在确认预览版本绑定后支持与方案版本对应的标注示意。
- **模块** VisualView, PlanReview, Markdown, ProposalVersion。
- **前置** B7-06, B7-07。
- **来源** GAP-18。
- **验收** 预览明确表示方案示意。旧版本预览不会自动出现在新版本，并有无预览的文本回退。

### B7-16 · 用真实样本提供保守 ETA

**P3 · Agent A · medium**

- **问题** 当前 ETA 只有 fixture 数据，运行时没有可校验阶段与历史样本。
- **方案** 复用任务生命周期和 ProgressPanel，记录最小脱敏阶段/时长样本，按相近配置和任务类型计算保守范围。
- **模块** ExecutionTaskRepository, Execution Event Model, ProgressPanel, viewModels。
- **前置** B7-RT-02, B7-04, B7-05, B7-13。
- **来源** GAP-19。
- **验收** 样本不足、取消、Runtime/任务类型变化时不展示推测值。 阶段来自真实证据，ETA 为区间且不使用 fixture 填充真实任务。

### B7-17 · 关闭面板时保留任务状态提示

**P3 · Agent B · low**

- **问题** 关闭 Monitor 后运行及异常状态不可见，同项目任务容易混淆。
- **方案** 复用同一状态数据展示运行和待关注数量。只在共享工作区或已观察路径支持时提示重叠。
- **模块** Sidebar, TaskList, executionStore。
- **前置** B7-05。
- **来源** GAP-20。
- **验收** 关闭、重开和多项目并发时计数一致。提示不被表述为锁或并发隔离。

[机器可读路线图](B7_PROPOSED_ROADMAP.json) · [整合报告](B6_INTEGRATION_REPORT.md)
