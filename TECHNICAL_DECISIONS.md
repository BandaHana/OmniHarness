# OmniHarness · 技术决策记录

## B7.1 产品价值决策（实施待批准）

B7 当前规划以 [B7 Final Roadmap](reports/integration/B7_FINAL_ROADMAP.md) 为准。以下补充优先于本页历史方案中的 B7 归期，保留此前验证事实和决策记录。

- **意图评阅** 首批使用现有 SidePanel、Markdown 和 Plan/Proposal 版本能力展示完整冻结方案。适用时复用安全的静态预览，纠正后生成新的完整版本并独立批准。拆分任务相关结构化预览和可校验版本的高级 Artifact。
- **项目记忆** 批次 2 由 TypeScript Main 在现有 userData 按 projectId 持久化、查询及记录实际附送上下文。Native 写入逐项确认，记录来源、时间、版本、可信度和陈旧状态；Restricted ACP 只接收明确授权的同项目只读投影，不增加文件端点或 Bridge 工具。保留既往全局文件供显式审核导入。
- **范围核对** 批次 2 的 Main 查询从 task 绑定的批准版本和实际宿主观察派生 Expected/Unexpected/Uncertain/Unchanged。证据不充分或不可确定的路径保留 Uncertain。此只读核对不改变批准、任务状态或事前 Gate。
- **权威不变** Galaxy Code、Electron IPC 和 Runtime Adapter 保留。B7 治理与记忆继续由 TS Main 拥有；既有 Python Core 基础设施不承担这些功能。C01 先于首批共享开发，M1/M2/S1 在批次 2 单独冻结。真实 Native 和 OpenCode 验收独立于 fixture。

数据细节和例外见 [产品价值修订](reports/integration/B7_1_PRODUCT_VALUE_REVISION.md)。


## B4/B5 执行监控集成

- 共享契约以 `galaxy-code/src/shared/execution.ts` 为准。Renderer 的运行时、方案与进度 ViewModel 只承担展示。运行时摘要由 Main 提供，当前能力证据不足时保持 Unverified。
- 工作区审阅使用执行任务的持久化目录身份与基准。Git Diff 只读已跟踪的变动。未跟踪文件的证据由检查点事件展示。
- 取消使用 Main 的幂等操作。界面重新读取持久化结果，保留 Recovery Required 的运行终止不确定性。
- CORE-01 的 Node 路径创建与删除竞态、多文件补丁部分应用风险仍开放。


最后更新 2026-12-23（Python Core Foundation）。第 0 节记录已确认的产品方向与本轮架构决定。第 1–4 节保留首轮审查决策及证据，相关旧待讨论项已标记处理结果。正式技术架构见 [OMNIHARNESS_ARCHITECTURE.md](OMNIHARNESS_ARCHITECTURE.md)，开发顺序见 [ROADMAP.md](ROADMAP.md)。

## Python Core Foundation 正式决定

用户确认独立开发的核心领域逻辑采用 Python，Galaxy Code 继续作为宿主。此节更新此前偏 TypeScript 的实施安排，原 B0–B3 决定及验证历史保留。

| 决定 | 具体实施 |
|---|---|
| Core 语言 | Python 3.10+，保留 uv_build 与无运行依赖的 pyproject |
| 通信 | JSON-RPC 2.0 UTF-8 换行分帧，stdin/stdout；stderr 单独记录诊断 |
| 生命周期 | Main 单实例持有 Python 子进程，协议版本 1 握手，超时和退出拒绝 pending，按实际 close 结果关闭 |
| 安全边界 | Renderer 仅能查询状态及 ping，Python 系统方法没有领域授权与项目文件修改能力 |
| 权威迁移 | P0 保留 B0–B3 原有 TS 权威。未来分模块迁移，禁止双写，Python 授权失败时 Main 拒绝已迁移受保护业务 |
| 安装 | 开发版优先 OMNIHARNESS_PYTHON、项目 .venv、PATH 解释器。Core 可独立构建 wheel；生产 Electron 集成打包另行验证 |
| 依赖 | Python 标准库及 Node.js 内置 child_process，保留原 npm lock 和现有数据库策略 |

在本轮开始前，未完成且未验收的 B4 草稿独立保存在本地 Git stash（`Interrupted B4 TypeScript governance prototype before Python P0`）。P0 以 B3 已验收提交为基线，待 P2 时按 Python 新架构重新核对草稿中的可复用设计。当前阶段无领域迁移。

