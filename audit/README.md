# 非生产技术验证

这些脚本用于复现 2026-12-22 的第一轮架构审查。全都在临时测试项目运行。没有引入到 Galaxy Code 的生产代码。

B2 更新（2026-12-23）。下方原版权限探针及其预期缺口保留为历史验证，适用于原版基线。当前受限 OpenCode 的验收由 `galaxy-code/tests/main/omniharness/runtime/` 执行，见 [B2_TEST_REPORT.md](../B2_TEST_REPORT.md)。桌面探针增加可选 `OMNI_GUI_TERMINAL=1` 测试真实 Terminal。

B3 更新（2026-12-23）。`galaxy-code/tests/main/omniharness/proposalManager.test.ts` 和 proposalIntegration.test.ts 覆盖方案和 Build。桌面探针 `OMNI_GUI_PROPOSAL=1` 在独立临时 home 与应用数据内创建测试方案并操作真实界面；随后使用相同 OMNI_GUI_FIXTURE 和 `OMNI_GUI_PROPOSAL_RESTART=1` 重启，核查完整版本及审批。见 [B3_TEST_REPORT.md](../B3_TEST_REPORT.md)。

## 原版基线

从 OmniHarness 根目录运行。

```sh
cd galaxy-code
npm ci
npm test
npm run typecheck
npm run build
```

结果为 21/21 测试通过、类型检查通过、Electron 编译成功。初次 build 中 Swift 助手默认尝试写入用户的 clang 缓存目录，受限环境不允许。使用以下命令将模块缓存写至临时目录后，辅助程序编译成功。

```sh
swiftc -module-cache-path /tmp/omniharness-swift-cache -O scripts/computer-helper.swift -o resources/bin/computer-helper
```

## 运行时与文件审查

galaxy-runtime.audit.test.ts 需要放到上游 tests/main 的临时路径中，才能利用其现有 Vitest 配置与依赖。先确保目标文件不存在。本探针保留在 OmniHarness audit/，运行后移走上游中的临时测试文件。

```sh
(
  set -e
  test ! -e galaxy-code/tests/main/omniharness-audit.test.ts
  cp audit/galaxy-runtime.audit.test.ts galaxy-code/tests/main/omniharness-audit.test.ts
  trap 'mv galaxy-code/tests/main/omniharness-audit.test.ts "$(mktemp -d /tmp/omni-probe-cleanup.XXXXXX)"/' EXIT
  (
    cd galaxy-code
    OMNI_AUDIT_DIR="$(mktemp -d /tmp/omni-runtime.XXXXXX)" npm test -- tests/main/omniharness-audit.test.ts --testTimeout 15000
  )
)
```

4/4 通过。探针使用模拟 LLM 输出与实际 Native 工具链，模拟 ACP 对端通过真实标准输入输出 JSON-RPC 交互，使用真实的 ChatManager、Session、Gate、Store、checkpoint 和磁盘文件。为了隔离个人数据，Electron OS API、模型调用、上下文读取、MCP HTTP bridge 使用测试替身。第三方运行时的真实模型行为仍需验证。

通过的用例包括 Native Plan 拒绝项目写入、Native Ask 拒绝和允许、事件以及实际批准文件 diff、轮末检测、外部新增修改删除、Native → ACP 交接、ACP 外部写入绕过。探针刻意确认后两类安全缺口在原版可复现（任意 plan 路径可提交、ACP fs/write_text_file 绕过审批），后续修复时应改变这些断言以验证阻断行为。

## 桌面验证

已编译的真实 Electron 程序由 launch-audit.cjs 启动，使用独立临时用户配置，加载编译后的原版 UI、创建临时 Git 项目、通过真实 window.galaxy IPC 验证文件读取写入和目录列表、Git 状态和 Diff。脚本完成后自动退出。

```sh
OMNI_GUI_FIXTURE="$(mktemp -d /tmp/omni-gui.XXXXXX)" OMNI_GALAXY_SOURCE="$PWD/galaxy-code" galaxy-code/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron "$PWD/audit/launch-audit.cjs"
```

实测得到 GUI_PROBE 结果，platform=darwin，models=87，loaded、registeredProject、read、listed、git、diff 均为 true。此项需要启动图形界面的本地权限。

## 真实 OpenCode ACP 握手

本机已有 OpenCode 1.18.18。probe-opencode.py 采用临时目录及 XDG 配置、精简环境变量、--pure 禁用外部插件。实际启动 OpenCode 的 ACP 标准输入输出服务器，使用客户端初始化与 session/new 请求，脚本不发 session/prompt，会自行关闭子进程。因 ACP 会启动本机服务，受限网络环境需允许本机端口。

```sh
python3 audit/probe-opencode.py
```

实测 initialize 返回 protocolVersion=1，agentInfo=OpenCode 1.18.18，loadSession=true，MCP HTTP/SSE、image/embeddedContext 能力存在。session/new 成功产生会话并返回 model、mode 配置类别。真实模型请求和工具执行未发生。

## 候选项目验证

在临时目录的各上游固定提交运行。详细版本与测试结论在 COMPONENT_AUDIT.md。

- Overture npm ci、npm run build。实际 XML 流解析 20 节点 14 边，计划差异返回 1 个更改节点。
- chat-across npm ci、npm test，ALL PASS。
- Swain npm ci、npm run build。定向运行 model 和两个 adapter 的 159 个用例全通过。
- TaskHandoff 执行 python3 -m taskhandoff init/save/recall/doctor（指定临时 --root）并验证 MCP initialize/tools/list/tools/call 成功。
- Cross-Agent Memory 仓库的 schema、Skill、PowerShell 脚本已检查。没有安装 PowerShell 或运行其脚本。

```sh
# 在已经编译的 Swain 仓库内
node --disallow-code-generation-from-strings --test 'packages/adapter-claude-code/dist/test/*.test.js' 'packages/adapter-codex-cli/dist/test/*.test.js' 'packages/model/dist/test/*.test.js'
```
