# Galaxy Code 文件操作架构（静态源码分析）

审查基线为本地 Galaxy Code 2.0.0，Git 提交 `47344ad9096980f50543dabc753f827c2ba9a0d3`。源码位于 [galaxy-code/src](galaxy-code/src/)。

本轮分析仅依据该版本源码，范围包含 Galaxy 内置 Agent、OpenCode ACP 客户端、主进程和界面的通信、文件服务、Terminal、Git 及文件恢复。本轮没有运行应用、Agent 或权限测试，也没有修改 Galaxy Code 源码。以下涉及执行的描述均指程序代码规定的调用关系。

## 1. 总体调用关系

```mermaid
flowchart TD
  U[用户] --> R[React Renderer / Zustand]
  R --> P[Preload window.galaxy]
  P --> I[Main registerIpc]
  I --> M[ChatManager]
  M --> N[runNative]
  M --> A[runAcp]
  N --> T[runTool]
  A --> X[RpcProcess / 外部 Agent]
  X -->|MCP Galaxy 工具| B[Bridge]
  B --> T
  X -->|协议权限请求| G[gate]
  X -->|协议 fs 请求| F[fs readFile / writeFile]
  X -->|自身工具| Q[外部进程的文件系统及命令]
  T -->|需要审批| G
  G --> S[Session.requestApproval]
  S --> I
  T -->|允许或无需审批| E[ToolDef.execute]
  E --> F
  E --> SH[Shell / Git / 子进程]
  I --> PF[projectFiles / editor]
  PF --> F
  I --> PTY[Terminals]
  PTY --> SH
  I --> GR[Git / review / worktree]
  GR --> SH
  M --> CP[checkpoints]
  CP --> F
```

最关键的区别在于执行者的位置。内置 Agent 的模型返回工具调用，Galaxy 主进程决定如何调用本机接口。ACP Agent 是独立运行的外部程序，它既可以委托 Galaxy 工具或文件接口，也可能使用自身的文件操作实现。界面中的手动操作另有直接的主进程服务入口。

## 2. Electron 进程与工作区

### 2.1 进程边界

