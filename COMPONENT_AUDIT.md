# OmniHarness · 开源组件审查

审查日期 2026-12-22。五个候选项目均已从项目简报指定的 GitHub 仓库克隆到临时目录进行实际源码检查。通过 Git 固定提交记录版本，维护情况以截至审查日的最新提交为依据。以下没有把 README 宣传直接当作已验证功能。候选源码未放入正式 Galaxy Code 目录。

## 1. 建议一览

| 项目 | 审查提交 / 最新提交日期 | 许可证 | 建议 |
|---|---|---|---|
| [Galaxy Code](https://github.com/galaxysj/galaxy-code/tree/47344ad9096980f50543dabc753f827c2ba9a0d3) | 47344ad · 2026-12-16 | MIT | 主工程，直接继承 |
| [Overture](https://github.com/SixHq/Overture/tree/14c892950fd45e987b6b3bdaad47f3a5fa317e59) | 14c8929 · 2026-03-08 | MIT | 适配节点/边及方案差异逻辑，P1 可视化 |
| [Cross-Agent Memory](https://github.com/VladimirGutuev/cross-agent-memory/tree/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215) | ff4fabf · 2026-07-27 | MIT | 采用知识模型与生命周期规则，适配本地服务 |
| [Swain](https://github.com/kyou0x/swain/tree/b71929a5c4d249e21edc2ef10c2941d1f1b707cb) | b71929a · 2026-11-16 | Apache-2.0 | 参考事件规范、可选原生日志导入器，P2 |
| [chat-across](https://github.com/VictorZhang01/chat-across/tree/2cce310f680e8c1dd0395ee320ceb51b35031b01) | 2cce310 · 2026-08-13 | MIT | 扩展到 Galaxy 外部的历史检索时选用 |
| [TaskHandoff](https://github.com/sutongwuyanzu/TaskHandoff/tree/a960a842dae98355bb86173d5704f665b108e000) | a960a84 · 2026-08-13 | MIT | P1 可选轻量文件/MCP 适配，沿用其交接数据 |

维护判断。Galaxy Code 最近仍有提交，Swain 在近一个月有 CI 与维护配置更新，另三个候选最近提交在 7–8 月，Overture 已约九个月没有新提交。此处依据当前检出的提交日期，无法由此断言未来维护承诺。正式引入时固定版本、保留上游出处。

## 2. Overture（计划可视化）

### 实际架构、能力与依赖

它是一个 npm workspaces 工程，包含 `packages/mcp-server` 和 `packages/ui` 两个应用。

- MCP 服务端（overture-mcp 0.1.8）用 TypeScript、MCP SDK、Express、WebSocket (ws)、sax XML 解析器、Zod 3，启动本地 HTTP 与 WebSocket 服务，接收计划、批准、节点更新、暂停、恢复等 MCP 调用。
- 前端是私有 React 18 / Zustand 4 / Vite 5 工程，使用 @xyflow/react（交互流程图）、dagre 自动布局、Monaco React wrapper、Framer Motion、Tailwind 3。
- `types.ts` 定义 Plan、PlanNode（task/decision）、PlanEdge、动态字段、分支、风险、预计输出和执行状态。
- `parser/xml-parser.ts` 可将流式 XML 转成节点及边，`utils/plan-diff.ts` 比较两个计划中的节点和边。
- `store/plan-store.ts` 保存多项目的状态与批准等待，`storage/history-storage.ts` 保存 `~/.overture/history.json`。前端 PlanCanvas 同时依赖其 store 和 useWebSocket。
- `tools/handlers.ts` 中 get_approval 等待用户批准并返回下一节点。Agent 调用 update_node_status 上报进度，UI 使用 WebSocket 显示更新。

许可证 MIT（LICENSE 版权 Sixth）。Root package.json 要求 Node >=18，技术栈与 Galaxy 同族，但 React 18 与 19、Zustand 4 与 5、Tailwind 3 与 4 均有版本差距。PlanCanvas 与该项目的状态管理和 WebSocket 紧密耦合，UI 包没有定义公开组件库接口。

### 核验

- npm ci 成功，450 个包安装完成。
- MCP 服务端构建、前端 TypeScript 和 Vite 构建成功。
- 实际使用 StreamingXMLParser 分块解析仓库示例 ecommerce-plan.xml，得到 20 个节点、14 条边，complete=true。改动一个节点标题后 calculatePlanDiff 返回恰好 1 个 modifiedNode。
- 源码审查发现 `handleUpdateNodeStatus` 在计划 ready/streaming 时会自动将其标记为 executing，并广播 plan_approved，理由是推断 Agent 可能已在终端获得批准。这种推断不满足 OmniHarness 的方案版本审批要求。
- 真实 MCP 批准按钮与外部 Agent 自行执行之间是否能强制阻断，尚未进行端到端操作验证。该服务要求 Agent 主动上报状态，无法覆盖其所有文件操作。

### 集成建议

P0 优先使用 Galaxy 已有 PlanReview 与 Markdown 计划视图。P1 如需要流程图，优先取得节点/边类型、纯解析和纯方案差异逻辑，使用 Galaxy 的任务、方案记录作为数据源。可以引入兼容 React 19 的流程图组件或从上游抽离最小显示组件，需要再验证依赖冲突。独立 MCP server、WebSocket、历史存储与第二个 UI 均暂不引入。最终批准状态完全由 OmniHarness 主进程决定。

代码依据 [数据类型](https://github.com/SixHq/Overture/blob/14c892950fd45e987b6b3bdaad47f3a5fa317e59/packages/mcp-server/src/types.ts)、[审批与自动批准逻辑](https://github.com/SixHq/Overture/blob/14c892950fd45e987b6b3bdaad47f3a5fa317e59/packages/mcp-server/src/tools/handlers.ts)、[PlanCanvas](https://github.com/SixHq/Overture/blob/14c892950fd45e987b6b3bdaad47f3a5fa317e59/packages/ui/src/components/Canvas/PlanCanvas.tsx)。

## 3. Cross-Agent Memory（知识治理）

### 实际架构、能力与依赖

仓库没有 JS/Python 应用包清单、数据库服务或运行时 API。它由两个 Agent Skills、Markdown/YAML 模板、starter 目录及 PowerShell 脚本构成。

- `skills/cross-agent-memory/SKILL.md` 指导 Agent 执行 bootstrap、recall、promote、reconcile、consolidate、retire、audit。
- `references/memory-schema.md` 规定 docs/agent-memory/MEMORY.md 为索引、topics/ 为分主题 Markdown，每项包括 type、status、volatility、last_verified、verified_against、scope、superseded_by，强调当前源码、Git、测试证据。
- `scripts/validate-memory.ps1` 验证元数据、索引关系、证据、秘密信息，另有 anchor 同步、benchmark、使用与重复探索报告。
- `skills/cross-agent-handoff` 指定 active/archive 交接文件、状态、源/目标 Agent、分支、工作树、commit 和证据。它与长期知识采用不同工作流。

MIT（Vladimir Gutuev）。基本知识契约只依赖文件和 Git。自动验证、维护脚本依赖 PowerShell，当前 macOS 未安装 pwsh，存在 GitHub Actions validate.yml。

### 核验

已检查两个 Skill 的实际操作、schema 和验证脚本及 starter 文件结构。确认这是基于文件的工作流，持久化知识由 Agent 按规则写入，经脚本检查结构。PowerShell 脚本在本机没有执行，自动校验和跨 Agent 真实工作流尚未运行。

### 集成建议

P1 采用其知识的可追溯性规则和主题字段，衔接 Galaxy 现有 `memory.ts`、`gatherContext()`。建议先用本地按项目存储的 Markdown + 索引，避免引入独立数据库进程。共享长期记忆仅记录经确认有价值的知识，检索通过精简索引与路径/关键词完成。可在必要时将最小校验规则移植为 TypeScript/Zod，保留 MIT 版权，避免给普通用户增加 PowerShell 安装负担。

其 active/archive 交接 schema 对 TaskHandoff 很好的补充，可供统一任务模型参考。不会同时创建两套交接目录作为应用运行时的权威记录。

代码依据 [memory-schema](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/references/memory-schema.md)、[handoff-schema](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-handoff/references/handoff-schema.md)、[校验脚本](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/scripts/validate-memory.ps1)。

## 4. Swain（执行事件与观察）

### 实际架构、能力与依赖

TypeScript monorepo，Node >=24 <25，内部工作区 packages/core、model、otlp、adapter-claude-code、adapter-codex-cli、adapter-gemini-cli、adapter-opencode、report、store、db、client、server、cli 等。开发依赖 Biome、TypeScript 6、@types/node 24，依赖闭包以内部包和 Node 标准库为主。

- Core 提供规范化输入、数据校验、脱敏、时间与 ID 处理。
- Model 提供 Agent/Run/Session/Span 的身份、关系、状态、证据和内容政策。Span 可以理解为一次操作的开始结束记录。
- Claude Code adapter 解析 transcript 与 stream-json，Codex CLI adapter 解析 exec 与 rollout 数据，另有 Gemini CLI/OpenCode 的适配器。
- OTLP 支持 OpenTelemetry trace/log 数据接收。OpenTelemetry 是结构化运行记录的通用协议。
- DB 使用 node:sqlite，Server 是 HTTP 服务，Report 有 HTML/Markdown/时间线等输出。

Apache-2.0。其根清单版本为 0.0.0，workspace 包也使用 0.0.0 内部依赖，适配 SDK/API 的稳定性要继续评估。Node 24 的独立环境满足要求。Electron 内置 Node 与系统 Node 版本可能不同，尤其内置 SQLite 能力需另测。

### 核验

- npm ci 成功，npm run build 成功。
- 运行 Claude/Codex 两个日志 adapter 与 model 的测试，159/159 通过，包括日志识别、内容解析及脱敏等。
- 启动全量测试时，本次受限执行环境内的 HTTP server 和端口相关案例失败，运行过程在会话恢复前中断。此处没有把全量 server/db 集成判定为通过。
- 其事件适配器面向原生 CLI 日志或 OTLP。Galaxy Native 通过自己的 ChatEvent 产生数据，当前 Codex 订阅正常路由也走 Native，没有现成的 Swain 原生 CLI 日志接入。

### 集成建议

P0 使用 Galaxy Session/ChatEvent 作为执行监控主数据源。参考 Swain 状态、来源、父子关联、脱敏设计。P2 若用户需要导入 IDE 外的 CLI 操作记录，可选用指定 adapter 与 core/model 的纯处理能力，实施前检查导出接口、依赖版本与 SQLite 兼容性。保留 Apache-2.0 声明及被采用文件的版权。Swain 的日志分析用于事后观察，不能代替 Galaxy 的执行前 gate。

代码依据 [model](https://github.com/kyou0x/swain/tree/b71929a5c4d249e21edc2ef10c2941d1f1b707cb/packages/model/src)、[Codex 适配器](https://github.com/kyou0x/swain/tree/b71929a5c4d249e21edc2ef10c2941d1f1b707cb/packages/adapter-codex-cli/src)、[Claude 适配器](https://github.com/kyou0x/swain/tree/b71929a5c4d249e21edc2ef10c2941d1f1b707cb/packages/adapter-claude-code/src)。

## 5. chat-across（外部 Agent 历史检索）

### 实际架构、能力与依赖

版本 0.1.4。一个 Node.js ESM stdio MCP 服务（src/server.mjs），Node >=20，依赖 better-sqlite3 ^12.2.0、zod ^4.0.0。使用 `~/.chat-across/bridge.sqlite` 存储环境名、原生会话路径、会话摘要和同步水位（已读取到文件的哪个位置）。

- chat_across_connect/disconnect/sync 管理共享环境与摘要。
- get_peer_tail、get_peer_memory、get_peer_instructions 等工具读取另一 Agent 会话最近对话、记忆和项目规则。
- 原生日志路径适配 Claude Code 的 projects/*.jsonl、Codex sessions/rollout-*.jsonl、Kimi wire.jsonl。Kimi 的结构化记忆目前没有可用实现。
- 支持按 native session UUID 定位，找不到时按最近日志文件猜测。也接受 explicit transcript 路径。读取对话时正则过滤常见秘密字符串。SQLite 损坏时可隔离重建。

MIT（VictorZhang01）。其 better-sqlite3 是需匹配 Node/Electron ABI 的原生模块，建议保持 stdio 独立进程方式，Galaxy 已有 MCP 客户端可配置这一类服务。

### 核验

npm ci 和 npm test 均成功，终端输出 ALL PASS。测试通过真实 stdio JSON-RPC 启动多个独立 MCP 进程，使用合成的 Claude/Codex/Kimi 文件夹，验证会话定位、摘要同步、按 UUID 去重、过滤秘密、读取项目规则、删除环境与 SQLite 损坏恢复。没有读取用户个人 Agent 日志。

Galaxy ChatDoc JSON、内置 agent 的 OpenRouter 历史和当前 Codex 订阅 Native 历史与该项目识别格式不同。当前实现没有 Galaxy 读取器。对 ACP 还需按具体 Agent 日志格式及会话映射处理。最近文件回退启发式可能定位别的项目或会话，需要显式 ID 和项目范围约束。

### 集成建议

P0/P1 的 Galaxy 内部历史检索优先使用 `store.doc(chatId)`、原有 transcript 和对话搜索工具。P1 后期如果确实需要读取独立 Codex/Claude/Kimi CLI 的历史，再作为可选 MCP 连接引入 chat-across，并针对 Galaxy 加一条只读 adapter 或转为统一的摘要接口。只向当前项目明确授权的会话提供上下文。保留其 UUID 定位能力，不予依赖跨项目猜测。

代码依据 [MCP Server](https://github.com/VictorZhang01/chat-across/blob/2cce310f680e8c1dd0395ee320ceb51b35031b01/src/server.mjs)、[集成测试](https://github.com/VictorZhang01/chat-across/blob/2cce310f680e8c1dd0395ee320ceb51b35031b01/test/verify.mjs)。

## 6. TaskHandoff（任务交接）

### 实际架构、能力与依赖

版本 0.2.7，Python >=3.9，运行时零第三方依赖，pytest 是可选开发依赖。

- taskhandoff/cli.py 提供 init、save、recall、status、memory、doctor 等命令。
- taskhandoff/mcp_server.py 使用 Python 标准库自行实现 stdio JSON-RPC，提供 handoff_init、handoff_save、handoff_recall、handoff_status、handoff_memory_append、handoff_doctor 六个工具。
- `.handoff/config.json`、MEMORY.md、todos.json、decisions.jsonl、handoffs/LATEST.md、LATEST.json 与带时间戳的历史，记录目标、分支/HEAD/dirty 情况、完成/正在做/阻塞、决策、文件、执行命令、下一步。recall --brief 回传短摘要。
- 可选 shell/PowerShell/Python 会话 hooks，以及敏感文本正则检测。实际 save 基于输入填充与 Git 状态，auto-fill 尽力推断，上一步测试结果仍需实际核验。

MIT（task-handoff contributors）。MCP 通过 stdio 与 Galaxy 已有 MCP 服务接口兼容。Python 解释器只在采用此组件时需要，当前机器具备。直接引入整个 Python 后端没有必要。

### 核验

使用 Python 3.13 在临时目录执行 init/save/recall --brief/doctor 成功，保存目标 Audit fixture、决策及下一步，recall 返回该目标，doctor OK。另启动实际 MCP server，用 JSON-RPC initialize（版本 2024-11-05）、tools/list、tools/call handoff_recall，确认返回六个工具和正确目标。完整 pytest 测试未执行，当前环境未安装 pytest。

源码多文件 write_text 覆盖及 JSONL 追加，没有跨文件事务或并发写锁。带秒级时间戳的历史也需要考虑同时保存。本组件不能替代实际 ExecutionTask 状态机与方案版本批准。

### 集成建议

P1 先将应用已有任务与交接数据映射到 TaskHandoff 格式，使用最小适配层。需要与其他 IDE/独立 CLI 交流时可以直接调用其 stdio MCP 或 CLI。由 OmniHarness 决定哪些真实任务记录可以导出，交接摘要保留项目、已批准方案版本、待办、文件和验证结果。共享长期知识仍按统一项目记忆服务管理，避免 TaskHandoff MEMORY.md 与 Galaxy 原有全局记忆成为不同权威来源。

代码依据 [schema](https://github.com/sutongwuyanzu/TaskHandoff/blob/a960a842dae98355bb86173d5704f665b108e000/references/schema.md)、[CLI](https://github.com/sutongwuyanzu/TaskHandoff/blob/a960a842dae98355bb86173d5704f665b108e000/taskhandoff/cli.py)、[MCP Server](https://github.com/sutongwuyanzu/TaskHandoff/blob/a960a842dae98355bb86173d5704f665b108e000/taskhandoff/mcp_server.py)。

## 7. 许可证与依赖结论

六个上游项目的 LICENSE 文件已逐一读取。Galaxy、Overture、Cross-Agent Memory、chat-across、TaskHandoff 为 MIT。采用其源码时保留原版权和许可文本。Swain 为 Apache-2.0，若采用源文件，保留相应许可、现有声明及更改标记，并根据上游分发的 NOTICE（如有）处理。Galaxy 自带 resources/skills/skill-creator 使用 Apache-2.0，已有 LICENSE.txt 与 NOTICE.txt。

Galaxy 锁文件的直接依赖许可证包括 MIT、BSD-3-Clause（diff、highlight.js）、ISC（lucide-react）、Apache-2.0（sharp、TypeScript）等。特别是已安装的 @anthropic-ai/claude-agent-sdk 0.3.296 的 LICENSE.md 指向 Anthropic 法律及合规协议，标为 All rights reserved，需在发布或再分发前单独确认其许可条件。[Galaxy LICENSE](https://github.com/galaxysj/galaxy-code/blob/47344ad9096980f50543dabc753f827c2ba9a0d3/LICENSE)、[Claude Agent SDK 法律与合规](https://code.claude.com/docs/en/legal-and-compliance)

本轮仅验证上游 LICENSE、清单、主要直接依赖与已选构建/测试的可用性。传递依赖、内置二进制、商标、软件签名和打包再分发的逐项许可清单，应在正式分发前完成。正式采用新依赖前更新第三方声明并固定版本。

所有候选均使用其原始仓库的实际代码研究。五个候选未被加入 Galaxy 的生产依赖或复制进正式工程。
