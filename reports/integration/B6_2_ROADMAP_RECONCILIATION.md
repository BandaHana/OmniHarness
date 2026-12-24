# OmniHarness B6.2 路线图对齐

**决策** 首批交付最小意图对齐与修订闭环，同时处理易误导的批准、Restricted ACP 和运行状态。ProposalVersion 及执行治理继续由 TypeScript Main 负责。

## 输入和基线

- Codex 候选来自 `integration/phase-b6-audit` 的 `2bbd1ac6a9c79a9c3b538535d9e4869a207eda4b`。该基线与 B4/B5 验收代码无生产差异。B6.1 正常 macOS 的 171/171 是历史宿主验收证据，真实模型行为未验证。 [B6.1 报告](B6_INTEGRATION_REPORT.md)
- Antigravity 的两份优先级文件在独立工作树 `worktrees/agent-b-b6-product-priority`，优先级提交 `72b4e0f`，交接提交 `85356a25ab0e839b3f3a1cbe18f10b6ddb80bc98`。已读取原件；文件未在 B6.1 基线中出现，未合并原分支或复制其实现。两份 B6 Agent 交接和后续优先级交接均已核对。
- 需求、架构、技术决策和历史路线图作为约束。B7 当前排期以这次的最终路线图为准，历史文档保留。输入清单、归属分支与提交在配套 JSON。 [机器报告](B6_2_ROADMAP_RECONCILIATION.json)

## 首批范围与取舍

- 首批批准以完整 v2 与显式批准后的可追溯执行为中心。复杂度是建议，风险是独立授权；只要审批保护和完整正文可用，就不等待全高面板、视觉引擎或新 schema。
- GAP-01/03/04/05/06 与意图闭环同批。GAP-09 映射、GAP-12 错误脱敏随其调用链一并验收，GAP-15 只处理阻碍首批的截断/标签。完整对比和界面细节随后。
- GAP-18 保留自适应预览目标，首批只交付阅读完整冻结方案。批次 2 完善方案预览和技术结构，批次 3 在可核验版本绑定与可用渲染路径成立后接入适用技术/视觉预览。
- 不开发 Shared Project Memory 或 ETA。GAP-10 按观察事实实施，机器化声明范围/偏离检测独立延期。真实模型门槛和宿主开发分开。

## 重复工作与接口边界

- **契约与实时观察** Codex B7-01/04/05 与 Ant B1-4 构建同一条数据路径。只发布一个 Main 读取契约，Renderer 首批沿用 bounded polling；需求变大再评估推送。
- **纠错与恢复入口** Codex B7-02/06 与 Ant B1-1/B1-3 共享 PlanReview、Composer 和 SidePanel。一次核心修订命令和一次 UI 入口，恢复先检查/复审。
- **权限披露与展示** Codex B7-03 和 Ant B2-2 与 B1-4 共用能力投影。当前配置清楚即可禁用不支持的 ACP 模式，完整对比表延后。
- **Timeline 与来源** Codex B7-05/08/09 和 Ant B3-1 分开处理显示标签、证据归因和范围合同。事后证据不作为逐文件权限依据。
- **预览与历史比较** Codex B7-07/15 和 Ant B1-1/B1-2 复用同一方案评阅容器。先完整、可审批的文本与任意版本比较，再讨论外部视觉引用的安全和版本绑定。
- **设置与项目上下文** 默认协作说明直接随 Native 纠错，其余设置延后。交接与历史检索可基于既有任务证据，Shared Project Memory 无强依赖。

## 20 项 GAP 对照

