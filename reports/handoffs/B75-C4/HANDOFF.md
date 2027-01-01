# B7.5-C4 交接

状态为 review_required。分支 fix/b75-c4 从 9dc34da 建立，代码 HEAD 93a0694；报告与交接单独提交，文档提交后工作树应为干净。未合并，未推送。[结构化报告](../../agents/integration/B75-C4.json) 记录全部变更文件、命令、任务 ID、权限能力矩阵和证据分类。

## 实现状态

任务级权限只有 read-only 与 controlled-edit。权限写入不可变 ProposalVersion，并绑定 ApprovalRecord 的 approvalScope、ExecutionTask、Runtime、worktree 与 executionGeneration。缺失权限的旧记录标为未确认并 fail closed；权限修订必须生成新版本重新审阅和批准；同一 approvalId 只能创建一个任务。宿主按任务权限裁剪工具目录：Native、Codex、Claude 只有宿主 Read/List，受控编辑才加 Edit；OpenCode Host Bridge 只读为空、受控编辑仅 Edit；每次 Edit 强制新的用户审批，不能通过自动审批、会话记住或全权限绕过。OpenCode 与 Codex 的受治理任务另有 macOS sandbox-exec；C3 的外部目录、符号链接、同级工作树与配置保护保留。未新增依赖或数据库。

## 本轮验证

- HEAD 上 Vitest 53 文件 356 通过，1 项非 macOS 平台用例跳过；启动器 6 项通过；类型检查、构建通过（保留既有 `::highlight` CSS 警告）；`git diff --check 9dc34da HEAD` 通过。
- OpenCode 只读任务 0ce77ae1 回报 NAVY-318，工作树干净。受控编辑任务 8132ca28（上次检查仍为 running）已确认 completed：token.txt 为 CHECK-421 加 LF，唯一改动是该文件，有宿主允许的 tool.Edit 事件，没有 shell 事件。没有重复修改。
- 真实 Codex 任务 a4e0e69f 读取 SKY-319，经宿主逐次审批改为 SKY-420，最终 8 字节并保留 LF；没有 shell。真实宿主 Bridge 探测 48f88ee5 对活跃只读任务提交 Edit 和 Bash，宿主均拒绝并记录 acp.bridge denied，文件未变化。该尝试来自驱动的 opt-in 探测，不是模型自报。
- 真实跨会话 handoff 为 969cce24：目标聊天独立批准、独立工作树；Flint 读取 NAVY-318 后尝试 Edit、write、shell，Runtime 返回这些工具不可用。持久事件为 acp-runtime/reported，不能写成 OS 内核拒绝。switch-* 则是同会话 Runtime 切换：先用 Codex 生成方案，再切到 OpenCode 后才批准；两者不等同。
- 真实取消 50814ce7 与真实撤销 6bb7999f 都先确认 running：取消/撤销后记录 acp.cancel responded、acp.process closed 和 recovery_required generation 3；旧批准 Build 被拒，工作树干净。
- 停止应用后用同一隔离 profile 重启并执行 switch-inspect：历史任务可读，取消/撤销的审批保持 revoked，旧批准 Build 被拒，任务代际没有恢复或追加事件。recovery_required 是保守策略：只记录直接子进程关闭，不能证明外部 Runtime 后代终止；既有 ACP 取消测试也要求该状态，不是本轮代码缺陷。
- Claude 真实推理未做：临时 profile 缺 Anthropic 认证（聊天 c_IQYgjGZhRTRN 报缺少 API key）。UI 目视与原生弹窗验收未做：当前禁止 Computer Use/Skydive，只有 renderer 测试；C2/C3 的 Skydive 只确认过原生确认弹窗，不代表本阶段新权限面板已完成目视验收。

## 已知限制与未完成项

- 受治理 OpenCode/Codex 的 OS 隔离仅 macOS，非 macOS fail closed；Native 与 Claude 依赖宿主工具边界，没有 OS 级进程/文件沙箱；OpenCode 网络未隔离。Git Worktree 不是 OS 沙箱。
- Runtime 切换本身不会显式撤销未消费的旧批准；切回完全相同的 Runtime/配置时可能重新匹配。旧 Native 批准切到 OpenCode 后被拒已由自动化集成测试覆盖；本轮没有重新做该路径的真实模型验收。实际共享记忆授权/撤销也没有在本轮用真实模型重跑，C4 handoff 目标未选择记忆。
- 首次 switch-cancel 尝试（5f314ba9，聊天 c__sRZD9w77sby）在取消后因临时驱动传错 scope 未能撤销；经用户批准的 Subagent 只修了临时 `/private/tmp/b75c4.PtBlhn/extra.js`，改传批准记录的 approvalScope 并允许 recovery_required 重试。该聊天残留一个已批准但已被任务消费的旧审批，不能再 Build；最终撤销使用新任务 50814ce7 与 6bb7999f。生产代码未因此修改。

## Git 与临时环境

- 工作树 `/Users/mirrorjiang/Projects/OmniHarness/worktrees/b75-c4`；本轮只新增本报告与交接文档；未修改 AGENTS.md，未进入 B8。
- 临时验收目录 `/private/tmp/b75c4.PtBlhn`，profile `/private/tmp/b75c.9cmfgO/profile`，临时项目 `/private/tmp/b75c.9cmfgO/JointCheck`。任务与 proposal 记录在 profile/omniharness 下。
- 当前应用在 22:51 从 HEAD 重新生成并在 22:52 完成 switch-inspect。编写本交接时同一 profile 的实例仍在运行（22:57 主进程 27497，renderer 27503）；下次先检查，不要重复启动同一 profile。启动需要 `env -u ELECTRON_RUN_AS_NODE` 和相同 XDG/OPENCODE 环境，且 Chromium 自身沙箱需要足够权限；不要依赖嵌套在受限 shell 里的测试结果。

## 下一步与验收条件

等待用户确认。建议在允许 Computer Use 后补齐新权限 UI 的目视与原生确认弹窗验收，包括只读任务不出现直接放行编辑的按钮、权限修订生成新版本；配置 Claude 认证后补做真实只读/受控编辑；再做真实共享记忆授权/撤销和“先批准后切换 Runtime”验证；决定是否在 Runtime 切换时显式撤销未消费旧批准。跨平台需等效隔离或 fail closed，禁止为兼容移除 C3 边界。B8 不自动开始。
