# OmniHarness B6 真实 Runtime 验收准备审查

**审查日期** 2026-12-24  
**阶段状态** 离线审查完成，真实 Runtime 验收尚未启动。

| Runtime | 准备结论 | 进入真实验收前的条件 |
| --- | --- | --- |
| Galaxy Native | 宿主链路具备验收基础。当前环境的实际 Provider、模型与凭据有效性仍未确认。 | 确认 Provider、模型、预算和辅助请求范围，再在独立测试仓库执行小范围验收。 |
| OpenCode Restricted ACP | 当前环境无法进入真实验收。未找到可执行文件，当前沙箱拒绝本地 Bridge 监听。 | 确认二进制与版本，在可使用回环的隔离环境恢复离线回归，验证真实握手、会话及 MCP。 |

此阶段未发送模型请求、认证刷新或 Provider 探测请求，未修改账户配置。凭据文件仅做存在性检查。现阶段可以为下一轮准备环境，启动真实模型测试仍需用户批准。

## Git 与证据

审查在 `worktrees/phase-b4-b5-integration` 进行。该工作树审查前干净，分支为 `integration/phase-b4-b5`，HEAD 为 `7d10db120d54d9cc6821f426d93371446e8c9e1d`。指定验收提交 `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd` 是其直接父提交。差异限于集成证据与交接，`galaxy-code/` 无差异。Agent A `8f79948` 和 Agent B `563934b` 均在当前历史中。主工作树仍在 `main` 的 `13507b6`，保留用户已有的 `AGENTS.md` 改动。本轮新增报告与交接共五个文件，留在集成工作树供审阅。精确路径及审查前后的 Git 状态见 [机器报告](B6_READINESS_REPORT.json)。

| 证据 | 本轮结果 |
| --- | --- |
| `cd galaxy-code && npm test` | **167/171 通过，4 失败**。直接报错为本地 MCP Bridge 的 `listen EPERM 127.0.0.1`。另两项 OpenCode 合成对端用例未收到预期进展或输出。相关用例已暂停。 |
| 本轮关键离线回归 | CORE-01 Edit 20/20、Restricted Read 12/12、Restricted Worktree 4/4、Capability Registry 8/8、Adapter 5/5、Capability Model 7/7、Execution Governance 9/9、Renderer Execution 30/30。 |
| `cd galaxy-code && npm run typecheck` | 通过。 |
| `cd galaxy-code && npm run build` | 通过。保留 Vite 动态引入和 CSS 优化告警。 |
| Electron 二进制 | arm64 Electron **41.10.7**，内嵌 Node **24.18.0**，本轮在 Run-as-Node 模式执行成功。有 macOS `task_name_for_pid` 诊断；完整应用启动使用上一轮证据。 |
| B4/B5 历史证据 | 171/171、typecheck、Electron build、真实 IPC 工作区绑定、CORE-01 和 Restricted ACP 回归通过。Electron 验收使用本地合成模型响应；启动恢复 IPC 使用预置任务记录。参见 [B4/B5 交接](../handoffs/B4-B5-INTEGRATION/HANDOFF.md) 与 [集成 JSON](../integration/phase-b4-b5-integration.json)。 |

本轮无真实 Provider 或 OpenCode 模型用例。OpenCode 曾经握手和创建会话的历史记录早于本次环境审查，无法确认当前受限集成路径。参见 [技术决策 §4](../../TECHNICAL_DECISIONS.md)。

## 环境和有效配置

