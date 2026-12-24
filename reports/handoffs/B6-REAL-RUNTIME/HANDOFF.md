# B6 真实 Runtime 验收准备审查交接

**任务** `phase-b6-real-runtime-readiness-01`  
**状态** 离线审查完成。真实 Runtime 验收待授权。

## 基线和交付

- 审查工作树 `worktrees/phase-b4-b5-integration`，分支 `integration/phase-b4-b5`。代码验收提交是 `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd`，HEAD `7d10db120d54d9cc6821f426d93371446e8c9e1d` 只追加 B4/B5 证据与交接。两个 Agent 的提交均在集成历史。
- 审查前集成工作树干净，结束时五份报告和交接文件待审阅、未提交。主工作树 `main` 指向 `13507b6`，其 `AGENTS.md` 为既有改动。无生产代码或 API 设置变更。
- 63 条能力清单、源码路径、历史与本轮证据分级详见 [准备审查](../../runtime-validation/B6_READINESS_REPORT.md) 与 [机器报告](../../runtime-validation/B6_READINESS_REPORT.json)。

## 实际验证和阻塞

- 本机 macOS arm64、Node 24.15.0、Electron 41.10.7。Electron 二进制 Run-as-Node 模式可执行。TypeScript 与 Electron build 通过。B4/B5 历史 171/171 和真实 Electron IPC 验收带有合成模型响应。
- 本轮 `npm test` 为 167/171。四项 ACP fixture 回归在 Bridge 回环监听被沙箱以 `EPERM` 拒绝后失败。CORE-01 20/20、Restricted Read 12/12、Restricted Worktree 4/4 通过。相关 ACP 测试已暂停。
- Native 的批准任务、事件与工作区路径有宿主证据。标准 Galaxy 配置位置未发现 Provider 设置，Codex 认证文件仅确认存在，实际登录有效性和模型权限未验证。当前不能确认 Native 已具备真实模型运行条件。
- 未找到可执行的 OpenCode 或可用管理安装，当前版本、启动、initialize、session/new 和 Bridge 的真实兼容性未知。历史握手只作为旧环境的协议证据。未执行真实模型、凭据刷新或第三方会话请求。

## 应保留的边界

- 继续保留 CORE-01 的路径创建/删除 TOCTOU 和 Native 多文件 patch 部分应用风险。取消后检查实际文件。
- 保留 Restricted ACP 宿主写入硬拒绝、工作树文本读与 Ask/TodoWrite 白名单。自有读写、shell、插件和子进程由 OpenCode/OS 控制。Worktree 仅提供目录与分支隔离。
- 废止旧任务代次。终止未确认时保留 Recovery Required。宿主事件、外部自报与工作区检查点分别取证。普通运行期间 Monitor 自动刷新、历史能力详情和安全续跑仍有缺口。

## 下一次会话的验收条件

1. 获得用户确认的 Provider/模型、费用上限、辅助调用范围与数据外发范围，确认 OpenCode 路径或安装授权及版本。验证环境用独立应用数据、无敏感文件的临时 Git 仓库，并按需要限制 OS 权限。
2. 在允许本地回环且限制外网的环境复跑失败的 ACP 回归。确认真实版本、initialize、session/new、绑定 cwd、Bridge 工具列表及连接清理，暂不发送模型 prompt。
3. 经单独批准后，验证 Native 与 OpenCode 的流式响应、已批准 Build、受控路径拒绝与撤销、事件、Diff 和取消恢复。OpenCode 自有操作按实际强制责任记录。审批或路径行为偏离预期时立即停测。
4. 只为当前真实版本、配置、实际操作范围内完成的测试登记 live-tested。保留用量、事件顺序和工作区变化证据，持续区分宿主与真实 Runtime 验证。

可以开启新的会话读取 [准备审查](../../runtime-validation/B6_READINESS_REPORT.md) 与本交接。当前会话在此暂停，等待用户授权。
