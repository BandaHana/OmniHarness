# OmniHarness B6.1 审查整合与验证

**结论** 两个 Agent 的离线审查交付完整。正常 macOS 环境 171/171 测试通过。真实 Native 和 OpenCode 验收仍未执行。

## 交付与 Git

- 从 B4/B5 集成基线 `7d10db120d54d9cc6821f426d93371446e8c9e1d` 创建 `integration/phase-b6-audit` 和独立工作树。验收代码提交为 `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd`。
- Antigravity 的审查正文、JSON、建议路线图、两份交接和 Agent 报告共六份。核对 `3db77c7435fcdb0512d271d7526322603a3d1b3a` 和 `88ea6ceb3ec867a7849bf1976e3d2ebaf91c807d` 的完整变更后，使用 fast-forward 保留两个提交。交接所列 `3db77c7` 是审查交付提交，分支末端 `88ea6ce` 另含交接和结构化报告。
- Codex 的运行准备报告、两份交接和 Agent 报告共五份，源工作树仍未提交。整合前备份并核对原件与副本，在 `862277f79b2fe2d15974acb31aeca03f02646169` 原样导入。报告 JSON 的 Git 快照以这一已提交的审查输入为准。
- 各原始分支及工作树保留。主工作树仍在 `main` 的 `13507b6`，既有 `AGENTS.md` 改动保留。本分支相对 B4/B5 只新增报告，生产、测试和安全配置差异为空。

[Codex 审查](../runtime-validation/B6_READINESS_REPORT.md) · [Antigravity 审查](../product-audit/B6_PRODUCT_AUDIT.md) · [B4/B5 集成基线](phase-b4-b5-integration.json)

## 四项测试失败调查

在正常 macOS 环境中，对源码相同的 B4/B5 工作树执行 `cd galaxy-code && npm test`。21 个测试文件、171 项全部通过。相同的独立回环探针在默认沙箱返回 `EPERM 127.0.0.1`，在正常环境可绑定动态端口并立即关闭。同一源码用默认沙箱针对性复跑三个套件，得到 **17/21**，复现与 B6 相同的四项失败。按 **A. Sandbox/environment failure** 归类四项历史失败。本轮未观察到 **B. Test fixture failure** 或 **C. Actual implementation regression**。