- **宿主** macOS Darwin arm64，系统 Node **24.15.0**，npm **11.12.1**，Git **2.50.1**。Electron 来自集成工作树现有依赖。
- **Native Provider** 默认路由支持 OpenRouter、配置后直连的 BYOK、自定义兼容端点，以及 Codex 登录提供的 ChatGPT Responses。常规 macOS Galaxy Code 与 galaxy-code 数据目录未找到设置、凭据存储或 ACP Registry 文件。只确认 Codex 登录文件存在，其内容、有效性、模型权限及计费未知。OpenRouter 实际取应用凭据存储。当前常规目录未发现本地模型配置，常见 Ollama 与 LM Studio CLI 未检出，其他目录与本地服务未进行连接探测。参见 [Store](../../galaxy-code/src/main/store.ts)、[Provider 路由](../../galaxy-code/src/main/services/openrouter.ts) 与 [Codex 认证](../../galaxy-code/src/main/services/chatgpt.ts)。
- **OpenCode ACP** 应用从配置路径、PATH 或所选 ACP Registry 条目启动；原生 CLI 使用 `opencode acp`。本轮在当前 PATH、Galaxy 补充路径与常见安装位置未找到可执行文件，未发现常规目录内的配置覆盖、管理安装或 OpenCode 认证文件。环境探测覆盖常规路径，未知自定义安装位置仍可能存在。版本、启动、initialize 和 session/new 均未测。参见 [ACP 启动](../../galaxy-code/src/main/engines/acp.ts) 与 [启动项](../../galaxy-code/src/shared/acp-registry.ts)。
- **Restricted ACP** 宿主在启动时设置 `edit=ask`、`bash=ask`、`webfetch=allow`，内置启动项过滤部分继承的 API 凭据环境变量。仅转发 Galaxy Bridge 的 Ask、TodoWrite，拒绝宿主直接写入和 terminal，不转发宿主用户配置的外部 MCP。有效配置合并与自有工具是否遵守规则仍需真实 OpenCode 验证。参见 [受限策略](../../galaxy-code/src/main/omniharness/runtime/restrictedPolicy.ts)。
- **Worktree** Restricted ACP 要求有提交的已登记 Git 根，失败时停止。创建从固定基准出发，检查持久化 manifest、工作树目录身份及 Git 注册、分支和 common dir。本轮用真实临时 Git 仓库通过 4 项回归。Native 可使用已批准的本地目录或工作树，批准要求工作树时，普通工作树创建失败后的 fallback 不会进入批准任务执行。Git Worktree 提供目录和分支隔离，OS 文件访问权限由操作系统决定。参见 [Git 服务](../../galaxy-code/src/main/services/git.ts) 与 [ChatManager](../../galaxy-code/src/main/agent/manager.ts)。

## Native 端到端路径

1. **批准与任务准入**。Build 经 `ChatManager.send` 读取冻结方案和批准，按相同版本及批准启动任务。准备阶段复核工作区、Runtime、策略以及执行快照，在请求前进入 running。修改或撤销批准会使旧代次失效。已有测试覆盖改版、撤销、旧队列和绑定目录。 [ChatManager](../../galaxy-code/src/main/agent/manager.ts) · [Execution Governance](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts)
2. **选型与请求**。Default 模型进入 Native，Codex 订阅也进入 Native 并使用 Responses 路径。Provider 根据模型、应用设置和凭据选路，发起 Chat Completions 或 Responses 请求，SSE 聚合文本、推理、用量和工具参数。Native 正常支持多步、重试，某些 OpenRouter 情况可回退 Auto。选择模型与应用打开后的辅助调用应计入下一轮预算。 [Native 引擎](../../galaxy-code/src/main/engines/native.ts) · [Provider 路由](../../galaxy-code/src/main/services/openrouter.ts)
3. **工具与文件**。收到完整参数后调用 `runTool`，验证批准、代次、Runtime 和工作区，进入适用的 Host Gate，执行前再校验。Edit 准备物理目标，先复核再提交；已验证的当前聊天产物新增和更新有专门规则。普通 Gate 的自动许可取决于权限模式、工具和已记住的批准。任务工作区绑定验证实际执行目录，批准记录没有逐文件或逐命令允许列表。 [工具分发](../../galaxy-code/src/main/tools/index.ts) · [Host Gate](../../galaxy-code/src/main/agent/approval.ts) · [Edit 路径](../../galaxy-code/src/main/tools/editPaths.ts)
4. **事件、完成和取消**。Main 区分模型活动、宿主实际操作和文件变化，任务与事件可持久化查询。取消作废受控授权并传递 AbortSignal。真实请求中止、供应商端是否继续处理、文件是否部分应用，以及已委托进程是否停止，仍需后续各自验证。 [任务事件](../../galaxy-code/src/main/omniharness/governance/events.ts) · [执行 API](../../galaxy-code/src/main/omniharness/governance/executionApi.ts)