| 层 | 实际职责和源码 |
|---|---|
| Renderer | React 组件提供聊天、文件树、编辑器、Terminal、Git 视图。Zustand 中的 `send` 通过 window.galaxy 发送请求。[store.ts:831](galaxy-code/src/renderer/src/store.ts#L831) |
| Preload | `call(path)` 将类型化方法包装成 `ipcRenderer.invoke(IPC_INVOKE, path, args)`。`contextBridge.exposeInMainWorld('galaxy', api)` 暴露 API。[preload/index.ts:9](galaxy-code/src/preload/index.ts#L9)、[161](galaxy-code/src/preload/index.ts#L161) |
| Main | `registerIpc` 创建 handler 表。`ipcMain.handle` 校验请求来自已登记的 BrowserWindow 的 webContents，查找 handler 并执行。[ipc.ts:503](galaxy-code/src/main/ipc.ts#L503) |
| 数据契约 | `GalaxyApi` 描述 files、terminal、chats、review 等接口。事件通道为 galaxy:invoke、galaxy:chat-event、galaxy:ui-event。[shared/api.ts](galaxy-code/src/shared/api.ts)、[283](galaxy-code/src/shared/api.ts#L283) |

[src/main/index.ts](galaxy-code/src/main/index.ts#L66) 的窗口设置包含 contextIsolation: true、nodeIntegration: false、sandbox: false。窗口限制页面导航和新窗口，并将外部 HTTP(S) 链接交给系统浏览器。该机制形成界面与主进程的通信边界，IPC 请求仍由具体 handler 负责业务校验。当前公共 IPC 分派点没有统一的 Agent 文件权限判断。

### 2.2 工作目录的确定

[src/main/agent/session.ts](galaxy-code/src/main/agent/session.ts#L106) 中 `Session.cwd()` 按以下顺序选择 Agent 工作目录。

1. 当前 Chat 的 worktree.path（Git 独立工作树）。
2. store 中 projectId 对应的 Project.path。
3. 无项目时使用 Documents/Galaxy/Chats 下属于该聊天的临时工作目录，必要时创建它。

用户文件树另有 [projectFiles.ts 的 projectRoot()](galaxy-code/src/main/services/projectFiles.ts#L8)，根据 projectId 与 chatId 选择工作树或项目根，并使用 realpath 得到实际路径。

[src/main/util.ts](galaxy-code/src/main/util.ts#L19) 的 expandHome 与 resolvePath 将波浪号、相对路径或绝对路径转换成目标路径。本函数负责路径解析，没有执行工作区授权判断。

工作目录、目标路径、实际文件系统权限是三个不同概念。指定 cwd 可以确定相对路径的起点，操作能否访问其他位置需要看具体调用链。

## 3. Galaxy 内置 Agent 的文件架构

### 3.1 Agent 的调用入口

`ChatManager.send()` 接收 SendInput，必要时放入队列，然后执行 `runTurn()`。`runEngine()` 按模型订阅分派，Default 走 `runNative()`。在此基线中 Codex 订阅也走 Native，引入不同模型不自动产生不同的工具权限机制。依据 [manager.ts:368](galaxy-code/src/main/agent/manager.ts#L368)、[566](galaxy-code/src/main/agent/manager.ts#L566)。

`runNative()` 调用 gatherContext，准备 ToolEnv（session、cwd、signal、permissionMode、skills），按 turn.mode、子 Agent 类型选择工具集合。通常主 Agent 使用 ALL_TOOLS 和已配置的 MCP 工具。模型只接收这些工具的结构化定义和对话上下文。依据 [native.ts:345](galaxy-code/src/main/engines/native.ts#L345)。

`loop()` 调用 streamChat，解析模型返回的工具名称及参数，再调用 `runTool()`。工具结果附加到模型历史，继续下一步推理。依据 [native.ts:220](galaxy-code/src/main/engines/native.ts#L220)、[286](galaxy-code/src/main/engines/native.ts#L286)。

### 3.2 工具执行入口

[src/main/tools/types.ts](galaxy-code/src/main/tools/types.ts) 定义 ToolDef，包含 present、可选 approval、可选 beforeApproval 和 execute。实际调度者是 [tools/index.ts 的 runTool()](galaxy-code/src/main/tools/index.ts#L282)。

```mermaid
flowchart TD
  C[模型返回工具名称和参数] --> T[runTool 查找已选工具集合]
  T --> V[必填参数检查 / 创建 ToolItem]
  V --> P[tool.approval]
  P --> B{是否有审批及 beforeApproval}
  B -->|有| H[beforeApproval 预处理后重算审批]
  B -->|无| D{需要 gate?}
  H --> D
  D -->|是| G[gate]
  G -->|拒绝| R[denied / 返回工具错误]
  G -->|允许| A[检查 AbortSignal]
  A --> E[tool.execute]
  D -->|无需审批| E
  E --> F[文件服务 / 系统调用]
  F --> U[ToolItem 更新结果和 diff]
```

对于普通需要审批的工具，runTool 在 gate 返回拒绝时直接返回 denied，不调用后续 execute。两个例外需要分别理解。工具可不给出审批请求，或者在 beforeApproval 中执行明确设计为免审批的部分。例如 Edit 会预先完成混合补丁中符合规则的 artifact 写入，再审批剩余内容。

### 3.3 直接文件操作

| 工具（ToolDef） | 参数、执行与权限路径 | 结果 |
|---|---|---|
| Read（readTool） | approval 调用 outsideReadApproval。execute 解析路径并用 stat、open/read 或 readFile 读取 | 文本或图像。[fs.ts:45](galaxy-code/src/main/tools/fs.ts#L45) |
| Grep（grepTool） | outsideReadApproval 判定显式路径。execute 通过 runRg 启动 bundled ripgrep | 搜索结果，长结果可写入应用临时目录。[fs.ts:121](galaxy-code/src/main/tools/fs.ts#L121) |
| Glob（globTool） | 同类路径审批，execute 运行 ripgrep 文件搜索 | 路径列表。[fs.ts:184](galaxy-code/src/main/tools/fs.ts#L184) |
| List（listTool） | 同类路径审批，execute 使用 stat/readdir | 目录内容。[fs.ts:219](galaxy-code/src/main/tools/fs.ts#L219) |
| Edit（editTool） | approval 解析补丁、统计源和移动目标路径。普通补丁交给 gate。execute 计算 proposed diff，再调用 applyEditPatch | 新建、更新、删除或移动文件，回传 diff。[fs.ts:303](galaxy-code/src/main/tools/fs.ts#L303) |
| Delete（deleteTool） | approval 提交路径列表。execute 逐个 stat、readFile、rm，拒绝目录 | 删除文件，提供 deleted diff。[fs.ts:410](galaxy-code/src/main/tools/fs.ts#L410) |
| EditNotebook（notebookTool） | approval 对工作目录字符串前缀内的路径直接返回 null，其他路径进入 gate。execute 读取 JSON、修改单元格、writeFile | Notebook 更新及 diff。[fs.ts:446](galaxy-code/src/main/tools/fs.ts#L446) |
| ImageGeneration（imageGenerationTool） | approval 请求图像生成授权，execute 可读取参考图像并 mkdir/writeFile 至指定路径或项目 generated-images | 图像文件和路径。审批 action 主要描述生成操作，未包含目标路径或参考图路径。[tools/galaxy.ts:710](galaxy-code/src/main/tools/galaxy.ts#L710) |
| Memory（memoryTool） | 无独立 approval。execute 调用 services/memory.ts 的 updateMemory，写全局 ~/.galaxy/MEMORY.md | 全局知识文件变化和 diff。[tools/galaxy.ts:665](galaxy-code/src/main/tools/galaxy.ts#L665)、[memory.ts](galaxy-code/src/main/services/memory.ts) |

Edit 的实际写盘逻辑位于 [tools/patch.ts](galaxy-code/src/main/tools/patch.ts)。

- parseEditPatch 使用 @galaxysj/v4a 解析补丁，patchFiles 确定所有涉及的源和目的路径。
- planEditPatch 加载原内容并计算目标内容，不写入。
- previewEditPatch 生成准备阶段的 diff。
- applyEditPatch 重新计算、检查 signal.throwIfAborted()，先 mkdir/writeFile，再 unlink 删除旧路径，并返回实际调用所计算的变化。

该文件的 patchPath 仅负责解析路径，文件授权依赖上层。applyEditPatch 在首次写入前完成补丁预检，但多文件写入没有整个事务回滚机制，后续 I/O 失败后的实际状态待验证。

### 3.4 Artifact 特殊路径

Edit 的 isFreeArtifact() 依据 artifactName、扩展名和 ~/.galaxy 路径前缀识别可免审批的 Markdown/HTML 文件。beforeApproval() 调用 splitArtifactPatch()，若补丁同时包含 artifact 和其他文件，先执行前者，然后把剩余补丁提交审批。依据 [fs.ts:271](galaxy-code/src/main/tools/fs.ts#L271)、[334](galaxy-code/src/main/tools/fs.ts#L334)、[355](galaxy-code/src/main/tools/fs.ts#L355)。

Ask/Plan 中 artifactOnly() 进一步限制 Edit 的所有目标须为当前聊天 artifacts 目录直接下的 Markdown 文件，检查基于解析后的路径和 dirname/扩展名。依据 [tools/index.ts:145](galaxy-code/src/main/tools/index.ts#L145)。两套判断对应普通执行和规划时的不同工具集合。

从静态逻辑只可确定路径匹配规则。实际文件经符号链接解析后的行为、竞争条件及目标实际位置需要后续验证。

## 4. ACP Runtime 的文件架构

### 4.1 启动与通信

[engines/acp.ts](galaxy-code/src/main/engines/acp.ts#L298) 的 connect() 取得 AcpAgentSpec，经 acpLaunch() 计算程序、参数和环境，并建立一个 MCP Bridge 及 RpcProcess。RpcProcess 构造器使用 child_process.spawn，以 cwd 和 env 启动子进程，输入输出为管道。它解析以换行分隔的 JSON 消息，dispatch() 将对端的请求交给 onRequest，将通知交给 onNotification。依据 [engines/jsonrpc.ts](galaxy-code/src/main/engines/jsonrpc.ts)。

connect() 向 Agent 发送 initialize，客户端声明 fs.readTextFile 和 fs.writeTextFile 为 true，terminal 为 false。runAcp() 使用 session/new 或能力允许时的 session/load，发送 session/prompt。已保存的 ACP Session ID 来自 ChatDoc.engine。

对于 OpenCode，[shared/acp-registry.ts](galaxy-code/src/shared/acp-registry.ts#L69) 的 AcpLibrary 指定 opencode acp、普通模式 edit/bash 为 ask、webfetch 为 allow 的配置环境，Full access 时改为 allow。acpBaseEnv() 依据 UnsetEnv 筛选继承的环境变量。该代码描述宿主提供的配置，OpenCode 内部实际如何执行这些规则待验证。

### 4.2 三条文件操作路径

| 路径 | 发起者 | 执行者 | 权限与事件入口 |
|---|---|---|---|
| 外部 Agent 自有工具 | OpenCode/其他 Agent 自己产生操作 | Agent 子进程及其子程序 | Galaxy 可以接收 session/request_permission、session/update。宿主是否会接到每次操作取决于外部程序实现 |
| ACP 文件服务 | Agent 发起 fs/read_text_file 或 fs/write_text_file 请求 | Galaxy Main | runAcp() 的 rpc.onRequest 直接使用 Node FS，当前两分支未调用 gate，也未调用 runTool |
| Galaxy MCP 工具 | 外部 Agent 请求 Galaxy MCP tool | Galaxy Main，具体 ToolDef.execute | Bridge.buildServer 中 CallToolRequestSchema 调用 runTool，使用内置工具的审批及记录逻辑 |

依据 [acp.ts:608](galaxy-code/src/main/engines/acp.ts#L608)、[651](galaxy-code/src/main/engines/acp.ts#L651)、[660](galaxy-code/src/main/engines/acp.ts#L660)、[services/bridge.ts:119](galaxy-code/src/main/services/bridge.ts#L119)。

```mermaid
flowchart TD
  A[OpenCode ACP] --> K{请求类别}
  K -->|Galaxy MCP| B[Bridge CallToolRequestSchema]
  B --> R[runTool / 可选 gate]
  R --> E[ToolDef.execute]
  K -->|session/request_permission| G[applyToolCall / gate]
  G --> D[返回 ACP selected 或 cancelled]
  D --> X[外部 Agent 决定后续执行]
  K -->|fs/read_text_file| RF[主进程 readFile]
  K -->|fs/write_text_file| WF[主进程 mkdir / writeFile]
  K -->|session/update| U[applyToolCall / TurnWriter]
  U --> S[Session / ChatEvent]
```

两条宿主文件接口会通过 resolvePath 处理路径。write 分支随后创建父目录并写入内容，read 分支可对读取文本按行切片。这两个分支未出现 session 请求审批、模式检查或工作区路径校验，且没有把文件参数与此前的审批 ID 关联。源码也没有在分支内产生 ToolItem，界面能否同步展示取决于 Agent 另行报告的事件及快照。

外部程序自身工具及 ACP 终端实现未包含在 Galaxy Code 源码中。宿主在初始化中声明 terminal:false，当前 onRequest 没有 ACP terminal/* 分支。这一点只说明 Galaxy 的 ACP 客户端能力，不能推断 OpenCode 自身不能执行命令。

### 4.3 Bridge 与外部 MCP

[bridge.ts](galaxy-code/src/main/services/bridge.ts#L70) 的 Bridge.start() 监听本机回环地址，register() 为每个上下文分配随机 URL token，buildServer() 列出当前工具并处理 CallToolRequestSchema。普通调用进入 runTool，获取 ToolEnv 中的 session、cwd、signal 和 permissionMode。ACP 初始化时提供 ALL_TOOLS（ACP_TOOLS），子 Agent 的注册会过滤 ask 类工具。

[acp.ts 的 mcpServerList()](galaxy-code/src/main/engines/acp.ts#L268) 还会将用户配置的 MCP 服务直接提供给外部 Agent。该路径与 Galaxy Bridge 的执行入口有区别。Native 中用户 MCP 工具通过 [mcpAsTool()](galaxy-code/src/main/tools/index.ts#L218) 包装，readOnly 为 true 时无需审批，此值来自 [services/mcp.ts](galaxy-code/src/main/services/mcp.ts#L135) 的服务端 readOnlyHint。外部 MCP 最终执行内容和副作用待验证。

## 5. 界面的文件服务

| 用户操作 | Renderer 调用 | Main handler / 实际执行 |
|---|---|---|
| 文件树列表、搜索 | ProjectFiles、window.galaxy.files.listProject/searchProject | listProjectFiles/searchProjectFiles 使用 readdir、fast-glob |
| 新建文件/目录 | ProjectFiles → files.createEntry | createProjectEntry 用 mkdir/writeFile，创建文件采用 wx |
| 重命名 | ProjectFiles → files.renameEntry | renameProjectEntry 用 rename，检查项目根及同名问题 |
| 复制及移至废纸篓 | ProjectFiles / SidePanel → files.copyEntries/trashEntry | copyProjectEntries 用 cp，trashProjectEntry 用 shell.trashItem |
| 打开编辑器 | window.galaxy.files.read | readFileView 使用 stat、readFile，返回 FileView |
| 编辑器保存 | CodeEditor / SidePanel → files.write | services/editor.ts 的 saveFile，处理 document artifact 的编辑元数据，mkdir/writeFile |
| 保存副本 | files.saveCopy | dialog.showSaveDialog 后 copyFile |
| 附件 | files.pickAttachments/attachFromPaths/attachFromData | 选择/检查文件，粘贴的数据写入应用 userData/attachments |

依据 [ipc.ts](galaxy-code/src/main/ipc.ts#L370)、[services/projectFiles.ts](galaxy-code/src/main/services/projectFiles.ts)、[services/editor.ts:46](galaxy-code/src/main/services/editor.ts#L46)、[ProjectFiles.tsx:162](galaxy-code/src/renderer/src/components/ProjectFiles.tsx#L162)、[CodeEditor.tsx:410](galaxy-code/src/renderer/src/components/CodeEditor.tsx#L410)、[SidePanel.tsx:572](galaxy-code/src/renderer/src/components/SidePanel.tsx#L572)。

projectFiles 服务使用 within() 校验路径关系。listProjectFiles() 校验目标 realpath 并排除符号链接目录项。insideProject() 检查词法路径并在父目录 realpath 成功时检查物理路径。create、rename、copy、trash 使用这个 helper。saveFile() 和 readFileView() 是另一组直接路径接口，没有使用 projectRoot/insideProject 或 Agent gate。

这些为应用界面提供用户手动操作。源码未将所有用户 IPC 操作纳入 Agent 权限系统，也没有说明任意外部 ACP 进程天然拥有这些 Renderer IPC 方法。相关 IPC 访问者边界应按各实际调用源理解。

## 6. Terminal、Shell 与 Git

### 6.1 两类 Shell

| 项目 | Agent Bash | 用户 Terminal |
|---|---|---|
| 发起 | 模型调用 bashTool | 界面新建终端、键盘输入或接受命令建议 |
| Main 入口 | runTool → bashTool.approval/execute | IPC terminal.create/write/resize/interrupt/close |
| 实际执行 | startShell() 调用 spawn，macOS 使用 script 包装的 Shell | Terminals.start() 动态加载 node-pty.spawn，Terminals.write() 将文本写入 PTY |
| 权限 | 新命令及向活动 shell 发送输入有 approval，请求可被 gate 放行或拒绝。停止 shell 不需批准 | 界面操作直接进入 Terminals，不调用 Agent gate |
| 结果 | Shell 记录 ID、输出、日志文件、退出码，并经 ToolMeta/Session 传递 | UiEvent terminal-output 携带 tabId、text 和退出状态 |

依据 [tools/shell.ts:117](galaxy-code/src/main/tools/shell.ts#L117)、[237](galaxy-code/src/main/tools/shell.ts#L237)、[251](galaxy-code/src/main/tools/shell.ts#L251)、[services/terminal.ts:19](galaxy-code/src/main/services/terminal.ts#L19)、[ipc.ts:482](galaxy-code/src/main/ipc.ts#L482)、[SidePanel.tsx:810](galaxy-code/src/renderer/src/components/SidePanel.tsx#L810)。

Bash 的 cwd 是 Shell 初始工作目录。gate 审查命令意图，已批准的 Shell 进程可执行多项操作。startShell 使用继承环境变量及 detached 子进程，未在该调用点构造操作系统文件系统沙箱。后台 shell 可能跨 turn 存在，停止逻辑使用进程组信号。真实进程及其全部后代的终止情况待验证。

另有 Lint 工具 [tools/lint.ts](galaxy-code/src/main/tools/lint.ts#L77)。它检查目标路径，检测项目工具后使用 runLinter() spawn 实际的检查程序，未声明 approval。源码没有传入自动修复选项，外部程序、项目配置或缓存的最终副作用需要实际检查。

### 6.2 Git 入口

| 功能 | 来源及调用链 | 权限位置 |
|---|---|---|
| Agent Git 命令 | Bash → startShell → Git 命令 | bashTool.approval + gate，读取类 Git 命令有分类免审机制 |
| Agent 初始化仓库 | CreateRepo → mkdir → 工具文件中的 git() 调用 spawn | createRepoTool.approval + gate |
| 项目分支 | Composer → projects.switchBranch → services/git.ts switchBranch() | 主进程校验项目与分支名，调用 git switch |
| 查看差异/历史 | SidePanel → review.read/commits → services/review.ts | Git 参数化读取，无 Agent gate。部分无 HEAD 的 diff 分支可通过 hash-object -w 写入空树对象 |
| 初始化、提交、推送 | review.init/instantCommit/push → initReviewRepository、instantCommit、pushBranch | 用户界面触发，Git 服务做状态、参数等校验，无 Agent gate |
| Worktree | manager.prepareWorktree/mergeWorktree/updateWorktree/remove → services/git.ts | 管理器根据工作区及运行状态调用 Git 服务，可涉及 git worktree add/remove、merge、commit 和 reset |

依据 [tools/shell.ts:377](galaxy-code/src/main/tools/shell.ts#L377)、[services/git.ts](galaxy-code/src/main/services/git.ts)、[services/review.ts](galaxy-code/src/main/services/review.ts#L102)、[ipc.ts:308](galaxy-code/src/main/ipc.ts#L308)、[ipc.ts:491](galaxy-code/src/main/ipc.ts#L491)、[lib/gitCommands.ts](galaxy-code/src/renderer/src/lib/gitCommands.ts)、[manager.ts:541](galaxy-code/src/main/agent/manager.ts#L541)。

services/git.ts 的 git() 调用 util.run()，后者使用 execFile 逐项传参数。services/review.ts 另有 spawn Git 的包装函数。Git 服务和 Agent Bash 是不同的执行入口。共同的目标路径可能重叠，Agent 文件 gate 不覆盖所有 Git 服务入口。

### 6.3 快照和还原

manager.runTurn 在运行前后调用 checkpoint()，继而调用 [services/checkpoints.ts 的 snapshot()](galaxy-code/src/main/services/checkpoints.ts#L39)。它遍历工作目录，保存相对路径、内容 SHA-1、大小、mtime 与内容 blob 到 userData/checkpoints。changedFiles() 比较两个 manifest 的 hash。

用户操作 Revert/Redo 可直接通过 [manager.ts 的 revert()](galaxy-code/src/main/agent/manager.ts#L405)、[redo()](galaxy-code/src/main/agent/manager.ts#L517) 调用 restoreFiles()。管理器先检查当前轮与其他改动的冲突，处理相关运行，再由 restoreFiles() 写回文件或删除目标路径。它检查快照状态和聊天运行状态，采用独立于 Agent gate 的恢复逻辑。

快照跳过部分大型/生成目录，不跟随符号链接，文件大小超过 5 MiB 跳过，文件数超 40,000 时返回 null，大小和 mtime 不变可复用旧 hash。此机制能记录相邻快照之间可观测的状态差异，无法从数据本身区分手动修改、Agent 修改和其他进程写入。捕获实际覆盖率、错误处理和并发行为待验证。

## 7. 与项目写入相关的其他间接入口

为避免将文件操作只理解为 Edit，还需在后续安全讨论时考虑下列路径。

- Computer 工具使用自身 approval 和全屏控制审批，主进程通过 ComputerService 操纵桌面应用。它能够产生由其他应用执行的动作，Galaxy 文件函数之外的实际文件效果待验证。[tools/computer.ts:49](galaxy-code/src/main/tools/computer.ts#L49)、[140](galaxy-code/src/main/tools/computer.ts#L140)、[services/computer.ts](galaxy-code/src/main/services/computer.ts)
- Browser、web 工具和 Present/Open 负责页面、截图、附件、预览动作。Open(file) 发出 UiEvent open-file，Renderer 再读取文件。该工具的文件相关实现负责打开预览。外部内容及浏览器实际下载行为不属于本轮已验证范围。[tools/galaxy.ts:631](galaxy-code/src/main/tools/galaxy.ts#L631)、[services/browser.ts](galaxy-code/src/main/services/browser.ts)
- 应用自身设置、会话、附件、日志、内存与 CLI 缓存有内部文件写入，这些由 store.ts、memory.ts、skills.ts、acpRegistry.ts 及其他专用服务管理。此次关注其中与项目写入、上下文或审批状态直接相关的入口。

## 8. 静态结论及待验证事项

Galaxy 已包含多种独立的文件操作机制，Agent 工具、ACP 文件服务、用户 IPC、Shell/Git 和恢复服务均在源码中有明确入口。runTool/gate 是内置工具的共享授权入口，部分工具有免审批规则，其他类别使用各自的控制逻辑。

本轮待验证项是外部 OpenCode 具体工具实现与权限配置生效情况、实际文件系统隔离能力、符号链接和路径竞争、后台进程及取消、第三方 MCP/Lint 副作用、快照覆盖率和跨 Runtime 事件完整性。

对应的权限比较与审批流程详见 [RUNTIME_PERMISSION_COMPARISON.md](RUNTIME_PERMISSION_COMPARISON.md) 及 [APPROVAL_FLOW_ANALYSIS.md](APPROVAL_FLOW_ANALYSIS.md)。
