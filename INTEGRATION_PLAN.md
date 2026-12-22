# OmniHarness · 集成与第一阶段开发路线（待讨论）

截止日期 2027-01-12。本路线以 PROJECT_BRIEF.md 的 Understand → Align → Execute → Verify → Remember 为目标，并基于本轮原版代码与验证结果。预计从 2026-12-23 开始，实际启动日期以产品决策确认后为准。

## 1. 功能分类与改动位置

| 项目能力 | 复用程度 | 拟接入的 Galaxy 文件 |
|---|---|---|
| 项目和文件浏览、Monaco 编辑器、终端、Git/Diff | 直接继承 | renderer/components、main/services/projectFiles.ts、git.ts、review.ts、terminal.ts |
| Agent 聊天、多模型选择、多 Provider、ACP | 直接继承并统一能力声明 | main/agent/manager.ts、engines/native.ts、claude.ts、acp.ts、shared/catalog.ts、shared/acp-registry.ts |
| 原版 Plan/Ask、确认与预览 | 扩展已有 UI 和工具 | renderer/components/PlanReview.tsx、Composer.tsx、lib/plan.ts、main/tools/index.ts |
| 执行时间线与工具审批 | 扩展现有事件及审批 | main/agent/session.ts、approval.ts、manager.ts、main/ipc.ts、shared/types.ts |
| Git diff、快照 | 复用并补充实时文件观测 | main/services/checkpoints.ts、review.ts、main/tools/fs.ts |
| 聊天和运行时状态 | 沿用 | main/store.ts、Chat、ChatDoc、EngineState、Turn |
| 跨 Runtime 上下文 | 扩展已有 switchHarness 和 handoffTranscript | main/agent/manager.ts、prompt.ts |
| 方案分析与确认工作流 | 自主开发关键模块 | 预计在 main/agent 协作逻辑中引入，与 ChatManager.send 集成 |
| 方案版本、任务关联、执行授权 | 自主开发关键模块 | 独立数据记录/存储，主进程的执行入口和 gate |
| 项目级验证记忆和用户偏好 | 适配 Cross-Agent Memory 设计 | services/memory.ts、prompt.ts、settings |
| 计划图 | 适配 Overture 数据结构/纯函数，P1 | PlanReview 及现有 artifact 体系 |
| 独立 CLI 历史读取 | 根据需求适配 chat-across，P1 后期 | MCP 或只读 import adapter |
| 统一日志和额外分析 | 参考 Swain，P2 | Session 事件订阅、文件监测数据 |
| 任务交接与恢复 | 原版交接基础 + TaskHandoff 数据契约 | manager、prompt、ExecutionTask 存储 |

候选模块的许可证与证据在 [COMPONENT_AUDIT.md](COMPONENT_AUDIT.md)。

## 2. P0 的端到端产品设计

用户体验上，复杂改动应类似一次讨论与确认。系统推荐技术路线和预览方式。

```mermaid
flowchart TD
  U[描述目标] --> A[分析需求及项目背景]
  A --> D{任务复杂或存在不确定性?}
  D -- 简单且安全 --> EX[在正常权限范围执行]
  D -- 复杂 --> P[生成完整 Intent Preview v1]
  P --> R{用户认可方案?}
  R -- 提出修正 --> P2[解释误解并生成完整新版]
  P2 --> R
  R -- 批准当前版本 --> AP[保存批准记录及创建任务]
  AP --> EX
  EX --> O[跟踪事件、文件和测试]
  O --> X{重要偏离?}
  X -- 受控路径 --> HOLD[等待追加审批或取消]
  HOLD -- 同意 --> EX
  X -- 观察到外部偏离 --> ALERT[记录、提示或暂停后续操作]
  X -- 执行完成 --> V[展示核验和未完成事项]
  V --> H[结构化交接与记忆]
```

### 2.1 方案与执行的可追踪关系

- IntentProposal 在现有 Chat、UserItem 基础上保存独立版本。建议有 id、projectId、chatId、originalRequest、sourceUserItemId、goal、expectedOutcome、functionalChanges、technicalApproach、affectedFiles、risks、assumptions、steps、preview、version、status、createdAt，并保留纯文本阅读版。正文的通俗说明和可展开技术细节分层呈现。
- 用户说理解有误时，产生完整新 Proposal，记录对之前误解的解释，将旧版本标为 superseded 或 rejected。
- ApprovalRecord 保存批准指定 proposalId + version、时间、scope 和版本内容摘要。用户批准后只有相应版本可以触发任务执行。
- ExecutionTask 关联 chatId、source user item、runtimeId、proposalId/version、turnId，保存任务状态、各步骤、真实文件修改、错误、测试证据和时间。
- 上游已有 ChatStatus 和 Item，Proposal/Task 记录业务层流程，引用原有 ID 和时间线，复用 FileDiff 与 ToolMeta。

### 2.2 一次批准只针对一份方案

