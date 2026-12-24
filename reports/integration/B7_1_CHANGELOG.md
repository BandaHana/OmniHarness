# OmniHarness B7.1 路线图变更记录

以 B6.2 的 `3b6b5cff485bb5847dc3a1706e190e9d6f6c8b20` 为比较基线。本记录描述计划变化，生产实现尚未开始。

| 项目 | B6.2 计划 | B7.1 修订 |
| --- | --- | --- |
| 首批 Intent Alignment | 完整正文和纠错闭环，允许纯文本后备 | B7-U01 必须用现有 SidePanel 和 Markdown 完成可读正式评阅，提供六项最低内容、适用静态预览和明确纠正分类。C02 负责新版本及授权闭环。 |
| 方案预览 | Batch 2 完整评阅，Batch 3 可选视觉 | 保留顺序。Batch 2 的 U04 明确任务相关结构化预览与任意版本比较。Batch 3 的 C05/U06 才扩展可验证 Artifact 与交互。 |
| 项目记忆 | AFTER-B7-MEMORY | Batch 2 新增 C07、C08、U09。按 projectId 隔离，Native 受控读写，Restricted ACP 经授权只读，用户可追溯、搜索、更正及查看实际附送的上下文。 |
| Scope Deviation | AFTER-B7-SCOPE | Batch 2 新增 C09、U10，从绑定批准版本与宿主真实观察派生四类事后只读核对。强制范围门禁仍不属于 B7。 |
| 跨 Runtime 交接 | C06/U07 在 Batch 3，C06 等视觉 C05 | C06/U07 提前至 Batch 2。消费已有任务证据和显式选择的记忆，未选记忆仍可交接；取消视觉工程的前置。 |
| 联合验收 | I01 保证首批 | 保留 I01。新增 I02 验收记忆、核对与重新授权的跨 Runtime 交接。R01/R02 保持真实 Runtime 独立轨。 |
| ETA | AFTER-B7-ETA | 仍延期。B7 仅展示可核对阶段及已耗时。 |

原 17 个任务 ID 全部保留，15 个仍在原批次。新增 6 个任务后合计 23 个计划任务。保留 C01 先行、TS Main 单一权威、不可变版本与审批、受限 ACP、独立工作树和最后经审阅整合的机制。

[修订设计](B7_1_PRODUCT_VALUE_REVISION.md) · [最终路线图](B7_FINAL_ROADMAP.md)