## 0. 架构定型阶段更新

### 0.1 已确认的产品决策

本轮用户已明确决定以下八项，实施计划直接采用。

| ID | 决策 | 状态 |
|---|---|---|
| P01 | Galaxy Code 为二次开发底座，保留现有 IDE | 已确认 |
| P02 | 首发 Runtime 为 Galaxy Native + OpenCode ACP | 已确认 |
| P03 | 允许受限 Runtime（Restricted Runtime）模式 | 已确认 |
| P04 | Runtime 之间允许权限控制能力不同，按实际能力提供功能 | 已确认 |
| P05 | 明确宿主可控操作与外部 Runtime 自主管理的操作 | 已确认 |
| P06 | 无法保证执行前审批的操作必须向用户披露限制 | 已确认 |
| P07 | 优先工作区隔离、能力限制、执行追踪 | 已确认 |
| P08 | Electron 本地单机部署，沿用 TypeScript/React，不引入 FastAPI 后端 | 已确认 |

第 3 节的旧 P-1 与 P-2 已由本次产品决策确定。后续无需再选择首发 Runtime 或讨论是否接受 Restricted。

### 0.2 架构技术决定（待整体架构评审）

这些为落地已确认产品方向的建议实现。其代码与生产验证尚未开始。

| ID | 决定 | 实际依据与理由 |
|---|---|---|
| D7 | Existing IDE、Runtime Adapter、Collaboration、Execution Governance、Context and Memory、Persistence 六层。保留一个 Main 进程的业务权威与现有 IPC | 原版 ChatManager、Session、React/IPC 均已存在。新增协作与治理以处理缺失的业务流程 |
| D8 | CapabilityRegistry 按具体操作路径标识 Host-controlled / Runtime-controlled / Restricted / Unsupported，证据与验证级别单独保存，执行绑定能力快照 | ACP fs、Bridge 和外部自有工具责任不同。真实 OpenCode 仅握手和 session/new 已验证，实际工具能力不能由能力声明推断 |
| D9 | Restricted ACP 默认关闭宿主直接 fs/write_text_file（宣告与请求端双重限制），宿主读限制到真实工作树，Galaxy MCP 采用白名单并重新检查有效上下文，外部自行执行能力清楚披露 | acp.ts:651/660 目前直接调用 Node FS，模拟 ACP 复现过写入缺口。关闭这一入口减少宿主控制面，真实 OpenCode 兼容性仍需验证 |
| D10 | 默认由 Native 实行受限的规划期研究与修订，OpenCode 作为已经批准后的执行 Runtime，原版 Plan UI 保留并扩展 | 原版 Native 工具子集可由宿主限制，ACP Plan 可能只是对端模式或提示词，Bridge 未限制。规划期可写工具及 Lint 等需针对性限制与验证 |
| D11 | OpenCode Restricted 使用独立 Git Worktree，记录固定基准 commit，创建失败不自动退回原工作区。合并、清理为独立的用户动作 | services/git.ts:createWorktree 已存在，manager.prepareWorktree 当前失败会退回 local。Worktree 带来目录及分支隔离，但不能约束同 OS 用户的全部路径及 Git 元数据 |
| D12 | IntentProposal 正文与版本链不可变，主进程对规范化完整内容计算 SHA-256，ApprovalRecord 绑定版本、hash、范围及 Runtime 能力，状态变更追加记录 | 现有 plan.md 会被重写，Build 重新读取文件，SendInput.plan 仅为路径。固定批准内容、范围与时点可防止陈旧入口继续发起执行 |
| D13 | ExecutionGovernance 在 Main 中统一任务启动/恢复资格及受控动作检查，执行代次失效覆盖旧队列、回调、子 Agent、Bridge，高风险操作单独批准 | send/runTurn、Event 和子 Agent 多入口，旧 sessionAllow 可能跨对话/Runtime 继承。普通 gate 与任务级批准需要合用，失效不能只依赖 UI |
| D14 | EventCollector 区分 AgentActivity、HostExecutionEvent、WorkspaceChangeEvent，复用现有时间线与 ID，关键事件只追加 | Native 和 ACP 共用 Session/ChatEvent，但 ACP 报告与宿主文件操作不同，快照仅证明可观测变化。禁止将事后 Diff 当作执行前权限控制 |
| D15 | 保留现有 JSON/文件存储，单项目治理记录串行化、关键状态原子提交，事件追加与重启对账 | Store 已用 writeJsonAtomic，普通聊天异步 flush 不宜直接承担授权一致性。P0 无独立数据库 |
| D16 | 项目记忆首选独立应用本地目录，引用证据与工作区，交接复用现有 transcript，明确下一 Runtime 能力，不继承独立操作授权 | memoryPath 忽略 projectPath，handoffTranscript 已存在。Cross-Agent Memory、TaskHandoff 的结构可适配 |

