# Sidecar Lifecycle · P0

## 1. 状态机

```mermaid
stateDiagram-v2
  [*] --> not_started
  not_started --> starting: Main startup
  starting --> ready: validated getInfo
  starting --> failed: process or handshake failure
  starting --> stopping: app quit
  ready --> failed: pipe/exit/health failure
  ready --> stopping: app quit
  failed --> stopping: explicit stop
  stopping --> stopped: confirmed direct child close
  stopping --> failed: termination unconfirmed
  stopped --> starting: explicit Main start
  failed --> starting: explicit Main start after old child closed
```

SidecarLifecycle 是唯一 Main 子进程所有者。启动过程共享同一个 Promise，重复 start 不重复创建进程；停止也共享 Promise。failed 状态清理 pending 并终止旧连接，只有旧子进程确认 close 后才能由 Main 显式开始另一个实例。本阶段实际产品入口只在 Electron 启动时调用 start，用户界面没有 restart/stop 或动态方法。

## 2. 启动流程

```mermaid
flowchart TD
  A[Electron single-instance lock] --> B[Hydrate PATH / initialize Store]
  B --> C[Start Python in Main]
  C --> D[Check trusted source and Python 3.10+]
  D -->|Failure| F[Failed status / renderer notice]
  D -->|Success| E[Spawn -E -s -u -m omniharness]
  E --> G[system.getInfo / 5s handshake]
  G -->|Wrong version / timeout / exit| F
  G -->|Validated| H[Ready / allow health calls]
  H -->|Invalid response / exit / health timeout| F
```

开发源路径按 app.getAppPath() 定位到 OmniHarness 根的 src。通过 shell 继承的 PATH 或明确绝对解释器路径选择可执行文件，实际 spawn 无 shell，工作目录不取自用户项目。逐个可执行文件版本探测有 2 秒上限。Python 通过 -E 忽略 Python 环境变量对加载路径的影响，-s 禁用用户 site-packages，-u 关闭缓冲。握手校验版本、Python 版本、方法集合及支持的方法字段类型。

Main 开机后台启动 Core，现有 IDE 可正常加载。status IPC 提供状态与握手信息；PythonCoreNotice 在失败时显示简明错误。已有 TypeScript 领域模块仍保留当前业务权威。P0 没有依赖 Python 的受保护领域方法，未来迁移完成后对应保护路径在 Core 不可用时拒绝。

## 3. 退出与故障

```mermaid
sequenceDiagram
  participant E as Electron app
  participant L as SidecarLifecycle
  participant C as JsonRpcClient
  participant P as Python child
  E->>E: before-quit / existing cleanup
  E->>L: stop / prevent immediate quit
  L->>C: reject pending, request shutdown
  C->>P: system.shutdown
  alt graceful response and close
    P-->>C: stopping / actual close
  else no close in deadline
    C->>P: SIGTERM
    alt still no close in 1s
      C->>P: SIGKILL
    end
    P-->>C: close if observed
  end
  C-->>L: confirmed or unknown
  L-->>E: stopped or failed
  E->>E: resume app.quit
```

shutdown 等待最多 1.5 秒 RPC 回应，随后等待 0.5 秒实际 close。若未退出，发送 SIGTERM 并等待 1 秒，再发送 SIGKILL 等待 1 秒。退出事件或 pipe 错误会立即拒绝 pending，只有 child close 事件用于确认关闭。若最终无法确认 close，状态为 failed，Main 记录明确错误后仍允许退出应用。该策略针对本阶段无后代进程的 Python Core，未来如果 Core 创建子进程，需要独立证明后代进程治理。

真实异常退出使连接失效，未完成请求全部拒绝，定时器清理。超时的 UUID 不再用于其他请求，迟到响应不会获得资格。Main 的健康检查超时也会标记失败并终止旧连接。只发送信号不宣称已经停止。Python 收到 EOF 时正常离开服务循环，所以宿主 pipe 正常关闭也能触发退出；宿主突然异常消失和 OS 强制终止的更广泛进程回收未全面实测。

## 4. 范围

不包含后台自启动服务、自动重试、Python 领域迁移、自动任务恢复及完整生产打包。未来 Core 的业务批准必须与真实 Main Runtime 操作的当前授权绑定。
