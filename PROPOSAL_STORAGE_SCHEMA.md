# B3 Proposal Storage Schema

## 1. 文件布局

复用 Galaxy Code 的 app userData、JSON 和 writeJsonAtomic，保留独立授权记录，避免依赖聊天异步 flush 获得批准。

```text
userData/
  chats.json                         # 现有 Chat，包含 Main 写入的 proposalId 指针
  chats/<chatId>.json                 # 现有 UserItem，Build 保存 proposalBinding
  omniharness/
    proposals/<sha256(chatId)>.json   # 单聊天聚合
    worktree-bindings/                # B2 原有 Worktree
    worktrees/
```

一个 JSON 聚合包含 schemaVersion=1、proposal、versions 数组和 approvals 数组。文件名使用聊天 ID 的 SHA-256，避免用户传入路径。可变 proposal.latestVersion/status 是版本历史及决定历史的投影。版本与审批事件按逻辑追加；同一 JSON 通过原子替换保存，历史数组元素禁止修改、删除和重排。该形式使新增版本及旧 approval superseded 事件在一次写入中落盘。

### 内容示例（字段结构示意）

```json
{
  "schemaVersion": 1,
  "proposal": {
    "proposalId": "uuid",
    "projectId": "project-id",
    "chatId": "chat-id",
    "createdAt": "2026-12-23T00:00:00.000Z",
    "latestVersion": 1,
    "status": "awaiting-approval"
  },
  "versions": [
    {
      "proposalId": "uuid",
      "version": 1,
      "content": "# Complete plan\n",
      "contentHash": "<SHA-256 of normalized UTF-8>",
      "parentVersion": null,
      "createdAt": "2026-12-23T00:00:00.000Z",
      "createdByRuntime": "galaxy-native",
      "taskContext": {
        "sourceUserItemId": "user-id",
        "userGoal": "User request"
      }
    }
  ],
  "approvals": []
}
```

ApprovalRecord 保存 approvalId、proposalId、version/proposalVersion、contentHash、decision、status、decidedAt、approvedAt、approvedBy、approvalScope、previousApprovalId。`approvedAt` 仅在 approve 事件有值；reject/revoke/supersede 由 decidedAt 表示时间。scope 保存 chat/project/runtime/workspace policy 和既有 worktree identity。

## 2. 并发与原子性

`ProposalRepository.transaction(chatId, operation)` 使用每聊天 Promise 队列。读取、Zod schema 校验、历史哈希复算、expected version/hash/approvalId 比较、状态更新及写入在同一队列内进行。不同聊天聚合独立，可并行处理。同一应用使用 Galaxy Code 原有 Electron requestSingleInstanceLock。

版本号由锁内读取的最新记录加 1，批准与修订同时请求时按实际提交顺序处理。旧版本请求如果先到达，会在新版本追加时被 superseded；如果后到达，会因版本引用过期被拒绝。审批请求同版本也检查 expectedApprovalId。

writeJsonAtomic 使用同目录唯一临时文件（随机名称、排他打开）、完整序列化写入、关闭文件后 rename，失败清理本次临时文件。原记录通过原子替换保存，审阅后重新读取磁盘验证。中途退出遗留的临时文件不作为业务记录读取。进程退出与电源故障之间的持久性不同，当前没有实现文件和目录 fsync 的完整断电耐久保证。

## 3. 完整性和故障

- 全量解析严格 schema，检查版本连续性、parentVersion、proposalId/chatId/projectId、最新状态和审批引用、审批事件链。
- SHA-256 每次读取所有版本正文复算，验证失败抛出清晰错误。损坏记录不静默修复或覆盖。
- 审阅、审批、Build 读取保存草稿采用严格 UTF-8、统一换行、完整内容和普通文件描述符一致性检查。草稿不存在或变化时 Build 拒绝。
- Chat.proposalId 是冗余指针，用于识别记录缺失。聚合先提交，指针随后走原聊天存储；指针有值而聚合缺失时阻断重新导入。
- 历史聚合保留在应用私有数据目录，删除聊天不自动删除方案历史。聊天普通异步 flush 与独立聚合不是统一事务；中断后的任务启动事实需 B4 持久化 ExecutionTask。若同 OS 用户同时篡改正文、摘要及全部引用，普通本地哈希无法提供密码学真实性保证。

真实 Electron 重新启动的测试已验证 v1/v2 正文、父版本、旧审批 superseded 与最新拒绝状态。
