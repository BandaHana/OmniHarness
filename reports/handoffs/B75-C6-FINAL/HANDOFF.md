# B7.5-C6-FINAL 交接文档

结论：**READY TO MERGE — 建议正式合并**（状态：`review_required`，待项目所有者批准正式合并）。

独立分支：`fix/b75-c6-final`（基于 `fix/b75-c6` `a1c1fbd`）。未合并至 `main`，未推送至 GitHub，未修改 `AGENTS.md`，未启动 B8。

## 1. 最终修复内容

1. **P0 审批与 Runtime 切换并发 Bug 修复（`80d3c42`）**
   - 复现：在未修复基线 `a1c1fbd` 上直接复现 `results: ["fulfilled", "fulfilled"]`、`currentRuntime: "codex-app-server"`、`approvalRuntime: "galaxy-native"`、`approvalStatus: "approved"`、`canBuild: false`。
   - 根因：`ChatManager.decideProposal()` 在检查 `revisionReservations` 后异步执行 `await this.proposals.getDocument(chatId)`，未持有会话级互斥锁；期间并发 `manager.update(chatId, { modelKey })` 先完成 `revokeUnusedForRuntimeChange()`（此时无批准记录返回 `null`）并切换至新 Runtime；随后 `decideProposal()` 用先前求值的旧 `ProposalContext` 写入旧 Runtime 的 `approved` 记录。
   - 修复：
     - `galaxy-code/src/main/agent/manager.ts`：引入按会话 FIFO 异步互斥队列 `withChatLock(chatId, ...)` 替代零散的 `revisionReservations`，覆盖 `decideProposal`、`update`、`reviseProposalPermission`、`reviseProposal`、`send`、`prepareHandoffWorkspace`、`deliverHandoff`；`prepareHandoffWorkspace`/`deliverHandoff` 保留 `chatLocks.has(targetId)` 并发立即拒绝语义；`update()` 检查队列中受治理任务并保持撤销落盘失败 fail closed。
     - `galaxy-code/src/main/omniharness/collaboration/proposalManager.ts`：支持 `ProposalContextSource`（静态或动态 getter），在事务内重新求值上下文，并在 `decide()` 与 `withApproved()` 的异步 `readDraft()` 之后再次核对当前 Runtime/工作区 scope。
     - `galaxy-code/tests/main/omniharness/runtimeSwitchRevocation.test.ts`：新增 10 类可控并发与屏障测试（共 17 个用例），并修复测试收尾未等待 `runTurn` 落盘导致偶发 `afterAll ENOTEMPTY` 的问题。
2. **P1 公开验收证据脱敏（`cdc8e21`）**
   - 将 `reports/evidence/B75-C6/c6-live-phase1.json` 与 `c6-05-memory-live.json` 中的本机用户路径替换为 `<HOME>/`。
   - 全仓库与历史提交扫描：**未发现**真实 API Key、Token、私钥、邮箱或 `fingerprint.key`。
   - 说明：旧 Git 历史提交（`a1c1fbd` 及早期 C4/C5 提交）及旧 C6 截图中仍含本机用户名/路径；后续脱敏提交无法抹除旧历史。

## 2. 验证证据摘要（全部基于最终代码提交 `80d3c42`）

- **修复前并发复现**：`reports/evidence/B75-C6-FINAL/repro-before-fix.txt`（exit 1，稳定复现）。
- **修复后并发测试**：`17/17 passed`（`reports/evidence/B75-C6-FINAL/concurrent-after-fix.txt`）。
- **20 次重复运行（全新安装依赖）**：`20/20 passed`，`0 failed`（`reports/evidence/B75-C6-FINAL/repeat-20.json`）。
- **全新联网安装与验证（干净 `git archive` 导出，无 symlink）**：
  - `npm ci`：`added 712 packages, audited 713 packages in 28s`，exit 0（提示 27 个上游 audit 建议，未擅自升级）。
  - `npm run typecheck`：exit 0。
  - `npm test`：**58 passed | 1 skipped (59)，394 passed | 2 skipped (396)，0 failed**，exit 0。
  - `npm run build`：exit 0（仅嵌套沙箱下 Swift 缓存非致命警告及 CSS `::highlight` 警告）。
  - `node --test tests/open-omniharness.test.mjs`：**6/6 passed**，exit 0。
- **独立启动验收**：
  - `./"Open OmniHarness.command"` 准确指向干净副本 `galaxy-code/`，`computer-helper.swift` 零报错编译，Vite 渲染服务 HTTP 200，Electron 主进程成功拉起。
  - 隔离 `--user-data-dir` 启动构建产物通过 CDP 验证渲染无阻塞异常，全部入口（新建对话、智能体监控、项目记忆、工作区、先对齐方案、Galaxy Native、制定实施计划、打开设置）正常显示。脱敏截图见 `reports/evidence/B75-C6-FINAL/standalone-launch.png`。
- **临时合并演练**：与 `main` (`ebfd2a5`) 共同祖先 `69ca435`，**0 个重叠文件**（纠正原 C6 `INTEGRATION_PLAN.md` 误报 `AGENTS.md`/`README.md` 冲突）；`git merge --no-commit --no-ff` 零冲突通过，`main` 文档与 `B75-DOCS-SYNC-20270101` 完整保留，合并后 `galaxy-code` 树哈希与 `80d3c42` 完全一致（`290922dc0a8b7c73364d15c57fcc78c54d2ad3d6`），启动器测试 6/6 通过。

## 3. 安装与启动方式

```sh
cd <REPO_ROOT>/galaxy-code && npm ci
cd <REPO_ROOT> && ./"Open OmniHarness.command"
```

启动终端打印的应用路径应指向根目录 `galaxy-code/`。

## 4. 最新 Git 提交

- 基线：`fix/b75-c6` (`a1c1fbd`)
- 核心修复：`80d3c42` — `fix(governance): serialize approval and runtime switch decisions`
- 证据脱敏：`cdc8e21` — `chore(evidence): sanitize local paths in B75-C6 evidence`
- 文档与证据：紧随其后的 `docs(c6-final)` 提交（`B75-C6-FINAL.json`、`HANDOFF.md`、`MERGE_CHECKLIST.md`、`reports/evidence/B75-C6-FINAL/`）

## 5. 剩余问题与 B8 延后项

- **P0/P1 阻塞**：无。
- **留待 B8（P2）**：
  - 原生交接确认框直接展示完整 JSON 较长。
  - Auto 模式只读工具去重（`workspaceRead`/`inferredReadKind`）暂缓。
  - 非阻塞性 CSS `::highlight(comment-mark)` 与沙箱下 `computer-helper.swift` 警告。
  - `npm ci` 提示的 27 个上游依赖 audit 项（独立依赖维护周期处理）。
  - Claude Agent SDK 真实推理验证（用户已批准跳过，维持 `unverified` 标识）。
  - 平台边界：Codex/OpenCode 受治理隔离仅限 macOS；OpenCode 网络未隔离；Native/Claude 无 OS 沙箱。

## 6. 合并结论

**具备正式合并至 `main` 的全部条件**。详见 [MERGE_CHECKLIST.md](MERGE_CHECKLIST.md) 与 [B75-C6-FINAL.json](../../agents/integration/B75-C6-FINAL.json)。本阶段已完成并停止，等待项目所有者确认合并。