细化数据契约、模块依赖、各路径责任、失败处理及限制见 [正式架构](OMNIHARNESS_ARCHITECTURE.md) 各节。

### 0.3 实施前能力验证事项

- OpenCode 真实模型任务、其自有工具权限、关闭 direct write 后的兼容性、实际 Bridge 使用、会话恢复和取消均待验证。
- Native 受控工具全部写入路径、规划工具集合、路径实际边界、代码的并发授权/撤销仍需真实隔离目录验证。
- 工作树创建失败的行为、真实变化观测、历史快照的排除/哈希覆盖、旧进程终止与同工作区接续需要明确测试。
- Git 历史安排延续第 3 节建议。后续实施开始前整理独立本地工程的记录方式，本轮不改变仓库结构或上游历史。
- 项目记忆本地储存为目前的架构默认，项目内文件或跨工具导出作为以后按需支持的场景。本轮不迁移已有用户数据。

本轮完成文档及源码核对，未运行权限测试或 Agent、未更改 Galaxy Code 业务源码。前两轮验证状态仍见第 4 节。

## 1. 用户已确定的决策

### B3 实施决策（2026-12-23）

| 决策 | 实施结果 |
|---|---|
| D12 落地，不可变记录 | 一个聊天为一个用户目标集合，完整 Markdown ProposalVersion，UTF-8/LF SHA-256，父版本和追加历史 |
| D15 落地，原子 JSON | 每聊天聚合和串行事务，严格 schema、哈希校验、独占随机临时文件及 rename；拒绝损坏记录 |
| D4/D13 部分落地 | 原 Build 的裸 plan 路径拒绝，主进程取批准的冻结文本；入队、准备及启动前复核，撤销通知运行中的受控入口 |
| D5 落地，最小界面 | 既有 PlanReview 与文件 tab BuildButton 共用版本审阅、历史、差异、批准/拒绝/撤销 |
| 兼容性 | 旧计划显式导入并审批，普通无方案的 Native 对话继续用原版路径；已关联方案的聊天需要批准 Build 或 Native Ask/Plan |
| B4/B5 预留 | 实际 Runtime/workspace 策略绑定、Turn/UserItem 最小 ProposalBuildBinding 已实现；完整 ExecutionTask、能力快照、操作 scope 与恢复待后续 |

B3 的 92 项自动化测试、typecheck/build 和真实 Electron 版本 UI、重启持久化验证通过。详见 [B3_TEST_REPORT.md](B3_TEST_REPORT.md)。

### B2 实施决策（2026-12-23）

| 决策 | 实施结果 |
|---|---|
| D8 补充，独立的权限维度 | operationOrigin、executionOwner、enforcementAuthority 与 classification/verification 分开保存。宿主直接写入由 host 执行，B1 无有效强制权，B2 由 host 禁用 |
| D9 落地，ACP 宿主直接服务 | OpenCode initialize 和 handler 同时关闭写入，文本只读限定活跃 worktree；无其他 fs/terminal handler |
| D10 落地，首批 Bridge 白名单 | Ask、TodoWrite，仅保留聊天交互；Edit、Read/Grep/Glob/List、Present 等待受控参数实现后开放。只读规划使用 Native，外部 Plan/Ask/Multitask 拒绝 |
| D11 落地，工作树 | 主进程固定基准 commit、聊天任务绑定、独立 JSON 记录；非 Git/失败停止，保留用户修改与 worktree，Branch Diff 使用固定基准 |
| D13/D15 现阶段 | 活跃连接绑定、旧 token 撤销和单次 permission 答复已实施；正式 ExecutionTask、批准版本与持久化能力快照留待 B3/B4 |
| 路径读取限制 | 采用 Node lstat/realpath + O_NOFOLLOW + 实际 FileHandle.stat 前后核验，拒绝链接、特殊文件和已观察替换；复杂竞态尚不能完全证明，Windows 禁用宿主读取 |

