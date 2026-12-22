# Galaxy Code Approval、Plan、Build 流程（静态源码分析）

审查基线为 Galaxy Code 2.0.0，Git 提交 `47344ad9096980f50543dabc753f827c2ba9a0d3`。本轮仅阅读现有源码，未运行 Agent、应用或权限测试，以下内容是当前实现的结构和控制流分析。

## 1. 三个功能分别承担的职责

| 功能 | 用户看到的交互 | 主进程中对应的实现 | 当前记录 |
|---|---|---|---|
| Approval | 同意一次、一直允许本会话同类操作、跳过、附拒绝说明 | gate + Session.requestApproval/resolveApproval | approvalId、ToolItem 状态、可选 sessionAllow |
| Plan | 用户选择规划模式，查看 Agent 产生的计划 | ChatManager.runTurn、Native toolsForMode 或 ACP 外部模式设置 | UserItem.mode、计划文件、工具时间线、TodoWrite/ACP plan |
| Build | 用户打开计划，点击 Build，Agent 开始正常执行 | Renderer buildPlan → chats.send → ChatManager.send/runTurn | UserItem.text、可选 UserItem.plan（路径）、后续工具调用 |

Approval 的授权对象是一次具体工具请求或某一类会话操作。Plan 组织本轮的工作步骤。Build 是把已看到的计划发送为正常 Agent 消息。源码中的这三套机制尚未使用统一的方案版本及批准记录。

## 2. 当前操作级 Approval 的调用链

### 2.1 请求形成