| 历史失败用例 | B6 现象 | 正常环境复跑 |
| --- | --- | --- |
| [实际 MCP HTTP 工具清单与拒绝未授权调用](../../galaxy-code/tests/main/omniharness/runtime/restrictedBridge.test.ts#L60) | Bridge 绑定回环直接报 EPERM。 | 通过 |
| [合成 ACP 对端握手与宿主设置](../../galaxy-code/tests/main/omniharness/runtime/engineObservation.test.ts#L108) | 预期 Ask 卡片未出现。依据 Bridge 启动顺序与复跑结果判断是环境失败的下游症状。 | 通过 |
| [批准 Build 执行 Restricted ACP](../../galaxy-code/tests/main/omniharness/proposalIntegration.test.ts#L434) | 任务转为 error 并记录 listen EPERM。 | 通过 |
| [撤销 Bridge 连接及取消终止不确定性](../../galaxy-code/tests/main/omniharness/proposalIntegration.test.ts#L485) | 合成对端没有生成预期的 Bridge URL 文件。依据启动顺序与复跑结果判断是下游症状。 | 通过 |

`restrictedBridge` 2/2、`engineObservation` 5/5、`proposalIntegration` 14/14。TypeScript 检查通过。B6.1 未重跑构建，B6 和 B4/B5 的构建通过记录保留。没有跳测、降低断言、修改安全策略或使用真实模型。需要复核时从正常 macOS 终端进入 `worktrees/phase-b4-b5-integration/galaxy-code` 运行 `npm test`。若验证环境禁止回环，用同一探针区分宿主权限，再保存失败原状。

## 产品归并

核对 20 个原始问题，保留 **P0 6 项、P1 7 项、P2 4 项、P3 3 项**。优先级描述用户影响，实施顺序按依赖调整。P1 的错误脱敏和重要 Timeline 映射可随相关 P0 交付。两项 P0 Runtime 验收任务源自 Codex 技术审查，单独计入路线图。

| 原问题 | 优先级 | 核对与归并 | 任务 |
| --- | --- | --- | --- |
| GAP-01 治理入口 | P0 | 三个快捷入口与普通跟进共用普通发送。与恢复入口复用同一路由，以 Main 的受治理状态为依据。 | B7-02 |
| GAP-02 意图对齐与修订 | P0 | 缺引导而有版本机制。优先复用 Native Plan 与现有版本存储完成纠正，冻结方案的结构化字段与 Python 迁移可分开决定。 | B7-06 |
| GAP-03 Runtime/方案状态 | P0 | 源代码显示 Main 只给 Runtime 摘要，Renderer 无快照和实时方案状态。Unverified 本身符合现有证据，问题是证据层级和历史/当前状态不可辨。 | B7-01, B7-03 |
| GAP-04 Restricted 选择界面 | P0 | 与 GAP-03 共享权威数据。静态策略和禁用模式可先验收，实际 OpenCode 权限需独立实测。 | B7-03 |
| GAP-05 失败诊断与恢复 | P0 | 任务恢复、批准消费和范围变化需要分开表达。恢复复用已绑定 Diff 和复审入口，禁止以旧代次续跑。 | B7-01, B7-02 |
| GAP-06 实时任务与身份 | P0 | 当前只有 cancelling 的定时重取。稳定任务身份和增量事件是历史检索、状态提示和 ETA 的共同前置。 | B7-04, B7-05 |
| GAP-07 跨 Runtime 交接 | P1 | 受治理 Build 的冻结输入排除普通 replay 是现行保护。使用显式可审阅的交接载荷与目标 Runtime 的新批准，项目记忆可后接入。 | B7-10 |
| GAP-08 Shared Project Memory | P1 | 源码确认项目参数未决定全局文件路径，存在项目事实被跨项目使用的风险，未观察到实际泄漏事件。项目记忆独立立项。 | B7-11 |
| GAP-09 Timeline 可读性 | P1 | 与 GAP-06 同一消费链，早期解决 operation 映射与折叠。源事件继续保留。 | B7-05 |
| GAP-10 工作区观察与来源 | P1 | 先统一宿主/观察/自述和 tracked/untracked 视图，再在结构范围确定后做事后偏差提示。 | B7-08, B7-09 |
| GAP-11 历史查找 | P1 | 消费 GAP-06 的持久任务身份及分页。独立于项目记忆。 | B7-12 |
| GAP-12 错误展示 | P1 | 并入 GAP-05 的脱敏码与恢复指引。现有报告显示内部错误包装，未证明存在凭据泄漏。 | B7-01, B7-02 |
| GAP-13 任意版本比较 | P1 | 既有 IPC 已支持任意两个版本，复用 GAP-02 的评阅入口即可。 | B7-07 |
| GAP-14 无样本概览 | P2 | 无样本就缩减布局，用真实阶段、耗时。此项可在 ETA 之前验收。 | B7-13 |
| GAP-15 布局与摘要 | P2 | 复用既有布局、主题与 frontmatter 解析，不改变冻结原文。 | B7-13 |
| GAP-16 协作偏好 | P2 | 依赖先确定意图对齐默认规则，设置只调整解释与提示，不授予执行权限。 | B7-14 |
| GAP-17 适时引导 | P2 | 拆清入口与能力比较，消费 GAP-03 和 GAP-04 的真实状态契约。 | B7-13 |
| GAP-18 方案视觉预览 | P3 | 复用 VisualView，依赖版本审阅及预览与冻结版本的绑定。 | B7-15 |
| GAP-19 阶段与 ETA | P3 | 依赖任务事件、按运行时的可比样本和无样本展示，合成耗时不能用于真实任务。 | B7-16 |
| GAP-20 后台状态和并发提示 | P3 | 复用 GAP-06 的更新链，重叠是提醒，不能表示独占或预防写入。 | B7-17 |

## B7 决策建议

- **意图对齐与修订**优先走现有 Native Plan 和不可变方案版本。将普通快捷入口、纠正后完整出新版本、版本比较拆开验收。结构化范围字段另行决定唯一权威，避免绑在 Python 迁移后才开始修复审批和评阅体验。
- **Monitor 与 Runtime 透明度**先冻结 Main 契约，再消费任务身份、事件游标、历史方案及当前状态。有证据时才晋升能力标签。先验收可理解阶段和实时更新，ETA 等真实、可比的时长样本。
- **恢复、交接与项目记忆**共享任务/方案及证据引用。恢复先支持检查工作区和复审，外部终止不明时保留 Recovery Required。交接以新批准绑定目标 Runtime。Shared Project Memory 单独立项，不能把全局文件自动当作可信项目事实。
- **实施次序**先评审 B7 的 W1 宿主闭环，另行批准 W0 的每个 Runtime 实测。后续安排版本比较、跨 Runtime 交接、跨对话搜索，再推进项目记忆与视觉优化。复用现有 IDE、Terminal、文件树、执行引擎和 Plan UI。

## 仍保留的技术与安全约束

- **CORE-01-TOCTOU** 路径创建和删除校验跨系统调用；仍有竞态。
- **NATIVE-PARTIAL-PATCH** Native Patch 由多个文件操作构成，失败或取消时可部分应用。
- **ACP-OWN-TOOLS** OpenCode 自有文件/进程/工具权限由其进程和 OS 决定。宿主控制其自身入口和单次 permission 回复。
- **NATIVE-DELEGATED** Native 子进程与委托服务器的实际效果及终止未逐项强制或实测。
- **LIVE-RUNTIME** 真实 Provider 与实际 OpenCode 在该代码基线未验收。工作树仅提供目录和分支隔离。
- **TASK-COST** 没有已确认的单任务硬费用上限，辅助请求和潜在回退都需要纳入预算。

真实 Runtime 验收入口仍需确认 Provider/模型、账号、预算及数据出站，确认 OpenCode 二进制路径或安装授权，并使用无敏感文件的隔离工作区。没有已验证的完整 OS 沙箱。

[结构化整合报告](B6_INTEGRATION_REPORT.json) · [B7 路线图](B7_PROPOSED_ROADMAP.md) · [会话交接](../handoffs/B6-INTEGRATION/HANDOFF.md)