## OpenCode ACP 端到端路径

1. **启动阶段**。Main 准备并验证绑定工作树，使用该 cwd 启动实际 ACP 子进程。Bridge 先绑定本机回环。Restricted 连接每 turn 建立并销毁，启动时要求 ACP initialize v1。 [ACP 引擎](../../galaxy-code/src/main/engines/acp.ts) · [Bridge](../../galaxy-code/src/main/services/bridge.ts)
2. **会话与能力登记**。执行 `session/new`，或在原会话属于同一工作树且对端宣告支持时尝试 `session/load`，失败可再建会话。传递 Galaxy MCP 的 HTTP 或 stdio relay，应用会话配置并观察 active Restricted 状态。任务开始前绑定实际快照与工作树。对端上报的能力、工作树和 MCP 配置变成观察记录后仍需验证其实际行为。 [ACP 引擎](../../galaxy-code/src/main/engines/acp.ts) · [Capability Registry](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts)
3. **宿主限制**。在受支持平台，`fs/read_text_file` 要求活跃会话、任务与真实工作树，限 5 MiB 普通单链接文件，拒绝越界、链接或 Git 元数据路径和已发现的目录替换。`fs/write_text_file` 宣告关闭且处理端硬拒绝。Bridge 校验连接、工作树、代次和工具名，只准入 Ask、TodoWrite。Restricted Read helper 和 Git 绑定本轮通过，真实 OpenCode 对协议读、直接写关闭和 Bridge 的兼容性未验证。 [读边界](../../galaxy-code/src/main/omniharness/runtime/restrictedRead.ts) · [受限准入](../../galaxy-code/src/main/omniharness/runtime/restrictedPolicy.ts)
4. **Runtime 自有工具**。OpenCode 自有文件工具、shell 及扩展在其进程或子进程执行。宿主只能对收到的 permission 请求做单次批准或拒绝，并记录其答复。配置和对端 activity 不能证明实际阻止了读写。工作区检查点用于事后观察。 [ACP 引擎](../../galaxy-code/src/main/engines/acp.ts)
5. **取消与恢复**。取消会作废宿主授权并发送 `session/cancel`；等待最多 5 秒后进入连接清理，关闭 Bridge。无法确认外部运行终止时保留 Recovery Required。已运行的真实 OpenCode 及子进程是否停止仍未验证。 [ACP 引擎](../../galaxy-code/src/main/engines/acp.ts) · [Execution Governance](../../galaxy-code/src/main/omniharness/governance/executionGovernance.ts)

## Runtime Capability 审查

[完整能力清单](B6_READINESS_REPORT.json) 枚举 Adapter 源码实际定义的 **63** 条路由，Native 25 条、ACP 38 条。每条包含 Runtime、operation、执行路径、类别、执行与强制责任、证据级别、源码、测试引用、限制和当前真实验证状态。ACP 的 Restricted 可用性来自合成配置下的路由定义。运行时注册会对能力分组及配置指纹快照化，并将源码、宿主配置、协议声明、fixture、live 证据分开。新会话的版本或配置变化需要重新判断可用性。 [Adapter](../../galaxy-code/src/main/omniharness/runtime/runtimeAdapter.ts) · [Registry](../../galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts) · [验证规则](../../galaxy-code/src/main/omniharness/runtime/capabilityModel.ts)

| 能力 | 边界与本轮证据 |
| --- | --- |
| Native 宿主 Read/Grep/Glob/List、Edit、Delete、Notebook、Memory、Host Gate | 沿具体工具路径判断。Native Edit、Gate 与工作区绑定有本地回归。其他操作的特定配置与实际准入仍需真实验收。当前聊天产物例外、Notebook 工作区内写入和 Memory 有各自审批语义。 |
| Native Bash、Lint、CreateRepo、浏览器、桌面与 MCP | Host Gate 可覆盖部分入口请求，具体子进程、浏览器、桌面或服务器操作属于委托效果；相关真实能力未验证。 |
| ACP 宿主文件服务与 Bridge | 读辅助函数通过，直接写入为源码可见硬拒绝。真实对端的宿主读写和 Bridge 兼容性未验证。宿主 Bridge 的未列入工具保持禁用，标准能力表中通用工具标签不改变白名单。 |
| ACP 自有读写、shell、其他工具、插件和 MCP | 自有动作与权限遵从均未验证。宿主对收到的 permission 请求的单次决策不能替代外部进程控制。 |
| Worktree、Session、Timeline | 本地 worktree 和真实 IPC 历史证据覆盖宿主行为。真实 Session 创建/接续、事件覆盖、进程取消与重启后的安全接续仍未验证。两种 Runtime 均无现成 OS 文件沙箱。 |

