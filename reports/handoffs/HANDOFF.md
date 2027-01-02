# 当前交接 · WORKFLOW-DEV-01

本次从 `c225660` 开始，规范调整提交为 `5fa512e`。没有改动应用代码。以 [开发规范](../../AGENTS.md) 和 [本次报告](../agents/integration/WORKFLOW-DEV-01.json) 为准。合并和发布状态请核对 Git 与远端 main。

## 当前工作方式

所有 Agent 共用根目录的 dev，由协调者统一交付到 main，仅推送 main。已清理 10 个额外工作树和 26 个旧本地分支。清理前保存全部分支和个人文件，旧统一工作树的改动已与归档版本逐项核对。保留历史报告、证据及标签。旧交接可在 c225660 的 reports/handoffs/ 中查阅。下次任务完成后直接替换本文件。

启动器测试 6/6 通过。此次仅调整规范和工作区，未运行应用全量回归。模型分工由调用方执行，开工前确认 Luna 或 Sol 的实际版本及 High 档位。

## 最近的产品验收

B7.5-C6-FINAL 和 AUTO-READ-FIX-FINAL 已集成至 c225660。上轮记录为 Vitest 404 通过、2 跳过。真实 Antigravity 在 Auto 下连续 6 次工作区读取为零审批，时间线 6 条。越界及编辑拒绝证据来自最后一次标题限制前的复验。未做桌面人工点击验收。

- [AUTO-READ-FIX-FINAL 报告](../agents/integration/AUTO-READ-FIX-FINAL.json) · [验收摘要](../evidence/AUTO-READ-FIX-FINAL/verification-summary.json) · [只读记录](../evidence/AUTO-READ-FIX-FINAL/live-after-fix-final-reads.json)
- [B7.5-C6-FINAL 报告](../agents/integration/B75-C6-FINAL.json)

Claude 真实推理仍未验证，保留强提醒。受治理的 Codex 和 OpenCode 仍要求 macOS。B8 尚未获批，不自动启动。获批后从低风险任务开始，验收方案绑定、审批与撤销、取消恢复、事件记录和实际文件差异，保留外部开发环境作为后备。
