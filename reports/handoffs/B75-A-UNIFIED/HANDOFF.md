# OmniHarness B7.5-A 统一版本整合交接文档（HANDOFF）

## 1. 整合版本位置与 Git 状态

- **独立工作目录**：`/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-unified`
- **整合应用目录**：`/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-unified/galaxy-code`
- **Git 分支**：`integration/b75-unified`（基于 `main` 的 `69ca435` 切出，**未合并回 `main`，未推送 GitHub**）
- **原始版本保护**：
  - `candidates/custom-api-setup/`：**原封未动**（仅通过 APFS `cp -cR` 克隆 `node_modules` 与 `rsync` 源码）
  - `candidates/ui-03-redesign/`：**原封未动**
  - `snapshots/custom-api-setup.patch` 与 `snapshots/ui-03-redesign.patch`：**原封未动**
  - 根目录 `AGENTS.md`（原有未提交修改）：**原封未动**

## 2. Commit 历史（全部位于 `integration/b75-unified`）

| Commit | 内容 |
|---|---|
| `efcbc16` | 建立 `custom-api-setup` 完整功能基线（含 2026-12-30 设计原则更新及强制追踪 `tests/renderer/release/`） |
| `2801fe4` | **Batch 1**：迁入 `styles.css` 与 `ui.tsx` 的 Antigravity Blue 主题 Token、`.omni-composer-dock`、精简版 aurora、控件圆角/边框/阴影，保留 `.skeleton` / `Skeleton` |
| `a34e7af` | **Batch 2**：合并 `App.tsx`、`Sidebar.tsx`，直接迁移 `SidePanel.tsx`、`NewTabPage.tsx`、`SessionCard.tsx` |
| `f6d61d3` | **Batch 3**：手工合并 `Composer.tsx`（保留 Codex `['plan', 'ask']` 限制），直接迁移 `SubscriptionPicker.tsx`、`Timeline.tsx`、`Tools.tsx` |
| `d299f3a` | **Batch 4**：合并 `PlanReview.tsx` 与 `IntentPreviewPanel.tsx`（保留骨架屏与不可变方案版本审批） |
| `3476d4e` | **Batch 5**：合并执行监控 8 个组件（保留 4 Runtime 筛选/显示名、无左彩条、骨架屏、真实后端绑定） |
| `3cabee4` | **Batch 6**：合并 `ProjectMemoryDialog.tsx`（保留 `MemoryRuntimeId` 与 4 Runtime 共享及加载期禁用保护） |
| `bf59343` | **Batch 7**：`Settings.tsx` 强调色统一为 `Default (Antigravity Blue)`，用 `useT()` 完成自定义 API 全套中文化，新增 `tests/renderer/ui/b75UnifiedRegression.test.ts` |
| `c701773` | **Batch 8**：更新分支内 `Open OmniHarness.command` 与 `tests/open-omniharness.test.mjs`，清理 `Settings.tsx` 最后一处旧 `Mineral Teal` / `矿物青` 标签 |

## 3. 冲突裁决与已保留功能

按照用户批准的 3 项决策执行：

1. **以生成时间最晚者（2026-12-30 版本 A）为主版本**：
   - 保留 `tests/renderer/ui/designPrinciples.test.ts` 全部约束：不引入 `.omni-tl-*`、`.omni-lifecycle-step`、`border-left: 3px` 及 `Settings.tsx` 嵌套 `<Modal>`；保留 `<Skeleton>` 骨架屏、`TaskList` 整行点击与仅异常徽章、打开设置自动关闭 `ProjectMemoryDialog`、简洁欢迎标题 `开始一个新任务`。
   - 完整迁入版本 B 不违背上述原则的 Antigravity Blue 浅/深色主题（`#1a73e8` / `#8ab4f8`、`#f8fafc` / `#161920`、`#eaf1fb` / `#212838`）、`.omni-composer-dock` 聚焦光环、按钮/弹窗圆角阴影及 6 个无冲突中文组件。
2. **自定义 API 设置界面中文化**：
   - 使用既有 `useT()` 完成 `CustomProviders`、`CustomProviderRow`、`ProviderKeyRow`、`ProvidersSection` 中文化（保留 `API`、`Base URL`、`API Key`、`Model ID`、`HTTP`、`HTTPS`、`OpenRouter` 等技术术语与 Node SSR 英文契约）。
