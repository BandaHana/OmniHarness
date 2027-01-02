# B7.5-C6-FINAL 正式合并清单

> [!IMPORTANT]
> 本清单基于隔离临时仓库的合并演练生成。**当前尚未对 `main` 执行正式合并，未向 GitHub 推送，未删除任何历史分支或工作树。**

## 1. 推荐源分支与提交

- **源分支**：`fix/b75-c6-final`
- **代码提交**：`80d3c425a29c8332e9362a2d9a45f4947c489f8d`（`fix(governance): serialize approval and runtime switch decisions`）
- **证据脱敏提交**：`cdc8e21dbffc58ed446858a43689ee8613d15a16`（`chore(evidence): sanitize local paths in B75-C6 evidence`）
- **文档与最终证据提交**：分支 HEAD（紧随 `cdc8e21` 的 `docs(c6-final)` 提交）
- **已包含基线**：完整包含 `fix/b75-c6` (`a1c1fbd`) 及此前 B4–B7.5-C5 全部提交。

## 2. 推荐目标分支与提交

- **目标分支**：`main`
- **当前提交**：`ebfd2a5`
- **共同祖先**：`69ca4354f84db19eb1b525b550e436a88e4885d9`

## 3. 是否存在冲突

- **零冲突（0 个重叠文件）**。
- **纠正说明**：原 C6 `INTEGRATION_PLAN.md` 误将 `AGENTS.md` 与 `README.md` 标注为双侧冲突。经 `comm -12` 与隔离仓库 `git merge --no-commit --no-ff` 实测：`main` 自 `69ca435` 起仅修改 4 个文档文件，与 `fix/b75-c6-final` **无任何重叠文件**，自动合并退出码为 0。

## 4. 需要保留的文件

| 文件 / 目录 | 来源 | 校验状态（演练已验证） |
| --- | --- | --- |
| `AGENTS.md` | `main` | SHA-256 与 `ebfd2a5` 完全一致（`b77b72df...`） |
| `README.md` | `main` | SHA-256 与 `ebfd2a5` 完全一致（`8c8f06a0...`） |
| `reports/agents/integration/B75-DOCS-SYNC-20270101.json` | `main` | 完整保留 |
| `reports/handoffs/B75-DOCS-SYNC-20270101/HANDOFF.md` | `main` | 完整保留 |
| `galaxy-code/**` | `fix/b75-c6-final` | Git tree 与 `80d3c42` 完全一致（`290922dc...`） |
| `Open OmniHarness.command` | `fix/b75-c6-final` | SHA-256 与 `80d3c42` 完全一致（`7d000ff7...`） |
| `candidates/`、`snapshots/`、历史分支/工作树 | 保持不变 | 短期只读保留，不自动删除 |

## 5. 合并后的启动方式

在仓库根目录执行：

```sh
cd galaxy-code && npm ci
cd .. && ./"Open OmniHarness.command"
```

启动终端打印的路径必须为仓库根目录下的 `galaxy-code/`（不再默认指向 `candidates/custom-api-setup`）。

## 6. 建议的 Git 合并命令（待项目所有者确认后执行）

```sh
# 1. 确认 main 工作树状态，不要误提交未跟踪文件（bugreport.md、image.png、candidates/）
git status

# 2. 创建合并前安全回退标签
git tag pre-c6-final-merge ebfd2a5

# 3. 保留完整历史的 --no-ff 合并（禁止 rebase 改写历史或强推）
git merge --no-ff fix/b75-c6-final -m "merge: integrate B7.5-C6-FINAL into main"
```

## 7. 合并后最小验证清单

- [ ] `git diff --check` 无空白或冲突标记错误。
- [ ] `node --test tests/open-omniharness.test.mjs` 通过（期望 6/6）。
- [ ] 在 `main` 根目录确认 `cd galaxy-code && npm ci && npm run typecheck && npm test && npm run build` 通过（或若未重新安装则至少确认 `galaxy-code` tree hash 仍为 `290922dc0a8b7c73364d15c57fcc78c54d2ad3d6`）。
- [ ] 双击或运行 `./"Open OmniHarness.command"`，确认打印目录为根目录 `galaxy-code/` 且主界面正常打开。
- [ ] 核对未误提交 `bugreport.md`、`image.png`、`candidates/`。

## 8. README.md 和 AGENTS.md 后续更新建议

合并完成后（单独的文档更新提交）：

- `README.md`：移除「这些改动尚未合并到 `main`」及 `fix/b75-c4` 试用链接，改为直接从 `main` 克隆安装并运行 `./"Open OmniHarness.command"`；更新测试数量（394 passed, 2 skipped）与 C6-FINAL 状态，继续注明 Claude 未经真实验证与平台边界。
- `AGENTS.md`：将第 12 节「Current Development Strategy」中 `B7.5-C4 is awaiting review` 更新为合并后的 `main` 状态与 B8 准入边界。

## 9. 出现异常时的回退方式

- **未推送前**：`git reset --hard pre-c6-final-merge`（保留 `fix/b75-c6-final` 与全部历史分支）。
- **已推送后**：`git revert -m 1 <merge-commit>`（禁止强推重写历史）。
- **应急旧版启动**：`./"Open OmniHarness.command" candidates/custom-api-setup`。

## 10. 是否推荐正式合并

- **推荐结论：推荐正式合并（READY TO MERGE）**。
- **提醒**：
  1. 历史提交（`a1c1fbd` 及更早 C4/C5 提交）与旧 C6 截图中仍含本机用户名/路径（无真实密钥/凭据）；若需在推送公开仓库前彻底抹除历史用户名，请在推送前单独决定。
  2. `npm ci` 提示 27 个上游依赖 audit 提示，建议在独立依赖维护任务中处理。
  3. 合并与推送需由项目所有者亲自确认执行，B8 开发需单独授权。
