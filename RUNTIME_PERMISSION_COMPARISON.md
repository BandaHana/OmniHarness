# Galaxy Code Runtime 权限比较（静态源码分析）

审查基线 `47344ad9096980f50543dabc753f827c2ba9a0d3`。本轮针对 OmniHarness 已选定的 Galaxy Native 和 OpenCode ACP。所有结论来自本地 Galaxy Code 源码的控制流及类型定义，未启动 Runtime 或运行权限测试。未包含在宿主源码中的外部 Agent 实现均标注待验证。

## 1. Runtime 之间的区别

| 比较维度 | Galaxy Code 内置 Agent（Native） | OpenCode ACP |
|---|---|---|
| 谁发起文件操作 | 模型返回工具调用，Galaxy 的 native loop 发起 ToolDef 调用 | OpenCode 子进程发起自身工具、ACP 文件服务请求或 Galaxy MCP 工具调用 |
| 谁真正执行 | Galaxy Main 中 ToolDef.execute，或其启动的 Shell/Git/MCP 子进程 | ACP fs 及 Galaxy MCP 工具由 Galaxy Main 执行，外部工具由 Agent 或其子程序执行 |
| 权限状态 | Chat.permissionMode、Turn.permissionMode、Session.approvals 和 ChatDoc.engine.sessionAllow | 共用左侧的 Galaxy 状态，另有外部启动配置、Connection.mode/options/capabilities 与 Chat.acpConfig/acpOptions |
| 人工审批的位置 | Main 中 gate 决策及 Session.requestApproval 等待，Renderer 展示并回复 | 对端主动发出 session/request_permission 时经过 Galaxy gate，Galaxy Bridge 工具同 Native。外部 Agent 的实际执行及其内部授权规则待验证 |
| 统一管理入口 | runTool 收集工具审批请求，gate 作判断 | 有多个入口。Bridge 走 runTool，显式 ACP 审批走 gate，直接 ACP fs 请求走独立分支 |
| Ask/Plan 控制 | 根据 turn.mode 选择并限制工具集合 | 优先匹配外部 Agent 模式，找不到时增加提示词。Bridge 注册工具集合未按 Plan 缩小 |
| 活动事件 | Session 统一记录 ToolItem、ChatEvent、delta | ACP session/update 转为相同时间线模型，Bridge 工具由宿主记录。直接 fs 请求未主动添加 ToolItem |
| 静态可确认的范围 | 普通需审批工具收到拒绝后不进入 execute | 显式 ACP permission 请求可返回选择/取消结果，Bridge 工具按自身审批执行 |
| 待验证的外部行为 | Shell、Lint、用户 MCP 工具的最终副作用与系统限制 | OpenCode 实际权限配置、Plan 模式、代理自身文件操作、取消、事件完整性、内部权限存储 |

