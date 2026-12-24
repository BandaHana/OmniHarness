# OmniHarness B6.1 审查整合交接

**状态** 审查整合完成，B7 待批准。

**任务** `phase-b6-audit-integration-01`

## 已完成

- 独立工作树 `worktrees/phase-b6-audit`，分支 `integration/phase-b6-audit`，从 `7d10db120d54d9cc6821f426d93371446e8c9e1d` 开始。
- Antigravity 的审查提交 `3db77c7` 与交接提交 `88ea6ce` 原样纳入。Codex 五份原始报告备份后以 `862277f79b2fe2d15974acb31aeca03f02646169` 纳入。该提交是本交接记录的已验证审查输入点。
- 两个原工作树、原始分支和 `main` 的既有 `AGENTS.md` 改动保留。本分支相对 B4/B5 仅增加报告与路线图。无生产代码或测试修改。
- 20 个产品问题已逐项归并，6 P0 / 7 P1 / 4 P2 / 3 P3。[整合报告](../../integration/B6_INTEGRATION_REPORT.md) · [B7 拟议路线图](../../integration/B7_PROPOSED_ROADMAP.md)

## 验证和未解决事项

- 正常 macOS 复跑 `npm test` 得到 **171/171**，三组 ACP 套件分别是 2/2、5/5、14/14。本机回环探针在默认沙箱显示 EPERM，在正常 macOS 环境可绑定。默认沙箱针对性复跑为 17/21，同四项复现，归类为环境限制。TypeScript 检查通过，B6.1 未复跑构建。
- 验证覆盖宿主代码和合成模型/ACP 对端。真实 Native Provider 和 OpenCode Runtime 尚未验收。需确认 Provider/模型、允许辅助请求、数据出站和费用上限，并确认 OpenCode 版本、路径或安装授权。
- 保留 CORE-01 TOCTOU、Native 部分补丁、ACP 自有工具权限及 Native 子进程委托效果边界。Git Worktree 提供目录和分支隔离。现场若无法确认终止，保持 Recovery Required；单任务硬费用上限仍未知。

## 下一会话入口与验收

1. 用户先审核 B7 路线图，单独决定真实 Runtime 验收与宿主产品工作的授权范围。两个真实 Runtime 可分别放行。使用独立应用数据、非敏感临时 Git 项目与适当 OS 限制。
2. 建议先完成 W1 的 Main 权威契约与宿主闭环。Agent A 负责 Main 与共享类型，Agent B 消费契约并复用现有 PlanReview、Composer、SidePanel 与 Monitor。没有单独批准之前保持现有 TS 方案权威。
3. 用正常 macOS 的 npm test、typecheck、Electron build 和隔离 Electron 流程验收修订、批准、事件刷新与恢复入口。后续真实验收逐操作对照版本、配置、预算及权限，只有实测路径可登记 live-tested。
4. Memory、跨 Runtime 交接与 ETA 按路线依赖推进。真实验收进入下一阶段前，以各 Runtime 的独立证据核对 ACP 边界、取消与任务工作区变化。

可在用户批准后开启新会话。当前阶段暂停。
