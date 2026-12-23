# OmniHarness B2 Restricted ACP 实施报告

日期 2026-12-23。开发基线为 B0/B1 提交 `3240517`，正式首发 Runtime 为 Galaxy Native 与 OpenCode ACP。

## 1. 当前实现

OpenCode 的普通工作轮必须先由主进程创建或核验独立 Git Worktree。通过后才允许 ACP 子进程启动。每轮建立独立的 ACP 连接和 Bridge token，绑定 Runtime、聊天任务、工作树及运行状态。轮末及停止时撤销宿主调用资格并关闭连接。所有其他 ACP 帐户与 Native 继续使用原版工具执行机制。

模型选项探测属于无开发任务的元数据流程，使用独立空临时目录，禁止所有宿主文件、Terminal 和 MCP 服务，没有 session/prompt。原版项目目录不再用于这一 OpenCode 探测。

本轮以聊天 ID 作为临时任务标识。正式 ExecutionTask 与方案授权在后续 B3/B4 实施。Ask、Plan、Multitask 使用 Native，OpenCode 的这些 composer 模式在主进程拒绝启动，防止将外部自主工具误当成只读规划。普通 OpenCode 执行目前仍是开发阶段入口。

| 模块 | 实际源码 | 行为 |
|---|---|---|
| 能力模型 | `src/shared/omniharness.ts`、`runtimeAdapter.ts`、`capabilityModel.ts`、`capabilityRegistry.ts` | 分离发起者、执行者、强制权、分类和证据；记录实际 handler、白名单、工作树和连接状态 |
| ACP 文件服务 | `engines/acp.ts`、`omniharness/runtime/restrictedRead.ts` | initialize 关闭直接写，onRequest 拒绝；只读服务验证绑定、真实路径和文件描述符 |
| Bridge | `services/bridge.ts`、`omniharness/runtime/restrictedPolicy.ts` | 注册过滤与实际 MCP 调用校验，拒绝过期、未知及白名单外工具 |
| Worktree | `agent/manager.ts`、`services/git.ts`、`store.ts` | 创建、持久化、重新核验、失败终止、保留工作树 |
| 项目差异 | `services/review.ts`、`renderer/src/components/SidePanel.tsx` | 现有 Branch Diff 使用固定基准 commit |
| 上下文 | `agent/prompt.ts` | 受限提示仅描述实际可用 Galaxy 工具；项目指令使用受限读取，跳过自动记忆、技能及原 artifacts 读取 |

所有源码路径相对 `galaxy-code/src/main/`，shared/renderer 路径相对 `galaxy-code/src/`。

## 2. 实际路径与能力

| ACP 路径 | 发起 | 执行 | 强制权 | B2 结果 |
|---|---|---|---|---|
| `fs/read_text_file` | external-runtime | host | host | restricted，活跃绑定内普通文件 |
| `fs/write_text_file` | external-runtime | host（被拒绝的目标入口） | host | unsupported，实际 handler 拒绝 |
| `fs/read_file`、`fs/write_file` | external-runtime | host（所请求的入口） | host | unsupported，未实现，统一 method-not-supported |
| Galaxy MCP Ask/TodoWrite | external-runtime | host | host（准入） | host-controlled，使用原 runTool |
| 其他 Galaxy MCP 工具 | external-runtime | host 或委托程序 | host（准入） | unsupported，拒绝 |
| `session/request_permission` | external-runtime | host（协议回答） | host（回答） | host-controlled；对端实际执行另计 |
| OpenCode 自有读写、Shell、工具 | external-runtime | runtime / external-process | runtime | runtime-controlled，unverified |
| Worktree 启动绑定 | system | host | host | restricted，仅成功创建并核验才启用 |
| OS 级隔离 | system | operating-system | none | unsupported |

历史 B1 的 ACP 直接写入模型纠正为 host 执行、external-runtime 发起、enforcementAuthority=none 的宿主路径。B2 的实际写入 handler 已关闭，强制权为 host。旧 controller/executor 字段作为兼容字段保留，新的独立维度为主要描述。