主路由依据 [manager.ts 的 runEngine()](galaxy-code/src/main/agent/manager.ts#L566)，Native 工具执行依据 [native.ts:345](galaxy-code/src/main/engines/native.ts#L345)、[tools/index.ts:282](galaxy-code/src/main/tools/index.ts#L282)，ACP 依据 [acp.ts 的 runAcp/connect](galaxy-code/src/main/engines/acp.ts#L445) 及 [rpc.onRequest](galaxy-code/src/main/engines/acp.ts#L608)。

## 2. 共用的权限状态

权限模式（PermissionMode）是控制工具操作如何审查的配置。Composer 模式（AgentMode）是决定本轮工作方式的另一个字段。二者都有 ask 字符串，语义各自独立。定义见 [shared/types.ts:7](galaxy-code/src/shared/types.ts#L7)。

| 数据/位置 | 内容与生命周期 |
|---|---|
| Settings.defaultPermissionMode | 默认权限模式，原版 defaultSettings() 为 auto，持久化于 userData/settings.json。[store.ts:52](galaxy-code/src/main/store.ts#L52) |
| Chat.permissionMode | 当前聊天权限模式。ChatManager.update() 接收 permissionMode 修改，Session.patchChat() 保存及发出事件。[manager.ts:200](galaxy-code/src/main/agent/manager.ts#L200)、[session.ts:127](galaxy-code/src/main/agent/session.ts#L127) |
| Turn.permissionMode | runTurn 构造时从 Chat 取值。Native 的 ToolEnv 用 getter 读取 Turn 属性，ACP 的 env 保存当次值。用户改变聊天设置时当前已开始的 Turn 是否跟随，应依据各引擎实际引用和子 Agent 更新接口判断。[manager.ts:699](galaxy-code/src/main/agent/manager.ts#L699)、[native.ts:352](galaxy-code/src/main/engines/native.ts#L352)、[acp.ts:449](galaxy-code/src/main/engines/acp.ts#L449) |
| Session.approvals | 内存 Map，approvalId 指向待批准的 itemId 与 resolve 回调，批准或拒绝后删除。[session.ts:78](galaxy-code/src/main/agent/session.ts#L78)、[230](galaxy-code/src/main/agent/session.ts#L230) |
| ChatDoc.engine.sessionAllow | 字符串白名单。allow-session 将对应 sessionKey 加进去，随后 gate 通过 isSessionAllowed() 查询。[store.ts:17](galaxy-code/src/main/store.ts#L17)、[session.ts:271](galaxy-code/src/main/agent/session.ts#L271) |
| ToolItem.approval/status | 等待审批期间展示请求 ID、source、reason、sessionKey 等。决定完成后清除 approval，并设置 running 或 denied。[shared/types.ts:616](galaxy-code/src/shared/types.ts#L616)、[739](galaxy-code/src/shared/types.ts#L739) |
| ChatDoc / Chat 存储 | chat index 存于 chats.json，聊天文档存于 chats/<chatId>.json。saveChat、touchDoc、flushDocs 和 flushSync 负责写入。Store.doc 加载时将未完成工具标记为 Interrupted，删除待审批对象。[store.ts:253](galaxy-code/src/main/store.ts#L253) |

普通聊天的 allow-session 以聊天中的操作类别字符串作为授权粒度。fork() 与 inheritContext() 复制 sessionAllow，switchHarness() 清除引擎历史及某些 session ID，但没有清除 sessionAllow。manager.update() 某些项目迁移路径也没有清除该列表。依据 [manager.ts:151](galaxy-code/src/main/agent/manager.ts#L151)、[174](galaxy-code/src/main/agent/manager.ts#L174)、[207](galaxy-code/src/main/agent/manager.ts#L207)、[242](galaxy-code/src/main/agent/manager.ts#L242)。

子 Agent 的 WorkerSession 初始 doc 使用独立空 EngineState，cwd 由根 Session 提供。子 Agent Turn 继承根 Turn 的 permissionMode，并设置 mode: undefined，由子 Agent 的类型限制其工具。AgentTeam.configure() 可更改活跃子 Agent Turn 的部分属性。审批事件汇集到根时间线，通过 Session.resolveApproval() 转发给对应的子 Agent。依据 [agent/team.ts:120](galaxy-code/src/main/agent/team.ts#L120)、[149](galaxy-code/src/main/agent/team.ts#L149)、[193](galaxy-code/src/main/agent/team.ts#L193)、[session.ts:271](galaxy-code/src/main/agent/session.ts#L271)。

## 3. Galaxy 内置 Agent

### 3.1 现有 gate 的具体规则

[agent/approval.ts 的 gate()](galaxy-code/src/main/agent/approval.ts#L181) 按顺序执行：

1. full 直接允许。
2. Bash 命令经 readsOnlyInProject() 判定为项目内读操作，直接允许。
3. accept-edits 模式中 workspaceEdit() 认定工作区内的 edit/create，直接允许。
4. 已存在请求 sessionKey 对应的 sessionAllow，直接允许。
5. auto 模式调用 decideRisk() 对最近用户请求、cwd、操作类型和参数进行模型审查。若通过则自动许可。若未通过或发生模型/凭证错误，则准备人工审批。
6. 其余情况由 prepareFilePreview() 准备预览，检查当前 Session 没有停止，然后等待 requestApproval() 结果。

注意这些条件在某个 ToolDef 给出非空 approval 的前提下才进入 gate。它们也没有决定操作最终是否会产生文件变更，实际变更由工具实现或子进程决定。

### 3.2 工作区路径如何判断

| 函数 | 静态观察 |
|---|---|
| outsideReadApproval() / inside() / specialRead() | 读取路径位于 cwd，或位于应用数据、日志、Skill 等规则允许的目录时返回 null。其他显式路径形成审批请求。路径判断以 resolvePath 和 relative 为基础。[approval.ts:76](galaxy-code/src/main/agent/approval.ts#L76)、[134](galaxy-code/src/main/agent/approval.ts#L134) |
| workspaceEdit() / physicalPath() | accept-edits 自动允许分支检查 edit/create，收集 action 的已知路径字段和补丁源/目的地，使用 realpath 或递归已有祖先解析，同时校验词法与物理边界。无法获取路径或校验失败返回 false。[approval.ts:82](galaxy-code/src/main/agent/approval.ts#L82)、[96](galaxy-code/src/main/agent/approval.ts#L96) |
| readOnlyCommand.ts 的 readsOnlyInProject() | 对命令、选项和显式路径做字符串分类，包含允许读取的程序与 Git 子命令。属于命令分类逻辑。[readOnlyCommand.ts:64](galaxy-code/src/main/agent/readOnlyCommand.ts#L64) |
| fs.ts 的 isFreeArtifact() / notebookTool.approval() | 分别有 artifact 专用规则和 notebook 工作目录内免审规则。这些路径不会经过统一的 workspaceEdit 物理路径检查。[fs.ts:271](galaxy-code/src/main/tools/fs.ts#L271)、[465](galaxy-code/src/main/tools/fs.ts#L465) |

Delete 的 action 使用 paths 数组，workspaceEdit() 的收集函数未直接支持这一字段，故普通 Delete 请求不会仅因 Accept Edits 分支识别成自动允许的工作区编辑。随后仍可能依其他 gate 规则判断。该细节说明权限行为取决于工具提供的实际 action 结构。

### 3.3 能够确认的行为

以普通 Edit 为例，runTool 获取审批请求并等待 gate。gate 拒绝时，runTool 立即返回 fail(..., 'denied')，后续 execute 不调用。该结论是对受控工具单次调用的源码控制流判断。

Native Plan 由选定工具列表约束，普通 Bash、Delete、ImageGeneration、Memory、CreateRepo 及配置的外部 MCP 工具不在 Plan 主 Agent 的可调用列表中。runTool 找不到工具时返回 Unknown tool。Plan 的 Edit 经 artifactOnly 包装。Native Explore 子 Agent 工具列表同样显式限制。来源 [tools/index.ts:170](galaxy-code/src/main/tools/index.ts#L170)、[212](galaxy-code/src/main/tools/index.ts#L212)、[294](galaxy-code/src/main/tools/index.ts#L294)。

### 3.4 当前能力的边界

- 单次拒绝对应具体等待中的 approvalId。Session.resolveApproval() 将该调用结束为拒绝状态，不写入按文件路径持续拒绝的规则。后续工具根据其实际输入与当时权限重新判断。
- Edit 的 beforeApproval 会先处理免审批 artifact 子集。不能据一次后续拒绝推断整个调用之前没有任何文件效果。
- Full access、Auto、allow-session 允许部分操作无需每次人工同意，Accept edits 有特定路径判断。这是现有产品权限模式的定义。
- 普通 ToolDef 有自己的审批逻辑。EditNotebook 的工作目录前缀免审、Memory 的固定文件更新、Lint 的子进程调用等需分别分析。
- Shell 已批准命令的所有文件副作用由实际程序决定。Galaxy 现有工具审批与命令字符串分类本身没有建立 OS 级运行权限边界。
- Plan 的 Lint 来自 EXPLORE_TOOLS，会启动实际项目检查程序。宿主自身也可能在 runTurn 调用引擎前准备 worktree 并保存应用数据。由此无法仅靠 Plan 标签保证操作过程中所有磁盘状态不变。

上述边界均可由源码定位。是否在特定操作系统和项目配置上发生具体副作用、被拒绝操作后文件字节是否完全未变，本轮未执行测试，待验证。

## 4. OpenCode ACP

### 4.1 宿主能看到的权限配置

Galaxy 的 AcpLibrary 中有 OpenCode 对应项。Args 为 acp。Env 的 OPENCODE_CONFIG_CONTENT 指定 permission.edit 与 bash 为 ask、webfetch 为 allow。FullAccessEnv 将 edit/bash 改为 allow。acpBaseEnv 根据 UnsetEnv 规则过滤部分继承环境变量。依据 [shared/acp-registry.ts:69](galaxy-code/src/shared/acp-registry.ts#L69)、[acp.ts:32](galaxy-code/src/main/engines/acp.ts#L32)。

connect() 持有 Connection 数据，包含 account、rpc、cwd、mode、sessionId、options、legacy、capabilities、replaying、idleTimer。若账号、cwd、子进程存活情况符合，复用连接。对有 FullAccessArgs 或 FullAccessEnv 的 Agent，Full 与其他权限模式变化会重新启动连接。依据 [acp.ts:237](galaxy-code/src/main/engines/acp.ts#L237)、[298](galaxy-code/src/main/engines/acp.ts#L298)。

连接报告的 model/mode 配置写至 Chat.acpOptions，用户配置保存在 Chat.acpConfig，外部会话 ID 与 account 保存在 ChatDoc.engine。applyConfig() 使用 session/set_mode、session/set_model 或 session/set_config_option 更新外部配置。外部 Agent 内部权限状态的保存文件、优先级和生效时机不在宿主源码中。

### 4.2 三类请求的权限责任

| 请求/动作 | Gateway | 宿主静态行为 |
|---|---|---|
| session/request_permission | runAcp.rpc.onRequest → applyToolCall → gate | 将工具类型、命令、diff 摘要和输入映射到审批 action，返回对端提供的 allow/reject 选项 ID 或 cancelled。缺少有效 ToolItem 时普通模式拒绝。Bridge 工具按另一路审批 |
| Galaxy MCP 工具 | Bridge CallToolRequestSchema → runTool | 使用内置工具的全部对应逻辑与免审批条款 |
| fs/read_text_file | runAcp.rpc.onRequest | resolvePath、readFile、行范围截取，无 gate |
| fs/write_text_file | runAcp.rpc.onRequest | resolvePath、mkdir、writeFile，无 gate |
| 外部自己的工具 | Agent 子进程 | 宿主可能收到 session/update、request_permission。实际执行、权限隔离和报告责任在外部程序，待验证 |
| ACP terminal/* | 无 handler | initialize 宣告 terminal:false，未知 method 返回 RPC 错误 -32601。外部自身终端另属其运行环境 |

依据 [acp.ts:608](galaxy-code/src/main/engines/acp.ts#L608)、[651](galaxy-code/src/main/engines/acp.ts#L651)、[660](galaxy-code/src/main/engines/acp.ts#L660)、[bridge.ts:119](galaxy-code/src/main/services/bridge.ts#L119)。

显式 permission 与直接 fs 服务是两个独立的请求分支。源码中没有由前者生成、由后者消耗的路径绑定授权凭据。直接 fs 分支也没有引用已批准的版本、对应 ToolItem、turn.mode 或 turn.signal。因此能从宿主静态代码确定该路径没有实施相同的主进程 gate，实际 OpenCode 会怎样调用它需另行验证。

### 4.3 Plan/Ask 的实现及限制

runAcp() 在 session 配置完成后使用 agentModeFor() 匹配模式。若有匹配则通过 applyConfig() 切换，若没有则向 prompt 加入 MODE_NOTES。与 Native 的 toolsForMode() 不同，connect() 使用 ACP_TOOLS（ALL_TOOLS）注册 Galaxy Bridge。

因此宿主具备请求外部 Agent 进入相应模式的代码，但外部模式如何限制自身程序、是否让所有委托操作遵守只读约束、退出该模式后是否有效恢复原配置，均需验证。源码没有在 ACP fs 请求处理分支重新检查 Plan 模式。

依据 [acp.ts:425](galaxy-code/src/main/engines/acp.ts#L425)、[438](galaxy-code/src/main/engines/acp.ts#L438)、[712](galaxy-code/src/main/engines/acp.ts#L712)、[310](galaxy-code/src/main/engines/acp.ts#L310)。

### 4.4 宿主能够保证的控制流

Galaxy 在收到普通显式 permission 请求后可以作出拒绝选择，并让用户看到相应的 ToolItem 状态。使用 Galaxy MCP 工具时可以在其受控执行入口处阻止被拒绝的普通工具操作。直接文件请求足以说明公共 gate 未覆盖该分支，宿主无法仅凭已返回的拒绝结果证明对端之后的所有文件行为符合该决定。

直接 fs 与外部进程的操作不能仅凭 ACP 协议的存在推断为受 Galaxy 完整文件授权机制约束。用户使用 OpenCode 时是否遵守配置、如何选择文件接口、是否正确处理取消和拒绝，均为待验证。

## 5. 事件与权限覆盖的关系

Native 和 ACP 都使用 [Session.add/update/append](galaxy-code/src/main/agent/session.ts#L157) 更新 timeline，发出 [ChatEvent](galaxy-code/src/shared/types.ts#L769)。Native 的工具执行器从实际函数产生状态和输出，ACP 的 applyToolCall() 将外部 session/update 的 kind、content、locations、status、rawInput 转换成 ToolItem，contentOf() 将 diff 内容转成 FileDiff。对 Bridge 工具的重复 Agent 事件有去重逻辑。

| 项目 | Native | ACP |
|---|---|---|
| 工具 ID | 模型 tool call ID 与本地 Item ID | ACP toolCallId 与本地 Item ID 的映射 |
| 命令与路径 | ToolDef.present、action、FileDiff 等 | 外部上报的 rawInput、locations、diff |
| 批准/拒绝 | 直接 Session 状态，并控制普通 execute | Galaxy gate 与返回的 ACP option，外部最终行为依其报告 |
| 写入事实 | 实际 Edit 返回 diff，可结合快照 | 外部 diff 是由上报内容生成，直接 fs 分支自身不产生 tool diff，快照提供可观测文件差异 |

生命周期事件是否足以证明设备上的全部行为，取决于入口及消息完整性。当前 ChatEvent 仍以聊天和 Item 为中心，未声明任务 ID、批准方案版本或每个事件独立 Runtime 标识。统一使用现有事件结构为后续分析提供共同基础，外部完整覆盖尚未验证。

## 6. 其他引擎的范围说明

当前主路由还支持 runClaude()，候选 Claude 适配器使用 SDK 的 canUseTool、流式信息和 Galaxy Bridge。代码中的 runCodex() app-server 适配器具有独立实现，但本基线的 ChatManager.runEngine() 针对 Codex 订阅调用 runNative()。因此 Codex 订阅在这一版本应归入 Native 工具机制理解。此轮不扩展 Claude/其他 CLI 的详细审计。

依据 [manager.ts:566](galaxy-code/src/main/agent/manager.ts#L566)、[engines/claude.ts](galaxy-code/src/main/engines/claude.ts)、[engines/codex.ts](galaxy-code/src/main/engines/codex.ts)。

## 7. 后续讨论需明确的问题

| 待验证的问题 | 静态阅读的限制 |
|---|---|
| OpenCode 是否对每种真实文件操作发出 permission 请求 | 需检查特定版本 OpenCode 的实现与实际行为 |
| OpenCode 是否调用宿主 fs 服务、何时调用 | Galaxy 源码只证明该服务存在及其处理方式 |
| 已拒绝调用及随后其他入口是否造成磁盘变化 | 必须在隔离测试目录中验证内容与操作结果 |
| Plan 的实际只读范围 | Native 工具列表与 ACP 模式配置已确认，外部程序与 Lint 的副作用仍需运行证据 |
| 外部进程、后台任务及中止效果 | 源码给出 abort/通知/进程信号，实际操作者与进程终止需要结合运行状态 |
| 路径物理解析与竞争条件 | 需要受控目录、符号链接及并发场景验证 |

本轮保留源码审查结论及待验证问题，等待讨论后决定后续范围。