普通工具执行通过 [tools/index.ts 的 runTool()](galaxy-code/src/main/tools/index.ts#L282)。完成工具查找和必填字段检查后，根据 tool.present() 生成用户可读的标题、详情等，将 ToolItem 添加到 Session。

tool.approval() 返回可选 GateRequest 的内容。GateRequest 包括 itemId、kind、action、可选 sessionKey/Label、reason 和 fullAccess。必要时工具可定义 beforeApproval() 在 gate 前执行被特意设计为免审批的处理并重新计算审批请求。依据 [tools/types.ts](galaxy-code/src/main/tools/types.ts)、[approval.ts](galaxy-code/src/main/agent/approval.ts#L16)、[runTool:354](galaxy-code/src/main/tools/index.ts#L354)。

### 2.2 gate 的判断顺序

```mermaid
flowchart TD
  REQ[GateRequest] --> F{full?}
  F -->|是| OK[allowed]
  F -->|否| RO{Bash 被判定为项目内读取?}
  RO -->|是| OK
  RO -->|否| AE{accept-edits 且 workspaceEdit 通过?}
  AE -->|是| OK
  AE -->|否| SA{已有对应 sessionAllow?}
  SA -->|是| OK
  SA -->|否| AUTO{auto 模式?}
  AUTO -->|是| R[decideRisk]
  R -->|允许| OK
  R -->|要求审查或模型错误| P[准备操作预览]
  AUTO -->|否| P
  P --> C{Session 活跃?}
  C -->|否| NO[拒绝]
  C -->|是| WAIT[requestApproval 等待用户]
  WAIT -->|同意| OK
  WAIT -->|拒绝或取消| NO
```

依据 [agent/approval.ts:181](galaxy-code/src/main/agent/approval.ts#L181)。Auto 调用 [services/openrouter.ts 的 decideRisk()](galaxy-code/src/main/services/openrouter.ts#L690)，将用户最近需求、当前工作目录、操作类型和参数交给配置的审批模型。依据函数实现，其风险审查返回结果用于 gate 的决策，网络或凭证异常走人工审批。

prepareFilePreview() 可能在用户审批前读取原文件并生成拟议修改 diff。对于 Edit 的补丁使用 previewEditPatch()，该函数调用 planEditPatch() 计算内容。审批预览对应待执行的提案，操作完成后的 ToolMeta.diff 由具体执行代码产生。

### 2.3 审批界面和请求回复

```mermaid
sequenceDiagram
    participant T as Tool Runner / ACP permission
    participant G as Main gate
    participant S as Session
    participant R as Renderer
    participant U as 用户
    T->>G: GateRequest
    G->>S: requestApproval(itemId, request)
    S->>S: 生成 approvalId，更新等待状态
    S-->>R: ChatEvent item / chat awaiting
    R-->>U: ApprovalPrompt
    U->>R: Allow / Allow session / Deny
    R->>S: Preload + IPC chats.approve + manager.approve
    S->>S: resolveApproval，删除等待记录
    S-->>G: ApprovalDecision
    G-->>T: GateResult
    alt Allowed
        T->>T: 继续对应操作
    else Denied
        T->>T: 返回 denied / ACP reject
    end
```

实际各函数文件如下。

1. [session.ts 的 requestApproval()](galaxy-code/src/main/agent/session.ts#L230) 创建 approvalId，更新 ToolItem 为 awaiting，并将 Session 的 Chat 状态设为 awaiting，返回等待用户决定的 Promise。
2. [Session.add/update](galaxy-code/src/main/agent/session.ts#L157) 通过 emit 产生 ChatEvent。[registerIpc.emitChat](galaxy-code/src/main/ipc.ts#L134) 向已准备就绪的应用窗口发送 IPC_CHAT_EVENT。
3. [renderer/store.ts 的 applyChatEvent()](galaxy-code/src/renderer/src/store.ts#L379) 更新聊天与工具状态。[Composer.tsx](galaxy-code/src/renderer/src/components/Composer.tsx#L788) 从 awaiting 且携带 approval 的 ToolItem 中选取当前待审批项。
4. [ApprovalPrompt.tsx 的 respond()](galaxy-code/src/renderer/src/components/ApprovalPrompt.tsx#L31) 调用 window.galaxy.chats.approve(chatId, approval.id, decision, note)，可查看命令、描述及拟议 diff。
5. [preload/index.ts](galaxy-code/src/preload/index.ts#L67) 转成 IPC invoke，[ipc.ts:355](galaxy-code/src/main/ipc.ts#L355) 交给 [ChatManager.approve()](galaxy-code/src/main/agent/manager.ts#L312)。
6. [Session.resolveApproval()](galaxy-code/src/main/agent/session.ts#L271) 查找本次等待记录。allow-session 时将 sessionKey 加入 ChatDoc.engine.sessionAllow。无法在当前 Session 找到时尝试相关子 Agent。resolve 回调清除请求并更新工具状态。
7. gate 获得结果。Native 及 Galaxy Bridge 的 runTool 对 denied 直接返回工具错误，批准后检查 signal 再运行 execute。ACP 显式 permission 请求则返回对端的相应选择。

等待中的请求保存在主进程 Session 内存中。Renderer 中的 responded 集合只负责避免重复展示，按钮的 sending 变量防止重复提交。它们与真正决定工具是否继续的 Promise 不同。

### 2.4 已有权限模式

| PermissionMode | 正常含义及代码特征 |
|---|---|
| ask | 未被免审批规则或会话长期许可放行的操作等待用户 |
| auto | 优先通过 gate 的已有免审规则及风险模型审查，根据结果自动允许或者请求人工审批 |
| accept-edits | 对 workspaceEdit() 确认的 edit/create 自动放行，其他请求继续走 gate |
| full | gate 一开始直接返回 allowed |

[Composer.tsx 的 PERMISSION_MODES](galaxy-code/src/renderer/src/components/Composer.tsx#L67) 展示选项，[store.ts 的 setPermissionMode](galaxy-code/src/renderer/src/store.ts#L825) 发送聊天更新或修改未创建聊天的草稿。[manager.ts](galaxy-code/src/main/agent/manager.ts#L203) 保存 Chat.permissionMode，并在 runTurn 生成 Turn 时取当前值。

PermissionMode 为 ask 与 AgentMode 为 ask 的不同尤其值得注意。前者是工具审批策略，后者是提问/阅读的 Composer 工作方式。Plan 属于 AgentMode，Build 通常清除它。

### 2.5 拒绝、会话授权与停止

| 行为 | 当前源码结果 |
|---|---|
| allow | 当前 pending.resolve 得到 allowed=true，工具继续本次操作 |
| allow-session | 如有 sessionKey 则写入 sessionAllow，然后放行本次操作 |
| deny | pending.resolve 得到 allowed=false，ToolItem 设为 denied，gate 返回拒绝消息 |
| stop | manager.stop() 清除队列、abort 当前 controller、cancelPending() 释放等待中的审批，并更新 Chat 状态 |
| 重启加载 | Store.init() 将非 idle Chat 改为 idle 并清空队列。Store.doc() 标记未完成工具为 Interrupted，清除旧审批 |

来源 [Session.resolveApproval](galaxy-code/src/main/agent/session.ts#L271)、[cancelPending](galaxy-code/src/main/agent/session.ts#L365)、[manager.stop](galaxy-code/src/main/agent/manager.ts#L353)、[store.ts:121](galaxy-code/src/main/store.ts#L121)、[262](galaxy-code/src/main/store.ts#L262)。

普通拒绝会结束当前挂起操作，源码没有针对文件、命令或方案建立持续阻止后续其他操作的拒绝记录。allow-session 则确实存在以字符串保存的持久授权。审批一旦完成，ToolItem 不再保留完整的 ApprovalRequest 元数据。当前数据结构可以展示操作状态，无法直接提供完整不可变的批准档案。

停止函数针对当前运行的主 Agent，源码注释及实际后台处理允许部分子 Agent 和 Event 继续存在。Manager 在 runTurn 的 finally 中处理后台团队、快照、队列与 pendingResumes，事件可能再次触发 runTurn。该设计支持原版多任务工作流，不能由 Chat.status 变为 idle 推断所有文件写入子进程已经终止。实际取消与后台工作完成状态待验证。

## 3. ACP 的显式审批

[engines/acp.ts 的 rpc.onRequest](galaxy-code/src/main/engines/acp.ts#L608) 处理 session/request_permission。

- 对端 toolCall 携带候选 action，Galaxy 用 applyToolCall() 创建或更新本地 ToolItem，并把 kind 映射到工具类别。
- Host 从 options 中选取允许或拒绝候选项。普通权限请求进入 gate，已接受的 Galaxy Bridge 工具在其实际 runTool 处审批。
- gate 的结果被转为 ACP 的 outcome.selected(optionId) 或 outcome.cancelled。显式权限请求获得拒绝时，Session 状态可反映拒绝。
- 直接 fs/read_text_file 与 fs/write_text_file 请求属于其他 method 分支。主进程直接使用 Node FS，没有调用 gate 或读取前一个审批的授权记录。

因此显式审批回答与宿主实际执行文件写入之间的联系，当前依赖 Agent 遵循协议约定和各自工具实现。源码可以确定 Host 的决策返回形式，OpenCode 是否正确遵守某次拒绝、是否还会产生其他文件请求均待实际验证。

## 4. Plan 模式当前如何实现

### 4.1 选择规划模式

[Composer.tsx](galaxy-code/src/renderer/src/components/Composer.tsx#L467) 定义 Plan 的模式标签，用户选择后设置 composerMode，消息提交时将 mode 一并传给 store.send()。SendInput.mode 为可选 AgentMode，[types.ts:855](galaxy-code/src/shared/types.ts#L855)。主进程 manager.runTurn() 根据模型支持情况保留该 mode，并将其记录在 UserItem。

### 4.2 Native Plan

[engines/native.ts:362](galaxy-code/src/main/engines/native.ts#L362) 使用 toolsForMode()。

| 工具类型 | Plan 中的实现 |
|---|---|
| Read、Grep、Glob、List、Lint、Wait、WebSearch、WebFetch | 来自 EXPLORE_TOOLS |
| Edit | artifactOnly(editTool, 'Plan')，只允许当前聊天 artifacts 目录直接下的 Markdown 路径 |
| TodoWrite | 返回 tasks 元数据，维护 UI 中的任务清单 |
| Ask | 向用户提出澄清问题，经 Session.ask() 等待回答 |
| Agent / Message | Agent 经 exploreOnly 包装，仅创建 Explore 类型，Message 负责协作 |

Plan 的任务提示由 [agent/prompt.ts 的 planMode()](galaxy-code/src/main/agent/prompt.ts#L248) 生成。指导 Agent 调研后创建或改写单个 plan.md，包含 name 和 overview 的 front matter，正文包括目标、方案、文件修改细节及风险。其工具层 artifactOnly 实际允许同目录 Markdown 文件，提示词将计划限定为单个 plan.md。

plan.md 的路径为 `~/.galaxy/<chatId>/artifacts/plan.md`，通过 [tools/index.ts:135](galaxy-code/src/main/tools/index.ts#L135) 定义。每次用户修订会更新或重写同一个文件。源码没有要求保存每份内容的独立不可变版本。

关于只读范围，Plan 的工具列表确实限制了普通文件修改工具及 Bash。Lint 会启动项目自身检查程序，系统也可准备工作树、保存记录或产生日志。符号链接与外部工具等路径的真实副作用待验证。

### 4.3 ACP Plan

[acp.ts 的 agentModeFor()](galaxy-code/src/main/engines/acp.ts#L438) 从 Agent 报告的配置项中匹配模式。若发现对应 plan 或 ask，就通过 applyConfig() 请求对端切换。缺失时则将 MODE_NOTES 作为 prompt 指令发送。

ACP 的 session/update 中 plan 类型被转化为 ToolItem.tool='task'，name='plan'，meta.tasks 包含每项状态和完成情况。[acp.ts:560](galaxy-code/src/main/engines/acp.ts#L560)。

ACP 计划进度采用任务清单的数据结构，Native 计划审阅依赖实际产出的 plan.md 及文件变化记录。Galaxy Bridge 的注册并未按 Plan mode 改成 Native 的受限列表，ACP 文件写入分支也没有独立模式检查。真实 OpenCode 在读取配置后怎样约束工具，待验证。

## 5. Build 如何从计划进入执行

```mermaid
sequenceDiagram
    participant A as Native Agent
    participant F as plan.md
    participant S as Session
    participant U as 用户 / Renderer
    participant M as Main ChatManager
    A->>F: artifactOnly Edit 创建或修订
    A->>S: ToolItem 与文件 diff
    S-->>U: ChatEvent / ReviewPlanCard
    U->>F: files.read 查看计划
    U->>U: BuildButton 点击
    U->>F: buildPlan 再读取当前保存文本
    U->>U: 清除 composer mode / 组装计划正文
    U->>M: chats.send(text, plan path)
    M->>M: 运行中排队或新建 turn
    M->>A: runEngine（mode 可缺省）
    A->>S: 继续产生工具调用和审批
```

### 5.1 计划的展示

[manager.ts 的 runTurn() finally](galaxy-code/src/main/agent/manager.ts#L751) 在成功且未被打断的 Plan 轮结束后检查当前聊天的 plan.md，文件更新时间符合时创建 Present ToolItem 并将标题设为 Created Plan 或 Updated Plan。

[PlanReview.tsx 的 ReviewPlanCard()](galaxy-code/src/renderer/src/components/PlanReview.tsx#L52) 从 items 尾部查找最近一次 done 的 edit/create，其 diff.path 匹配 plan.md。若在其后看到带 plan 字段的用户消息，计划卡会隐藏。随后读取当前计划文件的 name/overview。SidePanel 计划编辑页有 dirty 提示并禁用 Build 指针交互，以便用户先保存显示的计划。

### 5.2 执行入口

[PlanReview.tsx 的 BuildButton()](galaxy-code/src/renderer/src/components/PlanReview.tsx#L12) 调用 [renderer/lib/plan.ts 的 buildPlan()](galaxy-code/src/renderer/src/lib/plan.ts#L14)。

实际逻辑是：

1. 调用 files.read(path) 读取当前保存的计划文件。
2. 检查类型为 text 且内容非空。
3. planInfo() 解析 front matter，获得 body。
4. 清除 Composer 的模式，构造携带正文的正常聊天请求。
5. 调用 state.send()，参数中添加 plan 文件路径，mode 为 undefined。
6. store.send() 将 SendInput 通过 Preload/IPC 交给 ChatManager.send()。

[manager.ts:368](galaxy-code/src/main/agent/manager.ts#L368) 的 send() 检查会话、文本和附件。若已运行则保存 QueuedMessage，否则调用 runTurn()。plan 作为 extra.plan 进入后者，并记录在 UserItem.plan。runTurn 使用 text 组装给引擎的 Turn，检查模型、工作树、快照等，然后 runEngine。现有工具权限仍由各调用入口负责。

### 5.3 方案版本与审批记录当前含义

| 问题 | 当前源码 |
|---|---|
| 计划文本来自哪里 | Build 点击时重新读取的 plan.md 当前内容，并提取 Markdown 正文 |
| 审阅、执行之间有内容锁定吗 | BuildButton 有 busy 防重复，计划编辑页有 dirty UI 控制。主进程未记录审阅时的内容摘要并校验 |
| 方案修订如何保存 | 同一文件修改，可有历史聊天和 diff，但没有独立 proposalVersion 记录 |
| Build 是否创建 ApprovalRecord | SendInput/UserItem 仅有 plan?: string，未创建方案级记录 |
| 启动前是否检查批准版本 | manager.send/runTurn 中没有 proposalId/version/hash/approvedAt 校验 |
| 排队与继续 | QueuedMessage 保存 text、mode、plan，runTurn finally 可处理队列。事件恢复也可重新调用 runTurn。未绑定方案版本授权 |
| 文件快照的 hash | snapshot() 用 SHA-1 记录磁盘内容并用于文件恢复，没有将该 hash 与用户批准 Plan 建立关系 |

依据 [shared/types.ts:498](galaxy-code/src/shared/types.ts#L498)、[710](galaxy-code/src/shared/types.ts#L710)、[855](galaxy-code/src/shared/types.ts#L855)、[manager.ts:368](galaxy-code/src/main/agent/manager.ts#L368)、[657](galaxy-code/src/main/agent/manager.ts#L657)、[773](galaxy-code/src/main/agent/manager.ts#L773)、[services/checkpoints.ts:58](galaxy-code/src/main/services/checkpoints.ts#L58)。

当前交互能够记录用户点击 Build 所产生的消息，且已有操作级审批继续适用。它没有主进程强制的方案版本批准关系、内容哈希绑定或旧版本撤销机制。因此从静态代码无法推导出某个执行任务一定对应用户审阅过的具体版本。

## 6. 验证范围与可复用接口

现有 Session.requestApproval、gate、ApprovalPrompt、PlanReview、buildPlan、ChatManager.send/runTurn 和 ChatEvent 可以为后续权限与方案设计提供集成点。本轮仅标明位置及当前行为，未提出或实施代码改造。

后续需要验证的事项包括实际拒绝后的磁盘内容、之后不同入口的独立权限判断、真实 OpenCode Plan 和审批行为、Plan 内容在审阅与执行之间变更的处理、队列及取消的最终效果。这些属于运行验证，当前无本轮结果。

配套文档：

- [FILE_OPERATION_ARCHITECTURE.md](FILE_OPERATION_ARCHITECTURE.md)
- [RUNTIME_PERMISSION_COMPARISON.md](RUNTIME_PERMISSION_COMPARISON.md)