实际实现与验证以 [B2 实施报告](RESTRICTED_ACP_IMPLEMENTATION.md) 及 [测试报告](B2_TEST_REPORT.md) 为准。真实外部 Runtime 仍按未验证能力说明。

| 决策 | 状态 | 含义 |
|---|---|---|
| 产品是人本 AI Coding Workspace | 已确定 | 完整生命周期 Understand → Align → Execute → Verify → Remember |
| Galaxy Code 为主工程 | 已确定 | 深度二次开发，保留原版 IDE 及运行设施 |
| Electron / React / TypeScript | 已确定 | 与上游同一技术栈，macOS 本地部署 |
| 高风险动作显式批准、复杂任务先对齐 | 已确定 | 复杂度与操作风险独立评估 |
| 共享项目记忆和跨 Runtime 交接 | 已确定 | 项目知识有来源、验证和失效状态 |
| 时间与优先级 | 已确定 | 1 月 12 日截止，P0 优先、P1 渐进、P2 可选 |
| 源码和许可证溯源 | 已确定 | 维护 upstream 标识，不未经允许推送或发布 |

## 2. 来自审查的推荐技术决定

### D1. 以一个 Electron 应用为中心

建议沿用现有 TypeScript 和 Electron 的主进程、界面、IPC、项目存储。无需 Python/FastAPI 服务与独立 Docker。TaskHandoff 若被选为 MCP 服务，也仅是一个本地可选进程。

对已有 Python 经验的用户，TypeScript 类似加了数据类型约束的 JavaScript，学习重点是对象、接口、async/await 和事件。React 负责界面，Electron 负责系统操作，应用仍是一套程序。无需先学习后端框架或数据库才开始开发。

### D2. 对现有 Runtime 做最薄适配

在现有 ChatManager、Session、Turn 和各个 engine 周围增加一致的接口与能力表。能力表依据测试维护，不能把任何 Agent 所报告但客户端尚未调用的能力直接作为 OmniHarness 可用功能。

证据。Native 和 ACP 已在源码中统一为 Session 事件。Codex 订阅当前也使用 Native。真实 OpenCode 协议握手和会话创建能够成功，下一步验证真正的 model prompt、edit、permission、cancel 和 resume。

### D3. 复用原版数据与本地文件存储

已有 Chat、UserItem、ToolItem、FileDiff、ChatDoc、EngineState、Settings 可直接引用。建议只新增业务流程确实缺少的 IntentProposal、ApprovalRecord、ExecutionTask、ProjectMemory 数据，按项目/任务版本记录引用关系。早期沿用本地 JSON 与文件存储的原子写方式，增设必要的一致性与启动恢复校验。

选择这一方式的原因是项目本地单用户、已有存储以及截止时间。SQLite 仅在后续明确需要复杂查询或事务时评估。

### D4. 将方案版本校验放到主进程

批准记录要绑定完整且明确的 proposalId + version + 内容摘要。每次开始执行或恢复时检查有效授权，受控工具操作仍需通过 gate。UI 只能展示和发出用户决定。主进程在真正放行前检查，才能杜绝旧按钮、旧消息及错误调用路径绕过。

旧方案审批无法转移给新版本。重新分析时必须使旧方案未完成的操作、定时触发、队列、子 Agent 或回调失去授权。后台工作终止程度按实际验证显示。

### D5. 使用既有 UI、事件和实际文件观察

PlanReview 作为复杂任务讨论与完整预览的首个入口。Timeline 与 DiffView 作为执行监控显示，保留实时工具活动。新增的任务审计记录连接 proposalId/version、runtime、文件修改和结果。优先用工具 diffs 加文件快照来独立验证，文件观察辅助实时发现。

ACP fs/read_text_file 和 fs/write_text_file 是必须修复或限制的控制点。Plan 模式与正常执行的权限能力，根据真实 Runtime 明确说明。

### D6. 逐步吸收候选开源成果

Overture 的 plan graph/diff、Cross-Agent Memory 的 schema、TaskHandoff 的交接文件/MCP、Swain 的事件与脱敏设计、chat-across 的原生外部日志连接，均可以按 [COMPONENT_AUDIT.md](COMPONENT_AUDIT.md) 中的建议适配。当前通过源代码验证获得了很具体的集成点，避免将第二套界面、服务、数据库等一起加入主工程。

