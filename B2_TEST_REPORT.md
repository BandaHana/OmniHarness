# B2 测试报告

日期 2026-12-23。环境 macOS，本地 Galaxy Code 依赖锁文件保持原版本。所有文件与 Git 测试在临时目录中运行，模型提供者及 ACP 对端采用合成测试，未使用真实 API Key。

## 1. 最终自动化回归

在 `galaxy-code/` 运行 `npm test`，Vitest 3.2.7。

| 测试组 | 通过/总数 |
|---|---:|
| Galaxy Code 原有测试（models、paths、catalog、galaxy1） | 21/21 |
| capabilityModel | 7/7 |
| runtimeAdapter | 5/5 |
| capabilityRegistry | 8/8 |
| restrictedRead | 12/12 |
| restrictedBridge | 2/2 |
| restrictedWorktree | 4/4 |
| engineObservation | 5/5 |
| **合计 11 个测试文件** | **64/64（100%）** |

定向命令 `npm test -- tests/main/omniharness/runtime`。包含实际 loopback MCP HTTP 的用例需要允许本机 127.0.0.1 监听。第一次 Bridge 测试因环境 EPERM 失败，获得本机监听许可后通过。完整套件中一次新增 Ask 测试的等待条件遗漏断言，修正该测试后完整套件 64/64 通过。最终失败项为 0。

## 2. 验收矩阵

| 组 | 测试实证 | 剩余事项 |
|---|---|---|
| A | 合成 JSON-RPC 对端经过真实 ChatManager/ACP handler，合法文件内容与行读取成功，直接写、创建新目录文件、未实现的读写别名、terminal 拒绝；拒绝后 Buffer 与原字节一致 | 真 OpenCode 兼容性待验证 |
| B | relative/absolute、穿越、外部路径、前缀相同兄弟目录、文件/目录 symlink、hardlink、最终对象替换、父目录替换、根目录替换测试通过 | macOS Node 路径检查与实际打开仍存在复杂并发命名空间竞态限制，Windows 禁用读取 |
| C | 真实 MCP HTTP tools/list/call，白名单过滤；真实 runTool 执行 Ask（实际回答）与 TodoWrite，拒绝 Edit、未知工具、失效连接与错误身份；Native Edit 经实际批准写入测试文件 | Runtime 自有工具不受 Bridge 白名单控制 |
| D | 实际 Git worktree 创建、单独目录、固定 HEAD、原项目未提交字节保留、固定基准 Diff、错误任务绑定拒绝、聊天删除保留策略、无 Git/无提交及实际 checkout filter 失败。ChatManager 非 Git 启动报错、无 Local 回退 | 跨重启自动恢复与正式任务体系待后续验证 |
| E | 能力维度、配置/白名单/工作树改变生成新快照；历史冻结；证据绑定实际被测快照；ACP 自有工具即使收到合成 fixture 证据仍 unverified | 真实运行快照尚未取得 live-tested 证据，注册表留在内存 |
| F | 原版 21/21；Native Plan/Build 工具和 Edit 审批；真实桌面 IPC 探针、typecheck/build | 完整人工 IDE 遍历与真实模型执行待验证 |

## 3. 构建和桌面

- `npm run typecheck` 两个工程通过，退出码 0。
- `npm run build` 主进程、preload、Renderer 成功，退出码 0。原有动态/静态 import 及 CSS ::highlight 两项非致命警告。
- 使用 [audit/launch-audit.cjs](audit/launch-audit.cjs) 的 `OMNI_GUI_TERMINAL=1` 模式启动已编译 Electron，独立 userData、临时 Git 项目和临时 ZDOTDIR，实际 IPC 验证结果如下。

```json
{"platform":"darwin","models":87,"loaded":true,"registeredProject":true,"read":true,"listed":true,"git":true,"diff":true,"terminal":true}
```

Terminal 探针实际创建 PTY、resize、输入命令并验证临时项目中生成的测试文件内容，然后关闭终端。无真实用户项目文件被修改。

## 4. 证据等级

当前 shell 未找到 OpenCode 可执行文件（PATH 及常见安装路径），本轮未运行真实 OpenCode 模型。上轮审查的真实握手为历史证据，不能替代 B2 的实时权限测试。合成对端调用真实宿主请求处理器证明 B2 宿主路径的 fixture 结果；OpenCode 真实自主权限、会话恢复、终止后代、OS 级隔离待验证。CapabilityRegistry 在集成测试中将读取、写入拒绝、Bridge、工作树及其他受限入口的证据附到实际活跃的快照，未将其提升为真实 Runtime 行为或跨连接验证。

实际受控范围见 [ACP_PERMISSION_BOUNDARIES.md](ACP_PERMISSION_BOUNDARIES.md)。