3. **后端与安全边界零改动**：
   - `git diff --stat efcbc16..HEAD -- galaxy-code/src/main galaxy-code/src/preload galaxy-code/src/shared` 输出**完全为空**。
   - 完整保留：不可变 Proposal 审批绑定、ExecutionTask 绑定、Runtime/Worktree 身份校验、取消失效、OpenCode B2 Restricted ACP、Codex App Server 受控 Build、Claude Agent SDK 受控 Build、自定义 API URL 校验/模型发现/路由/持久化。

## 4. 验证结果（区分测试类型）

- **TypeScript 类型检查（Unit/Static）**：`npm run typecheck` 通过（0 错误）。
- **Electron 生产构建（Build）**：`npm run build` 通过（`out/main`、`out/preload`、`out/renderer`，9.61s）。
- **单元测试与集成测试（Unit/Integration）**：
  - 沙箱内 `npm test`：45/48 文件、327/330 测试通过；仅 3 个 loopback ACP 测试因沙箱禁 `127.0.0.1` 失败（与基线完全一致）。
  - 沙箱外单独复跑该 3 个测试文件（`proposalIntegration.test.ts`、`restrictedBridge.test.ts`、`engineObservation.test.ts`）：27/27 全部通过。
  - **合计：48/48 测试文件、330/330 测试全部通过**（包含新增的 5 项 `b75UnifiedRegression.test.ts`）。
- **启动脚本测试**：`node --test tests/open-omniharness.test.mjs`：**6/6 通过**。
- **真实 Electron 界面冒烟与截图核验（Manual/Automated Electron 41.10.7）**：
  - 验证项全部通过：`lang="zh-CN"`、零控制台报错、无横向溢出（`1280x820` 与 `980x680`）、亮色/深色 Antigravity Blue Token 真实生效、自定义 API 中文化添加表单完整呈现且 `modalCount: 0`、执行监控面板正确显示全部 4 个 Runtime 诚实状态。
- **未验证项（Not Run）**：
  - 真实付费云端 API（OpenAI/Anthropic/OpenRouter/自定义公网端点）推理调用。
  - 真实外部 CLI（OpenCode / Codex / Claude）登录与端到端交互。
  - 上游 `scripts/golden-path/electron-probe.mjs` 存在闭包序列化 Bug（`ReferenceError: rendererProbe is not defined`），未在本任务范围修复。

## 5. 启动方式

在 `worktrees/b75-unified/` 下：

```sh
# 默认启动整合后的 galaxy-code/
./"Open OmniHarness.command"

# 显式参数仍可启动原始候选版本（指向根目录绝对路径）
./"Open OmniHarness.command" /Users/mirrorjiang/Projects/OmniHarness/candidates/custom-api-setup
./"Open OmniHarness.command" /Users/mirrorjiang/Projects/OmniHarness/candidates/ui-03-redesign
```

或直接开发启动：

```sh
cd /Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-unified/galaxy-code
npm run dev
```

## 6. 已知限制与回退方案

- **已知限制**：
  - `galaxy-code/.gitignore` 存在未锚定的 `release` 规则，会误忽略 `tests/renderer/release/`；已在基线提交中通过 `git add -f` 显式追踪，后续修改时需注意保持追踪。
  - 未经用户批准，未合并 `main`、未修改根目录 `Open OmniHarness.command`、未推送 GitHub。
  - 文件浏览器、Monaco Editor 等上游组件仍保留英文与原生交互，仅统一了主题 Token；本次不引入新的 i18n 依赖。
- **回退方案**：
  - 任一批次可精确 `git revert <commit>`；
  - 完整放弃整合只需移除 worktree（不会影响根目录 `main`、`candidates/`、`snapshots/` 与 `AGENTS.md`）。

## 7. 下一阶段（审阅与合并 `main`）验收条件

1. 用户在本地真实打开整合版应用，手动核验项目切换、自定义 API 保存/模型发现、Plan → 修订 → 审批 → Build、Execution Monitor、Project Memory 与 Git/Terminal 交互。
2. 如需切换全局默认版本，再由用户决定将 `integration/b75-unified` 合并至 `main`（或更新根目录启动入口），并决定是否保留或归档 `candidates/`。
3. **本阶段到此停止，未自动进入 B8。**