## 3. 首轮产品讨论记录（保留历史）

### P-1. 第一阶段强调的审批与 Runtime 能力边界

**本轮处理结果。** 已由 P03–P07 确定，接受 Restricted 与实际边界披露，按宿主可控路径实行前置审批。以下保留首轮的分析依据。

推荐采用两层审批。

- 方案级批准决定要实现什么、允许的功能和文件范围、预期结果。
- 操作级批准决定某个高风险动作是否允许执行，另外在受控的工具和接口上阻止重要偏离。

所有初始演示 Runtime 必须经过受控写入测试。对无法由客户端预先拦截的外部操作，界面应明确标记“发现后报告/尝试停止”，保留实际文件变化证据。

若产品要求所有外部 Agent 的任何文件写入均在操作前强制阻断，需增加操作系统级隔离或限定 Agent 适配器范围，并为这条要求预留额外时间。这是涉及用户控制体验和 P0 工作量的重大选择。上游的 ACP 直接写入绕过已在探针中复现。

### P-2. 首次支持的第二种真实 Runtime

**本轮处理结果。** 已由 P02 确定 Galaxy Native + OpenCode ACP，以下建议和待验证事项作为历史背景。

建议 Galaxy Native + OpenCode ACP 作为第一阶段两种运行机制，理由是 OpenCode 在本机已安装且真实 ACP 握手通过。Codex 订阅可继续通过上游 Native 使用。Claude 及其他 ACP 可后续扩展。若你的主要实际使用习惯要求 Claude Code 或独立 Codex 作为首发外部运行时，需要确定其 ACP 适配途径和认证后再验证。

当前没有使用用户的账号或 API key 发起真实模型请求。在确认运行时后，以最小任务验证实际会话和授权行为。

### P-3. 项目记忆保存位置

**当前架构建议。** D16 采用应用本地按项目存储，保留后续导出与项目文件协作的可能。

推荐先使用每项目独立的应用本地知识文件及索引（位于 OmniHarness 本地数据目录），应用可预览、核验、编辑和导出。需要共享给其他 IDE 时显式导出 Cross-Agent Memory 或 TaskHandoff 格式，项目仓库内的 Markdown 也可作为可选协作模式。

另一种合理的使用方式是直接把知识存放在被开发项目的 docs/agent-memory 目录，由项目拥有并通过 Git 管理。这样跨机器、跨工具容易，但记忆可能成为工程提交内容，需要用户参与决定何种记录能进入项目。全局用户偏好另存于 Settings。该方案作为后续 P1 的可选协作方式，首发默认见 D16。

### Git 历史安排

建议采用 Galaxy Code 的已有 Git 历史建立 OmniHarness 的分支和独立本地仓库，保留可追踪的 upstream remote，OmniHarness origin 待用户明确其仓库地址后设置。当前根仓库仅有 Python 脚手架且尚无 commit，galaxy-code/ 是完整嵌套克隆。正式开发前应先决定将上游检出和文档放入同一工程根，或继续采用明确的应用子目录结构，避免误提交一个未定义的嵌套仓库链接。推荐单工程根以便课程代码、测试、文档同一仓库维护。因涉及目录与 Git 历史安排，本轮只保留原始克隆和审查文件。

## 4. 当前验证状态

- Electron 已在 macOS 本机编译并启动，主要文件读写与 Git Diff 通过隔离 IPC 探针。
- Galaxy 原测试 21/21 通过，额外审查探针 4/4 通过。真实 OpenCode 握手/会话创建成功。
- Overture 构建、XML 解析和计划差异通过，chat-across E2E 测试 ALL PASS，Swain 目标测试 159/159 通过，TaskHandoff CLI 与 MCP 回查通过。
- 真实模型运行、全量 Swain server 测试、Cross-Agent Memory PowerShell 验证、TaskHandoff pytest 与部分 GUI 手工操作仍未全面验证。
- 已发现 ACP 权限、旧方案授权、跨项目记忆、文件归因与后台取消等缺口，优先级记录在 [ARCHITECTURE.md](ARCHITECTURE.md) 与 [INTEGRATION_PLAN.md](INTEGRATION_PLAN.md)。
- 除了审查文档、临时验证脚本和源码克隆，没有启动正式功能开发。Galaxy 已跟踪源码保持原版提交。
