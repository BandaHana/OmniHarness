# B7.2.1 C01 契约审查修订交接

**状态** 契约修订完成，等待 Antigravity 第二轮签收与用户批准。Batch 1 尚未启动。

## 基线与提交

- 分支 `agent-a-b7-c01-contract`，工作树 `worktrees/agent-a-b7-c01-contract`。审查对象 `95497ace342afdef69724e8a14e7570b71e9cb3d`，开工点 `7ca2dfb014544401e8b78e362b4d78ab3446099f`，二者仅差原交接文档。
- v1.1 签收点 `7b82b716957c6a1414732bd3cbba80dabf9d332c`；发布交接另附文档提交。Antigravity 的原审查仍在 `agent-b-b7-c01-review`，report commit `ad02435`。没有合并 Agent B、修改 main 或推送。

## 修订结果

- **历史与比较** Main 投影返回可选的历史摘要和计划路径。历史摘要使用原版本哈希；无当前计划路径明确返回 null。只读历史不捕获草稿、不写版本、不继承批准。现有数字比较仍兼容，C01 精确流程冻结为 `compareRefs`，在 Main 核验同一聊天和两份完整引用后复用 diff。Renderer 还须按本地请求代次丢弃迟到结果。
- **Runtime 与纠错** 能力摘要保留 Registry 的 category 和 phase。纠错可显示已冻结的误解摘要及纠正类别；收据后等待同聊天事件再重读，STALE_PROPOSAL 保留草稿，不能自动补发。可选失败码须由 Main 受控映射。
- **文件边界** U03 在实施时迁移 Renderer consumers 到 `@shared/b7C01`，退役两个旧投影声明。Batch 2 预留 `GalaxyApi.memory` 和 `execution.getScopeCheck(taskId)`，不开放新权限。

[CR-01–CR-08 处理记录](../../contracts/B7_C01_REVIEW_RESOLUTION.md) · [结构化结果](../../contracts/B7_C01_REVIEW_RESOLUTION.json)

## 验证与下一步

正常 macOS `npm test` **183/183** 通过，定向测试 31/31。TypeScript 项目检查、契约测试严格编译和 Electron build 通过。已有 Main 的历史读取、数字比较和审批回归实际执行；迟到响应、事件同步等在契约 fixture 验证，未替换真实 U01/UI 测试。无真实模型调用、无新 handler、无持久化 schema 或权限策略变更。

下一会话读取 AGENTS.md、[B7 最终路线图](../../integration/B7_FINAL_ROADMAP.md)、本交接、[v1.1 契约](../../contracts/B7_C01_CONTRACT.md) 与当前任务源码。先由 Antigravity 签收 v1.1 精确提交，用户批准后才进入 C02/C03 与 U01/U03。四个冻结路由仍待接线；M1/M2/S1 另行冻结。
