# P0 Python Core Foundation 测试报告

日期 2026-12-23，macOS Apple Silicon，Node 24.15.0、npm 11.12.1、Vitest 3.2.7、uv 0.12.5。使用临时目录、真实本机 Python 子进程及隔离 Electron userData。B0–B3 回归使用原有临时项目和模拟模型/ACP 测试对端。未使用真实 API Key。

## 1. 最终自动化结果

| 测试 | 结果 |
|---|---:|
| Python unittest，Python 3.10.21 | 12/12 |
| Python unittest，Python 3.13.13 | 12/12 |
| TypeScript 原有 B0–B3 | 92/92 |
| JSON-RPC 客户端 | 8/8 |
| Sidecar 生命周期 | 7/7 |
| **完整 Vitest，15 个测试文件** | **107/107** |
| TypeScript typecheck | 退出码 0 |
| Electron build | 退出码 0 |
| Python wheel + sdist 构建 | 退出码 0 |
| 临时 Python 3.10 venv 安装 wheel 后两个入口 | 2/2 |

Python 命令 `PYTHONPATH=src python3 -m unittest discover -s tests -v`，另用本机 uv 管理的 3.10.21 可执行文件运行同一套件。系统 Python 3.9.6 识别为低于版本门槛。uv 使用 `uv --no-cache build --offline` 生成 wheel/sdist，再以临时 venv 安装本地 wheel，从临时工作目录验证 `omniharness` 和 `python -m omniharness` 均能返回 getInfo 并处理 shutdown。

TS 定向 `cd galaxy-code && npm test -- tests/main/omniharness/sidecar`。完整 `npm test` 运行原 B2/B3 本机 loopback MCP 集成测试，允许本地监听后退出码 0。构建仍有原有混合 dynamic/static import 及 CSS ::highlight 两项非致命警告。

## 2. 验收覆盖

| 组 | 实测 |
|---|---|
| Python JSON-RPC | 请求、字符串/数字/null ID、无效 JSON/UTF-8、布尔 ID 拒绝、未知方法、参数校验、通知不响应、混合批次、空批次、内错脱敏 |
| Python Server | 多帧连续、超限帧后可处理合法帧、shutdown 响应后退出、EOF、日志只在 stderr |
| TS Client | 字节拆帧（含 UTF-8 拆分）、合帧、乱序响应关联、超时清 pending/忽略迟到、退出拒绝所有 pending、无效输出终止、stderr 8 KiB 限制、SIGTERM 无效后 SIGKILL 确认 close |
| TS Lifecycle | 实际 Core getInfo 握手、30 个并发 ping、重复 start/stop 共用 Promise、未 ready 拒绝、版本不兼容、找不到解释器、真实 Python 异常退出后拒绝并显式重启、健康检查超时、启动中取消 |
| B0–B3 | 92/92 原测试，含真实 Git 与模拟 ACP 对端、Proposal 主进程版本审批、Restricted ACP 白名单与工作树 |

## 3. 真实 Electron 集成

使用 [audit/launch-audit.cjs](audit/launch-audit.cjs) 启动编译后的 Electron 应用。在临时 userData、项目、Git、ZDOTDIR 和 Proposal 测试 home 中运行。Main 调用真实 Python 3.13.13，Renderer 经 typed IPC 请求状态及 20 个并发 ping。测试 wrapper 在 child_process.spawn 观察实际 Python 子进程 close 事件，正常退出断言 code 0 且无 signal。无需模拟 Python Core。

正常流程实际输出：

```json
{"status":{"state":"ready","info":{"applicationVersion":"0.1.0","protocolVersion":1,"pythonVersion":"3.13.13","supportedMethods":["system.getInfo","system.ping","system.shutdown"]}},"concurrent":true,"readOnly":true}
{"platform":"darwin","models":87,"loaded":true,"registeredProject":true,"read":true,"listed":true,"git":true,"diff":true,"terminal":true,"proposal":{"approved":true,"staleRefused":true,"diff":true,"history":true,"versions":2,"rejected":true,"buildDisabled":true}}
{"confirmed":true,"close":{"code":0,"signal":null}}
```

第二次用独立临时环境启动真实 Electron 与 Core，正常调用后由测试 wrapper 对确切的 Core 子进程发送 SIGKILL，观察 Main 状态、IPC 拒绝和 Renderer 错误提示：

```json
{"failed":true,"denied":true,"visible":true}
{"confirmed":true,"close":{"code":null,"signal":"SIGKILL"}}
```

两次 Electron 进程均退出码 0。预期的 B3 旧 Build 拒绝、Core 不可用 ping 拒绝由 Electron 记录 IPC 错误。随后加固健康检查超时与 pipe 积压限制，最终 107 项、typecheck、build 重新通过，并重复两次真实 Electron 验证，结果与上述完全一致。最后加强 client 停止期间拒绝新请求的保护，再次通过 15 项定向测试、107 项完整回归、typecheck 和 build。

复现命令（根目录，先执行 galaxy-code 内 npm run build）：

```sh
fixture=$(mktemp -d /tmp/omni-core-gui.XXXXXX)
OMNI_GUI_FIXTURE="$fixture" OMNI_GALAXY_SOURCE="$PWD/galaxy-code" \
  OMNI_GUI_CORE=1 OMNI_GUI_PROPOSAL=1 OMNI_GUI_TERMINAL=1 ZDOTDIR="$fixture" \
  galaxy-code/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron \
  "$PWD/audit/launch-audit.cjs"

fixture=$(mktemp -d /tmp/omni-core-crash.XXXXXX)
OMNI_GUI_FIXTURE="$fixture" OMNI_GALAXY_SOURCE="$PWD/galaxy-code" \
  OMNI_GUI_CORE=1 OMNI_GUI_CORE_CRASH=1 ZDOTDIR="$fixture" \
  galaxy-code/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron \
  "$PWD/audit/launch-audit.cjs"
```

## 4. 当前限制

- 实际 P0 只有系统方法，尚未迁移任何授权和业务记录。现有 B3 权威在 TS，未来迁移的保护入口必须以有效 Core 响应为前提。
- Python 服务同步顺序处理请求；TS 并发 pending 可正常匹配。长任务并行、主动通知和业务取消契约留待后续需求。
- 仅验证了本机 macOS 3.10/3.13 与 Python 核心进程的实际行为。生产 Electron Python 运行时分发、Windows/Linux、宿主被强制终止后系统回收仍待验证。
- 本次未运行真实 Native 模型或真实 OpenCode 模型。既有 92 项回归验证宿主、模拟对端和实际 Git；P0 的真实 Python 与 Electron 测试是独立的成功证据。IDE 实机 IPC、Terminal、Git 和 Proposal UI 已验证。开发脚本使用现有 Electron dev 命令，已通过 shell 语法检查。
- P1 Domain Migration 尚未开始。
