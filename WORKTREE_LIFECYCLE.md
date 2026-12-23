# B2 Worktree 生命周期

## 1. 实际绑定

复用 Galaxy Code 的 Git worktree add 和 Session.cwd。主进程 `manager.prepareWorktree` 对 OpenCode 强制以 worktree 为工作模式。此时任务标识采用聊天 ID，B3/B4 将引入正式 ExecutionTask。

绑定创建于应用 `userData/omniharness/worktrees/<workspaceId>`，分支名为 `galaxy/restricted-<workspaceId>`。独立 JSON 文件 `userData/omniharness/worktree-bindings/<workspaceId>.json` 通过现有 writeJsonAtomic 保存，Chat.worktree 同时引用绑定。

| 字段 | 意义 |
|---|---|
| workspaceId | 随机唯一工作树身份 |
| taskId / projectId / runtimeId | 关联聊天任务、项目及 opencode-acp |
| repoRoot / path | 原始 Git 仓库规范路径与独立检出路径 |
| branch / baseBranch / baseCommit | 工作分支、原分支及创建时固定提交 |
| rootDevice / rootInode | 绑定时真实目录对象身份 |
| createdAt / status | 创建时间；creating、ready、failed、retained |

主项目必须是有提交的单一 Git 仓库根目录。无 Git、未提交、子目录或错误的既有 Worktree 均明确拒绝。已有普通 Native Worktree 的聊天不会被重新绑定，用户可创建新的 OpenCode 项目聊天。Side chat 和非主 Agent 也不启动 Restricted OpenCode。

## 2. 生命周期图

```mermaid
flowchart TD
    U[OpenCode ordinary turn] --> V{Valid existing binding?}
    V -->|New chat| G[Validate project Git root and HEAD]
    G --> M[Persist creating manifest]
    M --> W[Create branch and worktree at fixed commit]
    W -->|Failure| F[Persist failed / stop]
    W -->|Success| R[Persist ready binding]
    V -->|Existing| C[Verify registered worktree]
    R --> C
    C -->|Invalid| F
    C -->|Valid| A[Start ACP with worktree cwd and fresh token]
    A --> E[Execute permitted host services]
    E --> S[End or cancel / revoke connection]
    S --> D[Retain checkout / review Diff]
    D -->|Next turn| C
    D -->|Delete chat| T[Retain worktree and manifest]
```

## 3. 重新验证与审阅

启动前检查登记记录、任务及项目 ID、root device/inode、Git worktree list、实际 repository toplevel、common Git directory 与当前分支。创建基准以实际 HEAD commit 固定，未提交内容不会复制。关闭、取消、错误与删除聊天均不自动合并或强制移除受限工作树。删除聊天后独立 manifest 状态为 retained；尚无统一的后台工作树浏览器。

既有 Review 的 Branch 选项针对 Restricted 工作树使用保存的 baseCommit 对比当前目录（含未提交及可见未跟踪文本文件）。显式用户 merge/update 仍使用 Galaxy 原版 Git 操作，自动执行逻辑不触发这些动作。

工作树登记与聊天存储之间若发生崩溃，保留 manifest 和实际目录供检查；暂不自动回收。创建时关闭 checkout hooks，并清理继承的 GIT_ 环境变量。Git 仓库自身的配置、checkout filters、共享元数据及外部运行时的操作仍可能产生副作用，不能把工作树当作系统级隔离。对已有本地聊天创建新的受限工作树时，重置旧目录的 checkpoint 引用以防错误恢复至新目录，保留原文件及聊天记录。
