# B2 ACP 权限边界

## 1. 宿主文件接口

OpenCode Restricted 的 ACP initialize 发送 `fs.readTextFile:true`（当前 macOS 支持）、`fs.writeTextFile:false`、`terminal:false`。这些字段是宿主协议声明，实际限制来自 `engines/acp.ts` 中的 JSON-RPC 请求处理器。

| 请求 | 实际处理 |
|---|---|
| `fs/write_text_file` | 在 resolvePath、mkdir、writeFile 前抛出既有 RpcError -32601 |
| `fs/read_text_file` | 检查当前连接、活跃轮次、sessionId、任务及工作树身份，再调用 restrictedRead |
| `fs/read_file`、`fs/write_file`、其他未知 fs 方法 | 未实现，走默认 -32601 |
| `terminal/*` | 未实现，走默认 -32601 |
| `session/request_permission` | 只处理当前活跃会话。仅允许明确 allow_once，拒绝使用明确 reject 选项或 cancelled。审批不使用历史会话授权；宿主只证明自己的回答 |

无后端新协议字段。路径拒绝返回既有 JSON-RPC -32603，非法读取行范围返回 -32602。

另外，原版模型选项探测会创建不执行 prompt 的临时 ACP session。B2 将 OpenCode 的这一元数据入口改到应用创建的空临时目录，关闭所有宿主文件、Terminal 与 MCP 服务，不使用用户原始项目 cwd。用户显式登录操作属于独立帐户流程。实际开发 session 必须通过工作树绑定。

## 2. 文件读取实现

`restrictedRead.ts` 仅针对宿主 ACP 文本接口及 Restricted 项目指令读取。

1. 使用登记的 worktree canonical realpath、设备号和 inode，检查根目录仍为同一对象。
2. 对输入拒绝空值、NUL、外部路径语法、所有 `..`、`.git` 分量。以 Node path.relative/isAbsolute 判断规范化目标的位置。
3. 对每一级路径使用 lstat 检查目录及普通文件对象，拒绝所有符号链接、跨设备路径、硬链接和特殊文件；realpath 必须等于预期目标。
4. 使用 O_RDONLY | O_NOFOLLOW | O_NONBLOCK 打开文件，检查实际 FileHandle.stat 的设备号、inode、文件类型及链接数与先前观察一致。
5. 打开后与读取后复查路径链、根目录、描述符身份及文件大小、mtime、ctime；使用同一个描述符读取最多 5 MiB，检查长度后才返回内容。
6. RPC 返回前再次检查活跃连接。

macOS/Linux 使用 POSIX 路径与 O_NOFOLLOW。Windows reparse point、盘符及设备路径尚未可靠验证，Windows 宿主读取服务禁用，handler 也拒绝。

### 竞态的剩余限制

测试覆盖最终文件被替换、父目录被换成外部符号链接、工作树根目录被替换，均拒绝。Node.js 没有可移植的 descriptor-relative openat 逐级遍历接口。本实现采用对象一致性与前后复核，可拒绝被观察到的身份变化。拥有同一 OS 用户权限的并发进程若在多个检查之间协调目录重命名、链接、挂载或文件内容变化，仍存在无法完整证明的命名空间竞态。macOS 尚无经验证的完全原子路径解析保证。需要更强保证时须另行验证 OS 级隔离或受控的 descriptor-relative 实现。

## 3. Bridge 及权限答复

Restricted Bridge 在 register 过滤实际目录，在 tools/list 检查绑定，在 tools/call 检查 token 对应的宿主上下文、Runtime ID、聊天任务、工作树身份、活跃状态、信号、名称及注册列表，再由原 runTool 执行。只有 Ask/TodoWrite 可达。取消、轮末和 dispose 关闭旧连接的调用资格。每轮新 token，禁止将 Restricted Bridge handle update 到另一上下文。

身份来自主进程创建的连接和私有 loopback bearer token。同 OS 用户下其他进程若取得 token 或篡改进程内存，宿主无法提供进程级身份隔离。宿主仅处理收到的 ACP permission 请求，并不能证明外部程序遵循回答。合成对端的请求、拒绝和事件只验证宿主路径。

## 4. 外部能力与风险

| 路径 | 当前界限 |
|---|---|
| OpenCode 自有文件工具、Shell、插件和 MCP | 本机外部进程依其权限和自身配置执行，可能访问任意 OS 用户可访问路径。未真实验证 |
| OpenCode 启动配置 | 主进程强制使用 edit/bash ask、webfetch allow。配置的外部语义和覆盖顺序待真实验证 |
| 原始项目 | 正常任务 cwd 在独立 worktree；外部进程仍能通过绝对路径访问主项目及共享 Git 元数据 |
| 子进程终止 | 撤销宿主请求，原 RpcProcess 发送取消/终止；其后代进程是否完全退出未验证 |
| 用户界面服务 | 文件管理、Terminal、Git、附件及用户选中的上下文属于既有用户控制路径。ACP 没有这些 IPC 的直接调用接口 |
| 文件变化 | 固定基准 Git Diff 和既有 checkpoints 是执行后的观测；无法证明所有外部操作或前置批准 |

现有用户显式附件、历史对话和 inline mentions 仍可随聊天提供。Restricted 自动项目指令读取走受限读取；跳过原自动全局记忆与技能读取。用户选择的附件由既有附件逻辑提供，该逻辑不接受 ACP 文件服务请求。

Git Worktree 提供独立的工作目录和分支。操作系统安全沙箱尚未实现。