| 当前状态 | 允许转移 |
|---|---|
| Draft | Awaiting clarification / Awaiting approval / Cancelled |
| Awaiting clarification | 新版本 Draft / Cancelled |
| Awaiting approval | Approved / Rejected / Superseded |
| Approved | 创建 Running 任务 / 作废 |
| Running | Paused / Completed / Failed / Cancelled |
| Paused | 经有效授权继续 / Cancelled |
| Completed、Failed、Cancelled | 留有历史，新的工作需新任务 |

执行前检查最新版本、批准状态、对应任务的状态和执行标识。旧版本撤销应使等候的回调、排队消息、定时事件、后台任务和子 Agent 授权失效。对于已启动的外部进程，需要确认终止能力并记录它是否已停止。短期先限制受控 Runtime 在 Plan 阶段的工具并禁用审批绕过。未能控制的外部操作应标记为事后发现。

高风险操作的独立审批优先级高于整个任务已批准、全会话许可、Auto/full 等便利权限模式。危险范围包括删除重要数据、修改受限目录、权限变更、对外发布等，需要明确的操作级批准。

### 2.3 Runtime 的最小接口

已有 Session / Turn 和各引擎提供共同入口。建议 P0 使用轻量 TypeScript Adapter 接口包装现有函数，明确支持 start/send、cancel、事件、审批回调、context load 等，同时保留 account/model 配置对象。新增 RuntimeCapabilities（例如 supportsPreWriteApproval、reportsToolEvents、supportsReadOnlyPlan、supportsResume、supportsNativeHandoff）并配合探针逐项确认。各提供者能力按实测支持情况显示。

推荐演示采用 Galaxy Native + OpenCode ACP。OpenCode 本机已安装，真实 ACP 初始化和会话创建已通过。需要进一步完成两条真实模型请求和审批、取消、恢复测试才可宣布两种 Runtime 在 P0 可用。Claude SDK 可作为后续验证对象，Codex 订阅当前走 Native，独立 ACP Runtime 需要走真实 ACP 引擎。

### 2.4 观测与真实修改

复用 Session 的 ChatEvent 与工具状态，追加任务关联字段和可独立审计的顺序记录。执行开始前抓取工作区基线，直接工具请求带目标路径，受控操作先判断在批准范围内。按工具完成更新 diff、退出码、耗时与错误。结合轮末快照，发现命令或外部进程未报告的文件变更。真实文件依据磁盘/快照与 Git 及实际工具结果，计划预测与执行后事实在 UI 中明确区分。

P0 实现重要目录/路径检查与轮内监听基础，超出范围的新增、编辑、删除在受控写入入口前等待确认。命令可能动态修改未知路径，需要明确各权限接口、命令执行与事后监听的覆盖范围。使用文件监听辅助展示，合并短时间重复事件，在轮结束重新扫描补偿丢失事件。大仓库、排除目录、符号链接、并发编辑和瞬态文件要明确观测边界。

### 2.5 预览与交接的渐进实现

P0 先继承 Markdown 计划与原有 PlanReview，可补充任务清单、受影响文件、预期 Diff 摘要。UI 改造使用文字说明与现有 artifact 预览能力，确保任何样稿标注为预览。

P1 扩展视觉策略，根据任务类型选择 UI 布局预览、数据流、文件/差异、架构图等。Overture 的节点/边纯函数与图形组件是流程图候选。
复用 switchHarness/handoffTranscript 构建初始上下文，再从 ExecutionTask 和已验证 ProjectMemory 生成可携带摘要，包含原始目标、批准版本、完成与待办、文件变更和测试、决策、未解问题。TaskHandoff 可负责文件格式导入导出。跨会话只注入当前项目、与目标相关且有来源的上下文。

## 3. 分期和交付物

以下为建议排期，需根据真实 Agent 接入和日期可用性调整。三个星期的关键路径是深入验证 P0，尽快完成主场景，再扩展 P1。

| 日期 | 阶段 | 工作与交付 | 验收 |
|---|---|---|---|
| 12-23 至 12-24 | P0 基线与 Runtime | 采用已审查的上游提交，确立 OmniHarness Git 结构，隔离测试配置，手动跑 Native 和 OpenCode ACP，补权限/文件接口验证 | 原版 IDE 可用，两条真实 Agent 任务成功触发、流式输出、工具调用、可取消 |
| 12-25 至 12-29 | P0 意图分析 | 新建最小 Proposal 记录，建立版本生命周期、用户修改、完整预览，扩展 PlanReview | 同一目标产生 v1，修改误解产生 v2，历史可比较，v1 无法执行 |
| 12-30 至 01-03 | P0 审批和执行 | 保存 ApprovalRecord，绑定 ExecutionTask，限制计划阶段写入，核验主进程 send、queue、resume、gate、ACP fs 路径，接入现有时间线、diff、文件扫描 | 只执行已批准版本，正常工具审批成功，受控越界操作阻断，执行状态和变更可追踪 |
| 01-04 至 01-07 | P1 核心交接 | 从上游跨 Provider 切换开始，将批准记录、真实文件和待办转为交接上下文，补最小项目记忆/协作偏好 | 新 Runtime 拿到原目标、方案、改动及下一步，不同项目记忆隔离 |
| 01-08 至 01-10 | P1 预览/恢复 | 完善预览、断点恢复，选择必要的小模块进行适配 | 交接测试、重启恢复、创建/拒绝/取消方案，预览与实际明确 |
| 01-11 至 01-12 | 演示与缓冲 | P0 回归、修缺陷、整理启动/验收、第三方声明 | Dashboard 从沟通、修订、批准到执行、核验和换 Runtime 继续的真实演示 |