| GAP（原优先级） | Codex 原候选 | Antigravity 原分组 | 最终任务或延期项 |
| --- | --- | --- | --- |
| GAP-01 · P0 | `B7-02` | `B1-3` | `B7-C01`, `B7-C02`, `B7-C03`, `B7-U01`, `B7-U02`, `B7-I01` |
| GAP-02 · P0 | `B7-06` | `B1-1` | `B7-C01`, `B7-C02`, `B7-U01`, `B7-I01`, `B7-U04`, `B7-C05`, `B7-U06` |
| GAP-03 · P0 | `B7-01`, `B7-03` | `B1-4`, `B2-2` | `B7-C01`, `B7-C03`, `B7-U02`, `B7-U03`, `B7-I01` |
| GAP-04 · P0 | `B7-03` | `B2-2` | `B7-C01`, `B7-C03`, `B7-U02`, `B7-I01` |
| GAP-05 · P0 | `B7-01`, `B7-02` | `B1-3` | `B7-C01`, `B7-C02`, `B7-C03`, `B7-U02`, `B7-U03`, `B7-I01` |
| GAP-06 · P0 | `B7-04`, `B7-05` | `B1-4` | `B7-C01`, `B7-C03`, `B7-U03`, `B7-I01` |
| GAP-07 · P1 | `B7-10` | `B2-3` | `B7-C06`, `B7-U07` |
| GAP-08 · P1 | `B7-11` | `B2-1` | `AFTER-B7-MEMORY` |
| GAP-09 · P1 | `B7-05` | `B3-1` | `B7-U03`, `B7-I01` |
| GAP-10 · P1 | `B7-08`, `B7-09` | `B3-1` | `B7-C04`, `B7-U05`, `AFTER-B7-SCOPE` |
| GAP-11 · P1 | `B7-12` | `B2-4` | `B7-C04`, `B7-U05` |
| GAP-12 · P1 | `B7-01`, `B7-02` | `B1-3` | `B7-C01`, `B7-C03`, `B7-U02`, `B7-U03`, `B7-I01` |
| GAP-13 · P1 | `B7-07` | `B1-1` | `B7-U04` |
| GAP-14 · P2 | `B7-13` | `B3-2` | `B7-U05` |
| GAP-15 · P2 | `B7-13` | `B3-2` | `B7-U03`, `B7-I01`, `B7-U05` |
| GAP-16 · P2 | `B7-14` | `B1-1`, `B3-3` | `B7-C02`, `B7-U01`, `B7-U08` |
| GAP-17 · P2 | `B7-13` | `B2-2`, `B3-2` | `B7-U05` |
| GAP-18 · P3 | `B7-15` | `B1-2` | `B7-C05`, `B7-U06` |
| GAP-19 · P3 | `B7-16` | `B3-3` | `AFTER-B7-ETA` |
| GAP-20 · P3 | `B7-17` | `B3-3` | `B7-U08` |

下表保留逐任务接续关系。某个候选拆成多个任务时，只继承各最终任务说明中列明的范围。真实 Runtime 两项是技术验收门槛。

### Codex 候选去向

| 原候选 | 原 GAP | 最终去向 |
| --- | --- | --- |
| B7-RT-01 | 无 | `B7-R01` |
| B7-RT-02 | 无 | `B7-R02` |
| B7-01 | `GAP-03`, `GAP-05`, `GAP-12` | `B7-C01`, `B7-C03` |
| B7-02 | `GAP-01`, `GAP-05`, `GAP-12` | `B7-C02`, `B7-C03`, `B7-U01`, `B7-U02`, `B7-U03` |
| B7-03 | `GAP-03`, `GAP-04` | `B7-C03`, `B7-U02`, `B7-U03` |
| B7-04 | `GAP-06` | `B7-C03`, `B7-U03` |
| B7-05 | `GAP-06`, `GAP-09` | `B7-U03` |
| B7-06 | `GAP-02` | `B7-C02`, `B7-U01`, `B7-U04`, `B7-C05`, `B7-U06` |
| B7-07 | `GAP-13` | `B7-U04` |
| B7-08 | `GAP-10` | `B7-C04`, `B7-U05` |
| B7-09 | `GAP-10` | `AFTER-B7-SCOPE` |
| B7-10 | `GAP-07` | `B7-C06`, `B7-U07` |
| B7-11 | `GAP-08` | `AFTER-B7-MEMORY` |
| B7-12 | `GAP-11` | `B7-C04`, `B7-U05` |
| B7-13 | `GAP-14`, `GAP-15`, `GAP-17` | `B7-U03`, `B7-U05` |
| B7-14 | `GAP-16` | `B7-C02`, `B7-U01`, `B7-U08` |
| B7-15 | `GAP-18` | `B7-C05`, `B7-U06` |
| B7-16 | `GAP-19` | `AFTER-B7-ETA` |
| B7-17 | `GAP-20` | `B7-U08` |

