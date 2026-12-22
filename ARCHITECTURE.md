# OmniHarness · 第一轮架构审查

审查日期 2026-12-22。依据 [PROJECT_BRIEF.md](PROJECT_BRIEF.md) 第 12 节执行。本轮处于源码发现与技术验证阶段。

## 1. 总体判断

Galaxy Code 2.0.0 已具备 OmniHarness 所需的 IDE、Agent 运行、计划预览、工具审批、时间线、文件快照和上下文传递基础。建议沿用其 Electron + TypeScript 架构，将主要开发工作放在用户意图确认、方案版本控制、执行关联和项目级知识管理上。

实际源码比项目简报引用的描述更进一步，已经有跨 Provider 切换及对话交接。与此同时，方案级审批仍缺少执行前的强制校验，外部 ACP Agent 的文件写入也存在可绕过审批的路径。这两个问题是 P0 的实现前提。

审查基线为 Galaxy Code 主分支提交 `47344ad9096980f50543dabc753f827c2ba9a0d3`，提交日期 2026-12-16。[上游固定版本](https://github.com/galaxysj/galaxy-code/tree/47344ad9096980f50543dabc753f827c2ba9a0d3)

## 2. 工作区与开发环境

| 项目 | 检查结果 |
|---|---|
| OmniHarness 根目录 | 独立 Git 仓库，main 尚无提交，未设置 remote |
| 原有文件 | PROJECT_BRIEF.md、README.md（空）、Python pyproject.toml、.python-version、src/omniharness/__init__.py、.gitignore |
| 上游克隆目录 | [galaxy-code/](galaxy-code/)，克隆前确认该目录不存在，独立 Git 历史和 origin 保留 |
| 系统 | macOS 27.3，Apple Silicon arm64，审查时可用磁盘空间约 348 GiB |
| Git | 2.50.1，已配置用户名和邮箱 |
| Node.js / npm | 24.15.0 / 11.12.1，满足上游 Node.js >=22.12 要求 |
| Python / uv | 3.13.13 / 0.12.5 |
| 其他工具 | Apple Clang 21，Xcode Command Line Tools、swiftc、rg |
| Agent CLI | Codex 0.179.0、OpenCode 1.18.18、Antigravity CLI 1.5.32 已存在，通过版本命令确认 |
| 未找到 | claude、pnpm、yarn、bun、pwsh、Python pytest |
| 依赖安装 | 在 galaxy-code/ 执行 npm ci，712 个包安装成功，使用上游 package-lock.json |

原 Python 脚手架暂时保留。它来自初始工作区，目前无需作为后端运行。上游源码目录独立存在，后续要决定如何纳入 OmniHarness 的自身 Git 历史，避免根仓库误将嵌套 Git 仓库作为普通目录提交。

## 3. 上游实际技术栈

| 技术 | 已锁定实际版本 | 用通俗语言说明 |
|---|---|---|
| Electron | 41.10.7 | 将网页界面包装成本地桌面应用，并提供访问文件、终端等操作系统能力的进程 |
| TypeScript | 5.9.3 | 声明数据结构与类型的 JavaScript，可提前检查很多接口调用错误 |
| React / Zustand | 19.3.0 / 5.0.15 | React 绘制界面，Zustand 管理界面状态，例如会话、正在执行的任务 |
| electron-vite / Vite | 5.0.0 / 7.3.7 | 负责开发和编译应用 |
| Monaco / xterm.js | 0.52.2 / 6.0.0 | 现成的代码编辑器、终端界面 |
| node-pty | 1.1.0 | 连接真实系统终端 |
| @galaxysj/v4a / diff | 0.1.0 / 8.0.4 | 应用文件补丁、计算并展示变更 |
| MCP SDK / Claude Agent SDK | 1.32.1 / 0.3.296 | MCP 是 Agent 调用外部工具的接口规范，Claude SDK 接入 Claude Agent |
| Vitest | 3.2.7 | 自动运行程序测试 |
| Zod | 4.6.5 | 验证输入的数据结构 |
| 本地存储 | JSON + 文件系统 | 项目、聊天、设置与快照直接保存在本机 |

来源为 [package.json](galaxy-code/package.json) 和 [package-lock.json](galaxy-code/package-lock.json)。macOS 的安装包脚本已配置 Electron Builder，应用 ID、签名及发布策略留待后续产品化阶段处理。

## 4. 原版运行结构

```mermaid
flowchart TD
  U[用户] --> R[React 界面 Agent Chat / Monaco / Terminal]
  R --> P[Preload 类型化 IPC 桥]
  P --> I[Electron Main IPC]
  I --> M[ChatManager]
  M --> S[Session / Turn]
  M --> N[Native Engine]
  M --> C[Claude Engine]
  M --> A[ACP Engine]
  N --> T[Galaxy Tool Runner / 审批 gate]
  C --> T
  A --> T
  A --> E[ACP 外部进程自身工具]
  T --> F[本地文件 / Git / 终端]
  E --> F
  S --> D[ChatDoc JSON / 文件快照]
  S --> I
  I --> P
  P --> R
```

Electron 的 Main 进程负责执行有权限的操作，Renderer 负责用户看见的界面。IPC 是两个进程之间传递消息的机制。Preload 暴露 `window.galaxy` 中定义好的接口，让界面请求主进程完成工作。源代码中的 Electron 窗口启用 contextIsolation、关闭 nodeIntegration，但 sandbox 为 false，主进程仍是需要重点保护的边界。

| 目录或文件 | 实际职责 |
|---|---|
| [src/main/index.ts](galaxy-code/src/main/index.ts) | 启动桌面窗口、菜单、初始化存储与 IPC、退出清理 |
| [src/main/ipc.ts](galaxy-code/src/main/ipc.ts) | 注册 chats.send、chats.approve、文件、Git、终端等主进程接口，并广播事件 |
| [src/preload/index.ts](galaxy-code/src/preload/index.ts) | 使用 contextBridge 暴露安全调用桥和事件订阅 |
| [src/shared/api.ts](galaxy-code/src/shared/api.ts)、[types.ts](galaxy-code/src/shared/types.ts) | 定义跨进程接口、Chat、Item、FileDiff、ChatEvent、ApprovalRequest |
| [src/main/agent/manager.ts](galaxy-code/src/main/agent/manager.ts) | 单个聊天的创建、发送、Runtime 分派、停止、排队、快照、交接 |
| [src/main/agent/session.ts](galaxy-code/src/main/agent/session.ts) | 活跃会话对象，追加或更新工具记录、审批等待、流式输出、状态 |
| [src/main/agent/team.ts](galaxy-code/src/main/agent/team.ts) | 子 Agent 执行和协作 |
| [src/main/engines/](galaxy-code/src/main/engines/) | native、claude、acp、codex 适配实现及双向 JSON-RPC |
| [src/main/tools/](galaxy-code/src/main/tools/) | Read、Edit、Bash、Memory、任务、浏览器等工具的执行实现 |
| [src/main/services/](galaxy-code/src/main/services/) | Git、快照、文件、终端、模型、记忆、MCP、浏览器等基础服务 |
| [src/renderer/src/store.ts](galaxy-code/src/renderer/src/store.ts) | Zustand 状态，接收聊天事件、更新界面 |
| [src/renderer/src/components/](galaxy-code/src/renderer/src/components/) | CodeEditor、Composer、ProjectFiles、PlanReview、ApprovalPrompt、Timeline、DiffView 等现有界面 |

## 5. Runtime 的真实调用关系

Runtime 可以理解为执行任务的 Agent 工作方式，包括如何和模型通信、调用工具、等待用户、恢复会话。Galaxy Code 已把主要运行方式汇合至 `Session` 和 `Turn`，但目前通过 `ChatManager.runEngine()` 条件分派，没有单独统一的 Runtime 接口类。

| Runtime | 实际入口 | 权限与事件 | 会话续接 |
|---|---|---|---|
| Galaxy 内置 | `runNative(session, turn)` | Galaxy 自己的工具与 gate，模型流式输出、工具预览和结果 | 本地 ChatDoc.engine.history |
| Codex 选项 | 同一个 `runNative`，使用 ChatGPT 订阅模型前缀 | Galaxy 工具，正常执行入口没有调用 `runCodex` | Native history |
| Claude | `runClaude` / Anthropic SDK | SDK 的流式消息、canUseTool 回调和部分 Galaxy MCP 工具 | claudeSessionId、resume 与 fork |
| ACP 外部 Agent | `runAcp(account, session, turn)` | 子进程基于标准输入输出 JSON-RPC，接收 session/update、session/request_permission | session/new、支持时 session/load，失败则创建新会话 |
| Codex app-server 实现 | `engines/codex.ts` 仍有完整函数 | 源码具备 thread/turn/item、审批等协议处理 | codexThreadId，但当前主路由未启用 runCodex |

Codex 正常入口与 README 中的连接方式存在差异。验证依据为 [manager.ts:566](galaxy-code/src/main/agent/manager.ts#L566)、[native.ts:345](galaxy-code/src/main/engines/native.ts#L345)、[codex.ts:223](galaxy-code/src/main/engines/codex.ts#L223) 以及对全仓 `runCodex(` 的引用检索。不能仅因源码出现了 Codex app-server 引擎，就认定它在当前版本可被正常使用。

ACP 的配置注册表位于 [src/shared/acp-registry.ts](galaxy-code/src/shared/acp-registry.ts)，预设 OpenCode、Cursor、Grok、Antigravity，并支持自定义 Agent 与公共 Registry。ACP 是一种让 IDE 与外部 Agent 通话的协议，区别于让 Agent 调用工具的 MCP。Galaxy 以 JSON-RPC 自己实现 ACP 客户端，外部 Agent 由子进程启动。

已对真实 OpenCode 1.18.18 运行 `initialize` 和 `session/new`，均成功（ACP protocolVersion 1）。OpenCode 报告 loadSession、HTTP/SSE MCP、图片/嵌入上下文，以及 close/fork/list/resume 会话能力，并提供 model/mode 配置。后续需要逐项确认 Galaxy 实际调用以及真实 Agent 的执行行为。当前 Galaxy 宣告 terminal:false，没有实现 ACP terminal/* 请求。

## 6. 四项重点能力审查

### 6.1 执行事件和实时观察

`Session.add/update/append` 把 Agent 活动变为统一 `ChatEvent`，包括 chat、item、delta、items-reset、chat-removed。ToolItem 记录工具种类、原始输入、状态、结果、错误、diff、退出码、时间以及子 Agent 的 parentId。文本/输出增量每 32ms 合并广播。

原版 Timeline、ApprovalPrompt、DiffView 已使用这些记录。原版事件会更新同一条 timeline item，并可能重置或删除记录，因此还需要给 OmniHarness 的执行审计增加稳定的 `taskId`、`proposalId`、`proposalVersion`、`turnId`、Runtime 标识和事件序号。工具调用提供的 diff 可能是申请时的预览，也可能是执行后的结果，显示时要明确阶段。

实际测试使用已克隆的 Session、ChatManager、Native 工具执行器，检测到工具申请、拒绝、完成以及 delta。ACP 的模拟外部进程也成功通过真正的 JSON-RPC 映射 plan、tool 和流式文本事件。

源码入口 [session.ts:157](galaxy-code/src/main/agent/session.ts#L157)、[types.ts:739](galaxy-code/src/shared/types.ts#L739)、[ipc.ts:134](galaxy-code/src/main/ipc.ts#L134)、[renderer/store.ts:379](galaxy-code/src/renderer/src/store.ts#L379)。

### 6.2 审批与意图版本

Galaxy 已有 Ask、Auto、Accept edits、Full access 四种权限模式。Native 工具 runTool 调用 gate，需人工审批时 Session.requestApproval 挂起执行，用户通过 chats.approve 允许、拒绝或允许全会话同类权限。Auto 会向配置的审批模型请求判断，凭证缺失或模型调用失败时回到人工确认。Accept edits 对满足工作区路径检查的编辑直接放行，Full access 直接返回允许，全会话授权也能放行。

实际测试证明 native Ask 模式的普通 Edit 请求在同意前没有写文件，拒绝后不创建文件，同意后成功写入。Native Plan 工具限制项目文件编辑，测试中企图写入项目的 Edit 被拒绝。计划文件一般写入 `~/.galaxy/<chatId>/artifacts/plan.md`。现有 PlanReview/Build 按钮读取当前文件正文并向聊天发送消息，计划修订会重写同一文件。

但存在三类重要缺口。

- `SendInput.plan` 仅是可选路径，主进程没有验证最新已批准版本。探针提供不存在的计划路径，Native 仍进入执行并产生操作审批，随后允许时写入真实文件。
- ACP 的 `session/request_permission` 可进入 gate，候选 Agent 可能自行执行工具。更关键的是 `fs/write_text_file` 直接 resolvePath、mkdir、writeFile。`fs/read_text_file` 也直接读取。测试在 ACP Plan 模式拒绝一个显式审批请求后，模拟 Agent 继续调用 fs/write_text_file，实际落盘成功，时间线没有该调用的 diff。
- 在 ACP Plan/Ask 中，如果 Agent 不提供匹配模式，就靠提示词。桥接注册为 ALL_TOOLS。原版 Claude SDK 使用独立工具限制和回调，真实 SDK 下仍需测试全部路径。后台进程、子 Agent、MCP 外部工具可在不同权限边界运行。

因此计划审批和操作审批必须分别记录，且方案授权校验要位于主进程。可直接控制的写入先检查权限与版本，再执行。对只能观察的外部操作明确标记限制。

源码入口 [approval.ts:181](galaxy-code/src/main/agent/approval.ts#L181)、[tools/index.ts:145](galaxy-code/src/main/tools/index.ts#L145)、[tools/index.ts:354](galaxy-code/src/main/tools/index.ts#L354)、[engines/acp.ts:608](galaxy-code/src/main/engines/acp.ts#L608)、[engines/acp.ts:651](galaxy-code/src/main/engines/acp.ts#L651)、[renderer/lib/plan.ts](galaxy-code/src/renderer/src/lib/plan.ts)、[PlanReview.tsx](galaxy-code/src/renderer/src/components/PlanReview.tsx)。

### 6.3 文件修改检测

现有机制有两种。

1. 内置 Edit 通过补丁计算实际 FileDiff，Claude 和 ACP 将各自提供的文件差异填入 ToolMeta。原版 Git review 可计算工作区差异。
2. 每轮用户消息前后，ChatManager.checkpoint调用 snapshot，保存文件内容摘要与内容快照。changedFiles 比较两个快照，原有用途是回退或重做。

探针在非 Git 临时项目实际新增、编辑、删除文件，changedFiles 正确返回三种路径。外部 ACP 直接写入没有产生工具 diff，但轮末快照检测到了该文件。创建后立即删除的临时文件、build 中的文件未被快照记录。当前快照跳过 .git、node_modules、dist、build、虚拟环境等目录，不跟随符号链接，单文件大于 5 MiB 跳过，总文件数大于 40,000 返回 null。同一 size/mtime 复用旧 hash，可能遗漏时间戳被保留的内容修改。没有找到全工作区持续文件监听实现。文件快照只描述差异，无法单独判定操作者。

建议先利用工具 diff + 轮末快照变化，再为运行中增加工作区监听与补偿扫描。文件监听发生在写入后，只有拦截写入/命令的权限接口或外部 Agent 强制隔离才能提前阻止修改。

来源 [services/checkpoints.ts](galaxy-code/src/main/services/checkpoints.ts)、[tools/fs.ts:304](galaxy-code/src/main/tools/fs.ts#L304)、[tools/shell.ts](galaxy-code/src/main/tools/shell.ts)、[services/review.ts](galaxy-code/src/main/services/review.ts)。

### 6.4 恢复、取消与交接

现有 ChatManager.stop 会 abort 主 Agent、取消待审批、清除队列，但源码明确允许运行中的子 Agent 和已经注册的事件留存，部分事件可再次触发运行。对被拒绝/替换的方案，必须额外使旧的授权、排队消息、Event、后台子 Agent 和工具回调失效。当前没有方案版本字段覆盖所有这些路径。

实际源码支持同一 Chat 换 Provider，状态为 running/awaiting 时禁止切换。空闲时 switchHarness 清除旧引擎 Session ID 和历史、设置 engine.replay.from，下一轮 handoffTranscript 将会话、工具结果和文件 diff 传给新 Agent。探针验证从 Native 切换到模拟 ACP 时，接收方确实收到原始目标和修改路径。交接文本最长约 80,000 字符，较早历史可截断。会话级允许列表仍保存在 EngineState，需要审查切换与授权继承。

另有 side chat、fork、native compact 和文件回退。store.init/doc 在重启时把未完成聊天设回 idle、清掉队列，将仍运行的工具标为 Interrupted。这提供了恢复基础，但没有持久化的业务任务恢复状态及可靠的旧方案撤销。

来源 [manager.ts:214](galaxy-code/src/main/agent/manager.ts#L214)、[manager.ts:353](galaxy-code/src/main/agent/manager.ts#L353)、[manager.ts:657](galaxy-code/src/main/agent/manager.ts#L657)、[manager.ts:825](galaxy-code/src/main/agent/manager.ts#L825)、[store.ts:121](galaxy-code/src/main/store.ts#L121)。

## 7. 项目记忆与持久化

上游 [store.ts](galaxy-code/src/main/store.ts) 保存 settings.json、projects.json、chats.json 和各 chat 独立 JSON，其中 ChatDoc 包含 items 和 EngineState。通过原子 rename 方式写 JSON，并在退出同步刷新。需注意同时写入、崩溃恢复、独立任务记录与对话恢复之间的一致性。凭证使用 Electron safeStorage，系统能力不可用时源码回退为明文，需要检查分发环境。

原版 Memory 工具支持在 Markdown 主题中 add/replace/remove/rewrite，但 memoryPath 忽略 projectPath，所有工程共享 `~/.galaxy/MEMORY.md`。gatherContext 会读取该文件并注入上下文（最多约 16,000 字符）。共享项目记忆应接入 gatherContext，按 projectId 严格隔离，增加来源、核验状态、有效性记录和选择性检索。用户协作偏好适合独立的全局设置。来源 [memory.ts](galaxy-code/src/main/services/memory.ts) 与 [prompt.ts](galaxy-code/src/main/agent/prompt.ts)。

## 8. 实际验证清单

| 检查范围 | 结果 |
|---|---|
| 原版 npm ci | 通过 |
| 原版 npm test | 4 个测试文件，21/21 通过，内容主要为路径、模型目录、提示片段等，Agent 执行链覆盖不足 |
| 原版 npm run typecheck | 通过 |
| 原版 npm run build | 三部分编译通过，首次 Swift 辅助程序因默认缓存路径权限失败，随后用 /tmp 中的 Swift module cache 编译成功 |
| macOS 桌面启动 | 已用真实 Electron、隔离临时配置和假项目启动并退出，界面正常载入 |
| 项目/文件/Git | 真实 UI IPC 检查通过，项目注册、文件读取、目录列表、文件写入、Git 状态和 Diff 正常，bootstrap 返回 87 个模型记录 |
| Native Plan 限制 | 源码探针通过，项目内 Edit 被拒 |
| Native 人工权限 | 拒绝不落盘、批准落盘，工具状态、实际 diff、delta、轮末快照均检查通过 |
| 旧方案/任意计划路径 | 已复现缺口，未经过结构化方案审批也能启动一个 turn，当前无方案版本撤销机制 |
| 文件监控 | 真实新增、编辑、删除检测通过，证明被排除目录和瞬态文件并未记录 |
| Native → ACP | 模拟 ACP 进程接收真实 manager 构建的 handoff 内容与工具、plan、文本事件，测试通过 |
| ACP 写入绕过 | 已复现，拒绝显式 permission 后，直接 fs/write_text_file 仍可写入，轮末快照检测到变化 |
| 真实 OpenCode ACP | initialize + session/new 握手通过 |
| 外部真实模型执行/取消/工具审批 | 待验证，未发送真实模型请求、未使用个人账号凭证，亦未测试所有 provider 的恢复 |
| 原版 UI 全面操作 | 本轮验证启动和文件/Git IPC，Monaco 交互、PTY、浏览器、Claude 与打包安装仍要做针对性回归 |

4 项源码探针全部通过，其中两个专门断言并复现原版的安全边界缺口。探针使用模拟模型响应与 ACP 对端，实际调用项目的运行管理、工具、审批和快照函数，模型网络请求、个人 Memory 以及外部 MCP 服务隔离。见 [audit/README.md](audit/README.md)。没有修改上游已跟踪源码。

## 9. 建议目标架构

在现有基础上增加一个协作层并复用 Main、Renderer、IPC 与存储。

```mermaid
flowchart TD
  U[用户] --> CHAT[现有 Agent Chat]
  CHAT --> ALIGN[意图分析与方案讨论]
  ALIGN --> PROPOSAL[Proposal v1 / v2 / ...]
  PROPOSAL --> APPROVAL[用户确认指定版本]
  APPROVAL --> TASK[ExecutionTask]
  TASK --> GATE[主进程授权校验]
  GATE --> M[已有 ChatManager 和 Runtime]
  M --> EVENTS[现有 ChatEvent 与文件变化]
  EVENTS --> OBS[任务状态 / 偏离检测 / 验证记录]
  OBS --> CTX[上下文组装]
  CTX --> MEM[项目记忆与任务交接]
  MEM --> ALIGN
  MEM --> M
```

计划修改、文件变更、测试确认、交接均使用已有聊天与 Agent 数据模型进行关联。详见 [INTEGRATION_PLAN.md](INTEGRATION_PLAN.md)、[TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)。