所有路由的真实运行验证仍为 `unverified`。已有 fixture 或真实文件系统测试只在其证据限定的宿主路径内成立。

## 产品准备度

| 场景 | 当前状态与缺口 |
| --- | --- |
| 创建、修订、批准 Proposal | Main 保存完整不可变版本和绑定，支持修订、批准与撤销。真实模型生成方案仍待验。 |
| 创建 ExecutionTask、启动 Runtime | 经批准的 Build 能创建并持久化，接入真实 IPC。独立且无关联方案的普通聊天保留普通 Runtime 启动路径，不产生这种批准绑定的任务。下一轮验收使用已审阅的 Build 入口。 |
| 执行事件与 Timeline | 三类证据分别保存。列表和详情可分页和手动刷新，取消中可自动重取。正常运行期间未发现持续订阅或定时更新。 |
| Task 取消与 Recovery | 宿主失效、幂等取消与启动对账已有证据。无法确认终止则保留 Recovery Required，尚无已验证的一键安全续跑。 |
| Workspace Diff | 按持久化任务路径和基准核验 Git Diff，覆盖已跟踪改动，未跟踪文件通过检查点事件呈现。 |
| Runtime 状态展示 | 应用显示策略、最近观察时间与活跃任务数。缺实时 Provider/二进制健康、历史能力明细和可靠 ETA。 |

## 保留的安全限制

- **CORE-01 TOCTOU**。Node 校验与路径创建或删除跨系统调用，竞态仍存在。审查未尝试放宽或复现攻击。
- **Native 多文件 Patch**。逐文件处理可能部分应用，失败和取消都需要核验 Git Diff 与实际文件。授权失效只阻止后续可控动作。
- **OpenCode 自有工具**。实际强制范围依赖其配置、运行版本与 OS 环境。不能根据 Git Worktree、ACP 应答或事后 Diff 推断工作树外操作已被预防。
- **费用和数据范围**。首次消息可能单独生成标题。Provider 还可能有额度查询、重试、Auto 回退和认证刷新。当前未证实有每任务硬费用上限。后续预算应覆盖辅助调用，并确认所用端点及可发送的测试内容。

## 下一轮验收计划

1. 确认使用的 Native Provider、具体模型、费用上限、允许的辅助请求与数据范围。确认 OpenCode 版本、现有路径或是否批准安装，以及其模型和预算。使用独立应用数据目录与只含测试文件的临时 Git 仓库。
2. 在允许本机回环并限制外部网络的验收环境复跑失败的三组 ACP 测试。验证真实 OpenCode 版本、initialize、session/new、worktree cwd 和 Galaxy MCP 协商，先不发送 `session/prompt`。
3. 经用户单独批准后，先运行最小 Native 流式任务，再从获批版本测试单个现有文件的 Edit、操作批准、拒绝、撤销、取消和任务 Diff。记录真实路由、事件和用量。
4. 经用户单独批准后，在受限 OS 环境验收 OpenCode 流式任务。分别验证宿主读、宿主写拒绝、Bridge 工具，以及 OpenCode 自有工具的审批与停止行为。使用无敏感测试文件，遇权限偏差即停测。
5. 重启与取消后复核旧代次、进程残留、工作区、任务状态和证据排序。仅对真实版本及配置下实测成功的路由登记 live-tested。

[交接文档](../handoffs/B6-REAL-RUNTIME/HANDOFF.md) · [机器报告](B6_READINESS_REPORT.json)