## 3. 白名单

仅允许 `Ask`（用户选择问题）与 `TodoWrite`（当前聊天待办）。两者走现有 Galaxy `runTool`、Session、工具状态记录。

明确禁用当前 ALL_TOOLS 中的其余工具：

- Read、Grep、Glob、List、Lint、Edit、Delete、EditNotebook、Bash、AwaitShell、CreateRepo。
- WebSearch、WebFetch、Browser、Computer、ListTabs、RequestUserControl。
- Agent、Message、Event、Wait、Present、Open、Memory、ImageGeneration、SearchConversations、RenameChat。

未知名称及非注册工具默认拒绝。宿主不转发用户配置的外部 MCP。未来启用文件工具前需要验证其参数、真实路径、审批和连接代次；当前直接 ACP 只读服务覆盖宿主读取需求。原版 Native 工具目录及权限规则继续存在。

## 4. 验证范围与后续

真实的主进程、Git 和 MCP HTTP Bridge 在临时仓库中执行，合成 ACP 对端发送正常协议请求。Native 模型输出也使用模拟。本轮未发现可用的本机 OpenCode 可执行文件，真实模型、自有工具、恢复及后代进程终止仍待验证。快照测试证据绑定到被测配置指纹，生产观察不自动继承合成对端的验证等级。

路径竞态、外部 Runtime 和工作树的精确限制见 [ACP_PERMISSION_BOUNDARIES.md](ACP_PERMISSION_BOUNDARIES.md)。生命周期见 [WORKTREE_LIFECYCLE.md](WORKTREE_LIFECYCLE.md)。实际测试结果见 [B2_TEST_REPORT.md](B2_TEST_REPORT.md)。

## 5. 本轮文件清单

新增（9 个）。

- `RESTRICTED_ACP_IMPLEMENTATION.md`
- `ACP_PERMISSION_BOUNDARIES.md`
- `WORKTREE_LIFECYCLE.md`
- `B2_TEST_REPORT.md`
- `galaxy-code/src/main/omniharness/runtime/restrictedPolicy.ts`
- `galaxy-code/src/main/omniharness/runtime/restrictedRead.ts`
- `galaxy-code/tests/main/omniharness/runtime/restrictedBridge.test.ts`
- `galaxy-code/tests/main/omniharness/runtime/restrictedRead.test.ts`
- `galaxy-code/tests/main/omniharness/runtime/restrictedWorktree.test.ts`

修改（22 个）。

- `OMNIHARNESS_ARCHITECTURE.md`
- `TECHNICAL_DECISIONS.md`
- `ROADMAP.md`
- `README.md`
- `audit/README.md`
- `audit/launch-audit.cjs`
- `galaxy-code/src/main/agent/manager.ts`
- `galaxy-code/src/main/agent/prompt.ts`
- `galaxy-code/src/main/engines/acp.ts`
- `galaxy-code/src/main/omniharness/runtime/capabilityModel.ts`
- `galaxy-code/src/main/omniharness/runtime/capabilityRegistry.ts`
- `galaxy-code/src/main/omniharness/runtime/runtimeAdapter.ts`
- `galaxy-code/src/main/services/bridge.ts`
- `galaxy-code/src/main/services/git.ts`
- `galaxy-code/src/main/services/review.ts`
- `galaxy-code/src/main/store.ts`
- `galaxy-code/src/renderer/src/components/SidePanel.tsx`
- `galaxy-code/src/shared/omniharness.ts`
- `galaxy-code/src/shared/types.ts`
- `galaxy-code/tests/main/omniharness/runtime/capabilityRegistry.test.ts`
- `galaxy-code/tests/main/omniharness/runtime/engineObservation.test.ts`
- `galaxy-code/tests/main/omniharness/runtime/runtimeAdapter.test.ts`
