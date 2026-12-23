# OmniHarness JSON-RPC 协议 · P0

采用 [JSON-RPC 2.0 Specification](https://www.jsonrpc.org/specification) 的请求、响应、通知、错误与批量语义。OmniHarness 应用协议版本独立为整数 1，JSON-RPC 信封始终是字符串 "2.0"。

## 1. 传输契约

UTF-8 编码，每条完整 JSON 文档后跟 LF。请求经 stdin，响应经 stdout，stderr 仅为诊断日志。允许一个 pipe data chunk 内包含多条文档，也允许任何 UTF-8 字符跨 chunk。Python 使用有界 readline（含 LF 最多 1 MiB），超过限制排空该帧并返回解析错误。TS 使用字节分帧和严格 UTF-8 解码，再验证响应信封，非法输出使连接失效。TS 单次请求/响应帧上限 1 MiB，pending 上限 256，输入管道积压上限 2 MiB，stderr 仅保留最后 8 KiB。诊断尾部留在 Main 内部，不返回 Renderer。

示例交互（一行一个文档）：

```json
{"jsonrpc":"2.0","method":"system.getInfo","params":{},"id":"example-1"}
{"jsonrpc":"2.0","id":"example-1","result":{"applicationVersion":"0.1.0","protocolVersion":1,"pythonVersion":"3.10.21","supportedMethods":["system.getInfo","system.ping","system.shutdown"]}}
{"jsonrpc":"2.0","method":"system.ping","id":"example-2"}
{"jsonrpc":"2.0","id":"example-2","result":{"ok":true}}
```

## 2. 方法

| method | params | result |
|---|---|---|
| system.getInfo | 可省略、空数组或空对象 | applicationVersion、protocolVersion、pythonVersion、supportedMethods |
| system.ping | 同上 | `{"ok":true}` |
| system.shutdown | 同上 | `{"stopping":true}`，在当前帧（含批次）处理完成并 flush 后退出 |

Python 接受字符串、有限数值与 null ID，null 属于明确 ID，布尔值无效。缺少 id 是通知，有效通知即使操作失败也不返回响应。结构非法的请求仍返回 Invalid Request。TS 每个请求使用随机 UUID，响应必须回传其字符串 ID。已超时/取消、未知 ID 的合法迟到响应被丢弃。系统方法参数目前均为空，任何非空参数都被拒绝。没有通用文件、Shell、领域授权或 Python 代码执行 API。

## 3. 标准错误码

| Code | 处理情形 |
|---:|---|
| -32700 Parse error | JSON/UTF-8 无法解析，帧超限 |
| -32600 Invalid Request | 请求信封、方法字段或 ID 无效，空批次 |
| -32601 Method not found | 未注册的方法 |
| -32602 Invalid params | 三个系统方法不接受非空参数或非结构参数 |
| -32603 Internal error | 内部异常，响应仅含稳定错误消息 |

```json
{"jsonrpc":"2.0","id":"example-3","error":{"code":-32602,"message":"Invalid params"}}
```

内部异常的具体文本、请求内容或堆栈不会放进 Python RPC 响应。现有 Electron 自己的 IPC 错误日志仍由 Electron 输出。未来业务错误应增加稳定错误码及明确的数据 schema。

## 4. 批量请求和并发

Python 支持标准 JSON-RPC 批量数组，按输入顺序处理且一次返回对应响应数组；全通知批次无输出，空批次返回单条错误对象。示例：

```json
[{"jsonrpc":"2.0","method":"system.ping"},{"jsonrpc":"2.0","method":"system.ping","id":2}]
```

响应：

```json
[{"jsonrpc":"2.0","id":2,"result":{"ok":true}}]
```

当前 TS 客户端只发单请求信封。多个调用可同时 pending，Python 简单同步服务串行处理，客户端仍按 UUID 独立匹配，真实乱序、拆包、合包用例通过。系统方法没有长时间任务、并行 Python 计算或服务器主动调用需求。将来若引入长耗时领域操作，需要新的取消与并发契约。

## 5. 调用时序

```mermaid
sequenceDiagram
  participant R as Renderer
  participant M as Electron Main
  participant C as JsonRpcClient
  participant P as Python Core
  M->>C: Spawn trusted local Python
  C->>P: system.getInfo (id A)
  P-->>C: protocolVersion 1 / supported methods
  C-->>M: info validated / ready
  R->>M: pythonCore.status()
  M-->>R: ready + info
  R->>M: pythonCore.ping()
  M->>C: request
  C->>P: system.ping (id B)
  P-->>C: result (id B)
  C-->>M: matched response
  M-->>R: ok
```

Renderer 只可通过现有 typed IPC 调用 status/ping，Main 单例管理子进程与握手。未来迁移领域方法必须建立单独的 typed contract，并在 Main 实际操作入口验证授权。