### Antigravity 分组去向

| 原分组 | 原 GAP | 最终去向 |
| --- | --- | --- |
| B1-1 | `GAP-02`, `GAP-13`, `GAP-16` | `B7-C02`, `B7-U01`, `B7-U04`, `B7-U08` |
| B1-2 | `GAP-18` | `B7-C05`, `B7-U06` |
| B1-3 | `GAP-01`, `GAP-05`, `GAP-12` | `B7-C02`, `B7-C03`, `B7-U02`, `B7-U03` |
| B1-4 | `GAP-03`, `GAP-06` | `B7-C01`, `B7-C03`, `B7-U03` |
| B2-1 | `GAP-08` | `AFTER-B7-MEMORY` |
| B2-2 | `GAP-04`, `GAP-03`, `GAP-17` | `B7-C03`, `B7-U02`, `B7-U03`, `B7-U05` |
| B2-3 | `GAP-07` | `B7-C06`, `B7-U07` |
| B2-4 | `GAP-11` | `B7-C04`, `B7-U05` |
| B3-1 | `GAP-09`, `GAP-10` | `B7-U03`, `B7-C04`, `B7-U05`, `AFTER-B7-SCOPE` |
| B3-2 | `GAP-14`, `GAP-15`, `GAP-17` | `B7-U03`, `B7-U05` |
| B3-3 | `GAP-16`, `GAP-19`, `GAP-20` | `B7-U08`, `AFTER-B7-ETA` |

## 技术权威判定

- **方案与批准** TS Main ProposalManager + ProposalRepository 继续唯一权威。当前 ProposalVersion 保存完整规范化 Markdown 与内容哈希，保留原版本、父版本、来源与 goal。ApprovalRecord 用 proposalId/version/contentHash、approvalId 以及 project/chat、Runtime/workspace 策略和配置指纹批准。审批历史追加。
- **任务关联** Main 持久化 ExecutionTask 中的 ProposalBuildBinding，含版本引用与 approvalId；在受批准 Build 创建任务时保存任务初始能力快照 capabilitySnapshotId 和指纹。工作区准备后绑定 workspaceId/目录身份/基准；在实际启动时另存 executionCapabilitySnapshotId/指纹和 runtimeSessionId。当前代码的 ApprovalRecord 不直接持有快照 ID。
- **事件与代次** ExecutionGovernance 唯一创建、迁移和废止任务/代次；运行时及宿主入口重新验证。取消、撤销、修订或重启不会从历史 task 恢复授权。事件按 taskId/sequence/eventId 引用，保留 source/evidence。
- **Python Core** 保留既有 P0 sidecar 和健康接口，B7 的 Proposal、Approval、Task/Governance、Capability、Runtime 与 IPC 不依赖它。现有长期 Python 方向按独立决策保留；未来有明确需求及可证明的一次性切换才迁移单领域，禁双写和双审批。宿主 Gate 永远在实际操作入口。
- **Renderer 与 DTO** 保留 window.galaxy.proposals/execution 的类型化 IPC 与同源校验。Renderer 发送意图、用户决定、明确 ID/期望版本，而不是内容权威或授权布尔值。展示用 projection 只读，缺数据使用 null/unknown；Main 汇总历史绑定与当前准入，读取过程无副作用。

并行批次、严格依赖、文件所有权、Agent 验收和挂起决策已集中记录于 [B7 最终路线图](B7_FINAL_ROADMAP.md)。

本轮只验证文档、映射、Git 和依赖图，没有重复运行产品测试。B7 尚未授权。