P2 高级 ETA、跨 Agent 分析、大规模记忆冲突检查、额外观测服务等延期。P0 稳定性优先。

## 4. 第一阶段具体验收用例

建立可重复使用的独立 Dashboard 练习项目，所有操作在可恢复目录进行。选用实际能认证的两类 Runtime，使用真实工具事件和文件内容。

1. 用户提出改变 Dashboard 的复杂请求。
2. Agent 只读项目，生成 v1，包含预期交付、功能、技术方式、风险、文件范围和静态预览。
3. 用户指出误解，Agent 解释并生成完整 v2。v1 被标记拒绝/替换，点击旧按钮或旧 API、发送旧队列/事件均无法启动。
4. 明确批准 v2，ExecutionTask 绑定版本。测试可控的超范围文件写入必须挂起，再允许或拒绝。
5. Agent 实际修改批准文件。UI 可见执行工具、时间、真实文件差异与测试结果，并用独立检查确认文件内容。
6. 运行中取消，确认已控制的工具停止、待审批释放、旧任务不自动恢复。明确记录无法确认终止的外部任务。
7. 切换另一 Runtime，接收批准版本、实际完成/待办和验证证据，成功继续一个剩余小任务。
8. 关闭重启，恢复方案、审批、任务历史与项目上下文。在不同项目验证记忆隔离。

针对正常入口写自动测试，并逐步手动走现有 Electron UI。开发遵循小批量代码变动，每次执行 npm test、npm run typecheck、npm run build，并保留可重复步骤。

## 5. 重要技术风险及缓解

| 风险 | 影响 | 建议措施 |
|---|---|---|
| ACP 直接文件接口绕过审批、部分 Agent 自行执行 | P0 的核心审批与越界阻断无法保证 | 补受控请求 gate、路径范围、Plan 能力限制，真实外部 Agent 分级，无法前置阻断时明确提示事后检测 |
| Plan 路径与 task 未绑定，旧队列/事件可能继续 | 用户纠正后仍落地旧方案 | 版本化不可变记录、唯一执行授权、在所有入口检查，取消失效任务及后台动作 |
| Runtime 差异与 Codex Native 路由 | 演示两种机制时可能错误计数 | Native + 实际 ACP 双路探针，能力表与真实请求测试，保持 vendor-specific 会话能力 |
| 事件来源不完整或归因错误 | 预览当成真实变更、外部进程漏报 | 事件类型与阶段、独立快照/监控补偿，Concurrent worktree 隔离 |
| 全局记忆、跨 Provider 传递完整历史 | 项目信息串用、陈旧或敏感信息进入上下文 | 按项目 ID 隔离、证据记录、最少上下文，审批权限不盲目随 transcript 继承 |
| JSON 多文件写入崩溃一致性 | 任务/方案/批准文件相互不匹配 | 原子写、进程内串行化、恢复检查，沿用现有存储 |
| 底层 shell 或外部工具越界 | 造成立即不可逆操作 | 保留高风险单次审批，有条件采用 worktree/进程隔离及路径校验，明确各 Runtime 的覆盖限制 |
| 全部第三方项目集成 | 包体、依赖、维护成本过高 | 小范围复用经过验证的组件，P0 优先必要的新逻辑 |
| 新 macOS、Electron 原生模块与签名 | 构建/演示/安装可能失效 | 已编译并启动，后续分别测试 PTY、签名和安装，Swift 使用可写缓存路径 |
| 许可证及 SDK 再分发 | 影响公开发布 | 逐项检查 SDK 与第三方依赖，保留许可证，发布需用户授权 |

## 6. 课程 OOP 对应

适配器模式用于统一 Runtime 接口。现有 ChatManager、Session、ToolDef 已体现封装和接口。Proposal/Task 状态机解决允许的生命周期转移。事件观察模式复用 Session 的 ChatEvent，用任务监控订阅变化。Repository 可以在明确的本地持久化边界管理记录。P1 预览策略接口使任务类型与展示方式解耦，只有产生多个实际策略后再增加 Factory 等抽象。

优先完成可运行的用户旅程，根据真实业务职责使用面向对象原则。
