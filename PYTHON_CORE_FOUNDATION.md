# OmniHarness Python Core Foundation · P0

## 1. 基线与职责

项目基于 Galaxy Code 2.0.0、Electron/React/TypeScript。本次确认 Python 3.10+ 为 OmniHarness 独立领域逻辑目标语言，当前仅实现 Sidecar 基础设施。原 pyproject 使用 uv_build 0.12 系列与零运行依赖，`omniharness:main` 原先只打印问候语。本轮将其接入实际模块入口，保留版本 0.1.0、Python 要求、构建后端、作者及入口配置。现有 TypeScript npm 依赖锁未变动。

原 B1 的 CapabilityRegistry、B2 的 Restricted ACP/Worktree、B3 的 ProposalManager/Repository、Approval 和 Build 仍使用原实现。此前未验收的 B4 代码另存本地 stash，名称为 `Interrupted B4 TypeScript governance prototype before Python P0`。详见 [技术决策](TECHNICAL_DECISIONS.md)。PROJECT_BRIEF 保留产品设计历史，其中旧语言分工按新 AGENTS.md 和本阶段架构执行。

| 层 | 当前职责 |
|---|---|
| Python Core | 系统方法、请求校验、协议版本应答、诊断日志和服务退出 |
| Electron Main | Python 可执行文件查找、进程管理、RPC 请求状态、所有原有宿主与 Runtime 业务 |
| Renderer | 通过现有 IPC 查询状态与健康，显示 Core 启动/退出失败 |
| 后续 Python 域层 | 按 P1–P4 逐个迁移业务记录与规则，每个实体只保留一个权威 |

P0 没有 Python 项目文件操作或领域授权方法。后续迁移授权业务时，Main 必须验证 Python 返回的最新授权，并在 Core 不可用时拒绝相应的受保护操作。现有 B3 的原始授权入口继续正常校验。整个 Sidecar 与宿主仍拥有当前 OS 用户权限，系统沙箱另属独立能力。

## 2. 实际 Python 目录

```text
src/omniharness/
  __init__.py                  package and console entry
  __main__.py                  python -m entry
  server.py                    CoreServer
  interfaces/
    __init__.py
    jsonrpc.py                 JsonRpcDispatcher
    errors.py                  RpcError / standard codes
    schemas.py                 version and typed results
  infrastructure/
    __init__.py
    logging.py                 stderr logger
tests/
  test_jsonrpc.py
  test_server.py
  test_protocol.py
```

CoreServer 组合 JsonRpcDispatcher，通过明确的字典注册三个系统方法。领域规则未来可以通过独立应用服务注册，无需改传输协议。没有预先创建空领域类。

```mermaid
classDiagram
  class CoreServer {
    +serve(source, destination)
    +get_info()
    +ping()
    +shutdown()
  }
  class JsonRpcDispatcher {
    +handle(line)
  }
  class RpcError {
    +code
    +response(request_id)
  }
  class SidecarLifecycle {
    +start()
    +ping()
    +status()
    +stop()
  }
  class JsonRpcClient {
    +request(method, params)
    +terminate()
  }
  class JsonLineFramer {
    +push(chunk, receive)
  }
  CoreServer *-- JsonRpcDispatcher
  JsonRpcDispatcher --> RpcError
  SidecarLifecycle *-- JsonRpcClient
  JsonRpcClient *-- JsonLineFramer
  JsonRpcClient ..> CoreServer : stdio JSON-RPC
```

TS 目录 `galaxy-code/src/main/omniharness/sidecar/` 中 launch.ts、jsonRpcClient.ts、lifecycle.ts 与 core.ts 分别负责可执行文件查找、消息处理、进程状态和 Main 单例。复用 Electron 已有 IPC 分派、preload 与 app 单实例锁。原 ACP RpcProcess 仍用于原 ACP，P0 的 RPC 客户端独立为 Core 提供严格校验、字节上限、并发 pending 和实际退出确认。

## 3. 开发与运行

在项目根目录执行以下命令。

```sh
# 完整桌面开发启动，Main 自动启动 Core
./scripts/dev.sh

# Python Core 单独启动（stdio，等待输入）
(cd src && python3 -m omniharness)

# 单独验证一个 RPC
printf '%s\n' '{"jsonrpc":"2.0","method":"system.ping","id":1}' \
  '{"jsonrpc":"2.0","method":"system.shutdown","id":2}' |
  (cd src && python3 -m omniharness)

# 独立标准库 unittest 配置
PYTHONPATH=src python3 -m unittest discover -s tests -v

# TS 定向与完整回归
(cd galaxy-code && npm test -- tests/main/omniharness/sidecar)
(cd galaxy-code && npm test)
(cd galaxy-code && npm run typecheck)
(cd galaxy-code && npm run build)
(cd galaxy-code && npm run dev)
```

现有 Python 工程可以执行 `uv --no-cache build --offline` 构建 wheel 和 sdist（本机 uv_build 0.12.5 已可用）。安装 wheel 后，`omniharness` 及 `python -m omniharness` 均为协议入口。使用独立临时 venv 安装验证。Python 标准库不要求额外运行依赖。

本机安装 Python 3.13.13 和 uv 管理的 Python 3.10.21，Apple 系统 Python 3.9.6 不满足门槛。Main 优先读取绝对路径 OMNIHARNESS_PYTHON，再检查项目的 .venv，之后查 PATH 的 python3/版本号可执行文件。探测版本后调用 `-E -s -u -m omniharness`，工作目录为可信应用仓库根的 src，不使用用户项目目录。用户可在开发命令前指定解释器：

```sh
OMNIHARNESS_PYTHON=/absolute/path/to/python3 ./scripts/dev.sh
```

生产 Electron 打包尚未实施 Python 随包分发。下一步应选择经过签名和验证的 Python 运行时及 Core 安装布局、固定协议兼容策略，再在全新机器验证。Core wheel 已可独立构建。

## 4. 文件清单

实际修改/新增文件以 Git 本轮变化为准：

- 根目录：AGENTS.md、OMNIHARNESS_ARCHITECTURE.md、TECHNICAL_DECISIONS.md、ROADMAP.md、README.md、pyproject.toml。
- 新增文档：本文件、JSONRPC_PROTOCOL.md、SIDECAR_LIFECYCLE.md、P0_TEST_REPORT.md。
- Python：上述包目录下 9 个 .py 文件（含更新的 __init__.py）、3 个 tests 文件。
- TS：新增 shared/pythonCore.ts、main/omniharness/sidecar/{launch,jsonRpcClient,lifecycle,core}.ts、renderer/src/components/PythonCoreNotice.tsx。
- 宿主集成：main/index.ts、main/ipc.ts、shared/api.ts、preload/index.ts、renderer/src/App.tsx。
- TS 测试：tests/main/omniharness/sidecar/{jsonRpcClient,lifecycle}.test.ts（相对 galaxy-code）。
- 开发和真实桌面探针：scripts/dev.sh、audit/launch-audit.cjs。

验证见 [P0_TEST_REPORT.md](P0_TEST_REPORT.md)，协议和生命周期见 [JSONRPC_PROTOCOL.md](JSONRPC_PROTOCOL.md)、[SIDECAR_LIFECYCLE.md](SIDECAR_LIFECYCLE.md)。
