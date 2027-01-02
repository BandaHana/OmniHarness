# B7.5-C6 集成计划（仅供评审，尚未执行合并）

> [!IMPORTANT]
> 本计划仅完成只读差异分析与合并方案设计。**禁止在本阶段实际合并至 `main`、删除旧分支/工作树或改动现有主工作区启动入口。**

## 1. 推荐集成分支

- **源分支**：`fix/b75-c6`（工作树 `/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c6`，基线 `fix/b75-c5` `e439dac`）
- **目标分支**：`main`（当前 `ebfd2a5`）
- **代码提交**：`756d655`、`8211f1d`、`0b3e225`（外加紧随的 `docs(c6)` 提交）

## 2. `main` 与 `fix/b75-c6` 差异分析

- 自共同祖先（merge-base）`69ca435` 起：
  - `main` **仅修改 4 个文档文件**：`AGENTS.md`、`README.md`、`reports/agents/integration/B75-DOCS-SYNC-20270101.json`、`reports/handoffs/B75-DOCS-SYNC-20270101/HANDOFF.md`。
  - `main..fix/b75-c6` 共涉及 **219 个文件**（+26,791 / -2,570），涵盖 B4 执行治理、B5 事件、B6 项目记忆、B7 UI、B7.5 交接与权限治理、C5 Claude 实验性提示以及 C6 全部修复与报告。
- **代码冲突**：**零代码文件冲突**。`galaxy-code/package.json` 与 `package-lock.json` 无冲突。

## 3. 冲突风险与需要保留的文件

| 文件 | 冲突风险 | 建议处理方式 |
| --- | --- | --- |
| `AGENTS.md` | 高（双侧修改） | **保留 `main` 最新版**（开发规范与当前阶段描述以 `main` 为准，合并后再按需新增 C6/B8 状态说明，不回退为开发分支旧版）。 |
| `README.md` | 高（双侧修改） | **以 `main` 中文说明为基底**，将试用分支与验收数据更新为合并后的 `main` 状态（指向根 `galaxy-code/` 与最新测试结果）。 |
| `Open OmniHarness.command` | 低 | **采用 `fix/b75-c6` 版本**（默认优先启动根目录 `galaxy-code/`，缺失时回退 `candidates/`）。 |
| `reports/handoffs/B75-DOCS-SYNC-20270101/` 与 `reports/agents/integration/B75-DOCS-SYNC-20270101.json` | 无/保留 | **保留 `main` 上的历史记录**，不覆盖历史报告。 |
| `galaxy-code/**`、`tests/open-omniharness.test.mjs` | 无 | **全部采用 `fix/b75-c6` 版本**。 |

## 4. C6 功能与 Dogfood 移植完整性

- 包含完整的 B4–B7.5-C6 全部功能（执行治理、事件、记忆、意图预览、任务权限、Runtime 自动撤销方案 A、Claude 全入口风险提示、配置指纹持久化、跨 Runtime 交接）。
- `fix/b75-dogfood` (`1261602`) 已安全移植：上下文窗口识别与诚实展示、工作前对齐提示、`PlanReview.tsx` 手工合并、MCP `readOnlyHint` 与严格 `isBridgeCall`。暂缓 `workspaceRead`/`inferredReadKind`（安全评估结论见 `HANDOFF.md`）。

## 5. 默认应用启动方案与旧快照处置

- **默认启动入口**：合并后 `Open OmniHarness.command` 默认启动根目录 `galaxy-code/`（已在干净 `git archive` 导出中验证无跨工作树或旧 `candidates/` 硬编码依赖）。
- **旧 `candidates/` 与 `snapshots/`**：建议**短期保留只读归档**（不自动删除），方便回退比对早期自定义 API 预览版；待 `main` 上新目录全新 `npm ci` + 有限期 Dogfooding 稳定后，再由项目所有者单独决定清理。
- **历史开发分支与工作树**：保留 `fix/b75-c2/c3/c4/c5/c6`、`fix/b75-dogfood`、`archive/local-previews` 作为只读回退基线，不自动删除。

## 6. 推荐合并方式

推荐在项目所有者批准后，使用 **保留完整历史的 `--no-ff` 合并提交**（禁止 rebase 改写历史或强推）：

1. 在 `main` 上先确认工作树干净（妥善处置未跟踪的 `bugreport.md`、`image.png`、`candidates/`，不误提交）。
2. 为当前 `main` 打回退标签（例如 `git tag pre-c6-merge ebfd2a5`）。
3. 创建临时集成审查分支或直接在 `main` 上执行 `git merge --no-ff fix/b75-c6`。
4. 按第 3 节解决 `AGENTS.md` 与 `README.md` 文档冲突（其余代码无冲突）。
5. 核对 `git diff --check` 与 `galaxy-code` 依赖，完成第 7 节回归后再提交合并提交。

## 7. 合并后回归测试清单

- [ ] 在独立新目录执行一次**全新联网 `npm ci`**（补齐 C6 未执行的全新安装验证）。
- [ ] `cd galaxy-code && npm test`（期望 0 failed）。
- [ ] `cd galaxy-code && npm run typecheck && npm run build`。
- [ ] `node --test tests/open-omniharness.test.mjs`。
- [ ] 双击或运行根目录 `./"Open OmniHarness.command"`，确认打印路径为根目录 `galaxy-code/`。
- [ ] 在隔离测试项目中抽查一次：Codex 只读、Runtime 切换撤销确认弹窗、Claude `/side` 取消保留输入、记忆共享弹窗。

## 8. 回退方案

- 若合并后发现阻断性回归：
  - 未推送时：`git reset --hard pre-c6-merge`（或在本地回退合并提交）。
  - 已推送时：`git revert -m 1 <merge-commit>`（保留历史，不强推）。
- 用户原有开发项目数据与 `candidates/` 归档不受影响，可随时显式通过 `./"Open OmniHarness.command" candidates/custom-api-setup` 启动旧版作为应急回退。

## 9. 是否建议批准合并

- **建议结论：建议批准合并审查与合入 `main`（采用 `--no-ff` 并按第 3 节保留 `main` 文档）**。
- 依据：所有 P0 问题均已修复并经真实 Electron 回归闭环（含此前阻塞的 C6-05 原生记忆弹窗 A/B/C/D 和 C6-04 重启指纹稳定性）；`main` 侧零代码冲突；全量测试 384 passed / 0 failed。
- **提醒**：合并后需补跑一次全新联网 `npm ci`，并继续保留 Claude 未经真实验证标识；B8 正式开发仍需项目所有者单独授权。
