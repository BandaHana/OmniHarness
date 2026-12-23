# B3 Approval 与 Build 生命周期

## 1. 状态与授权

| 决定事件 | status | 作用 |
|---|---|---|
| approve | approved | 允许具体版本、摘要和当前 Runtime/workspace 策略的 Build |
| reject | rejected | 当前版本不能 Build，后续需新版本 |
| revoke | revoked | 该 approvalId 失效，活动执行收到取消 |
| supersede | superseded | 新版本产生后旧决定标记为被替换，保留历史 |

每个状态转换在主进程持久化为独立 ApprovalRecord。允许同一内容在撤销之后重新明确批准，新的 approvalId 使旧请求继续无效。旧版本状态由审批事件和 latestVersion 推导。Plan 修订开始时既有有效批准先被系统撤销；成功新版本生成后追加 supersede，当前版本等待用户批准。并发审批与修订在同聊天串行事务中比较 expected version/hash/approvalId。

## 2. 真实调用关系

```mermaid
sequenceDiagram
  participant U as User
  participant P as PlanReview or SidePanel
  participant M as ChatManager Main
  participant R as ProposalManager/Repository
  participant A as Native or Restricted ACP
  U->>P: Review v1
  P->>M: proposals.review(chatId, path)
  M->>R: Capture saved draft and return immutable snapshot
  R-->>P: Versions, hash, approval status
  U->>P: Approve v1
  P->>M: proposals.decide(ref, expected approval, scope)
  M->>R: Read, validate draft, append approval atomically
  U->>P: Build v1
  P->>M: chats.send(plan, ref, approvalId)
  M->>R: Verify before enqueue
  M->>R: Verify at runTurn start
  M->>M: Prepare workspace and checkpoint
  M->>R: Revalidate latest ref, source hash and active approval
  R->>M: Frozen full content and binding
  M->>A: Start engine using validated content
  U->>P: Revoke
  P->>M: proposals.decide(revoke)
  M->>R: Persist revocation
  M->>A: Abort authorization and active turn
```

## 3. 边界与失败行为

- `main/agent/manager.ts` send 不采用 renderer 传来的 Build 正文。主进程基于完整冻结正文生成实际用户消息。额外附件、mode、mentions、multitask 指令不属于该批准内容，因此 protected Build 拒绝这些附加字段。
- `runTurn()` 负责真实启动前的第二次/最终校验，排队消息保留 proposalRef。过期或已撤销的 queued Build 无法通过检查。最后在事务内同步调用启动回调，随后释放队列锁，允许用户撤销正在执行的任务。
- 审批 scope 绑定项目、聊天、Runtime 与 workspace 策略。对批准时尚未创建的 Worktree，允许本次 prepareWorktree 产生新绑定，并在 UserItem/Turn 持有实际 worktree ID。之后不同工作区或 Runtime 需新批准。
- Native runTool 在执行前和可能的 beforeApproval 前检查 proposalSignal。批准撤销使当前任务根信号、中断和等待批准的工具失效，子 Agent 继承信号。B2 OpenCode 的宿主 ACP 与 Bridge 已有活跃 signal 检查继续生效。
- 正常受保护 Build 结束也使授权信号失效，禁止 Event 自动续跑该批准。已经完成的操作、已经开始的文件调用、外部 OpenCode 自有命令仍可能产生结果。B3 不提供逐文件 scope 的授权、完整的执行代次或 OS 级隔离。
- 持久化批准来自主进程。Renderer 的本地状态、Build 按钮、聊天文字和旧 plan 路径均不能作为批准凭证。用户通过本地可信 Renderer 作出决定；B3 尚无抵御同 OS 用户任意修改应用数据的独立信任根。

## 4. 旧聊天兼容

普通不涉及 plan 的原版聊天继续执行，带 plan 路径的原版 Build 统一迁移到版本审阅。旧计划首次审阅保存 v1，经过显式批准后才能执行。已关联 proposal 或 plan.md 的聊天仅允许 Native Ask/Plan 或受保护 Build 进入 Agent，避免文本入口绕开方案审批。Native 原有 Ask/Plan 工具子集仍存在间接副作用限制，尚无 OS 安全边界。用户文件恢复、显式 Git 操作属于原有用户管理功能；B4 将进一步建立任务级治理及恢复规则。

继承方案上下文的 Fork 和 Side Chat 需要自己的新 Proposal；复制父聊天或源聊天历史不授予执行权。
