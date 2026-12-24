# OmniHarness B7.2 — B7-C01 独立 Product/UI 契约审查报告

**审查角色**：Agent B — Product/UI Contract Reviewer  
**审查分支**：`agent-b-b7-c01-review`（基线 `agent-a-b7-c01-contract` @ `7ca2dfb`）  
**审查对象**：契约冻结提交 `95497ac` / 交接提交 `7ca2dfb`  
**审查结论**：**`approved_with_minor_revisions`（有条件通过：安全与权威边界优秀，需补 2 项阻塞小补丁 + 4 项建议澄清 + 2 项可选优化后即可正式签收开工）**  
**日期**：2026-12-24

---

## 0. 审查范围

本次仅只读审查以下文件，未修改任何生产代码或 Codex 的契约文件：

- `galaxy-code/src/shared/b7C01.ts`
- `galaxy-code/tests/shared/b7C01Contract.test.ts`
- `galaxy-code/src/shared/proposals.ts`、`execution.ts`、`omniharness.ts`、`api.ts`
- `galaxy-code/src/renderer/src/execution/contract.ts`
- `reports/contracts/B7_C01_CONTRACT.md`、`B7_C01_IPC_REFERENCE.md`、`B7_C01_AGENT_BOUNDARIES.md`
- `reports/handoffs/B7-2-CONTRACT-FREEZE/HANDOFF.md`

---

## 1. 七项核心审查结论

| # | 审查问题 | 结论 | 关联发现 |
|---|---|---|---|
| 1 | Intent Preview 的 DTO 是否足以实现六项内容？ | **基本通过（建议补 1 个字段）** | `CR-03` |
| 2 | 四类纠错入口是否有明确的数据结构？ | **通过（需补回执后同步说明）** | `CR-04` |
| 3 | v1 → v2 差异查看是否有足够的版本信息？ | **阻塞缺口（无副作用路径缺 `v1` 的 `contentHash`）** | `CR-01`, `CR-05` |
| 4 | Execution Monitor 是否能区分 Agent 自述、宿主操作和工作区变化？ | **通过（附 1 项本地化可选优化）** | `CR-07` |
| 5 | Runtime Capability 是否能准确展示能力边界？ | **阻塞缺口（路线被拍平且缺 `category` 与 `phase`）** | `CR-02` |
| 6 | IPC 是否满足 Renderer 实际交互需要？ | **补齐 `CR-01`/`CR-02` 后通过（另须清理旧重复类型）** | `CR-01`, `CR-02`, `CR-06` |
| 7 | Memory 和 Scope Deviation 的后续接口是否有扩展空间？ | **通过（附 1 项命名空间确认）** | `CR-08` |

### 逐项详细评估

1. **Intent Preview DTO vs 六项内容**：`IntentSummary`（`b7C01.ts:21-28`）完整覆盖六项（`goal`、`expectedOutcome`、`steps`、`expectedFiles`、`assumptions`、`uncertainties`），并以 `null`（未知/解析失败）区分 `[]`（明确无项），设计非常诚实；`ExpectedFile`（`path | module | unknown`）既利好展示也给未来 `S1` 留好了接口；`previewMarkdown` 限定为 GFM 静态预览、不渲染裸 Mermaid/HTML，直接规避了 `Markdown.tsx` 无 Mermaid 的坑。**小缺口（`CR-03`）**：缺乏可选的 `previousMisunderstanding?: string | null`（及 `correctionCategory?: CorrectionCategory | null`），使 `v2` 审阅页难以在顶部高亮“上一版误解了什么、本次修正了什么”。
2. **四类纠错入口数据结构**：`CorrectionCategory`（`misunderstanding | goal-mismatch | missing-requirement | outcome-change`）、`CorrectionRequest`（`chatId`、`expected: ProposalRef`、`category`、`text` 1–4000 字符）及错误码（`STALE_PROPOSAL | BUSY | RUNTIME_UNSUPPORTED`）边界清晰且防篡改（`b7C01.ts:36-49,73-81`）。**补充说明（`CR-04`）**：`CorrectionReceipt = { accepted: true }` 只表示已受理启动，需在契约文档中明确前端接收回执后的刷新机制（监听 `galaxy:chat-event` 等待轮次完成，再重取 `getReviewState` / `getPreview`），且收到 `STALE_PROPOSAL` 时必须保留用户草稿以便对照最新版重新提交。
3. **v1 → v2 差异查看与版本信息（含阻塞项 `CR-01`）**：`ProposalComparison` 直接复用了 `proposals.compare(chatId, from, to)`，方向定义清楚（`from` 旧、`to` 新）。但存在一个**阻塞性缺口（`CR-01`）**：
   - `ProposalReviewState`（`b7C01.ts:62-71`）只返回了 `latest`（`ref`, `status`, `buildBlocker`），**不包含历史版本列表**；
   - `IntentPreview`（`b7C01.ts:30-35`）只包含 `version.parentVersion: number | null`，**不包含父版本的 `contentHash`**；
   - 结果导致 Renderer 在无副作用路径下**无法拿到 `v1` 的 `contentHash` 去调用 `getPreview(chatId, v1Ref)`**，也看不到 `v1` 的历史状态；同时从 `TaskDetail` 的 `review-proposal` 恢复动作跳转时，缺少可选 `planPath`，被迫回退去猜 `plan.md` 并调用有写入副作用的 `proposals.review(chatId, path)`。
4. **Execution Monitor 三源证据区分**：`ExecutionEventOrigin`（`execution.ts:35-38`）使用可判别联合清晰区分 `AgentActivity`（`reported`）、`HostExecutionEvent`（`host-recorded`）与 `WorkspaceChangeEvent`（`observed`）；`ExecutionTaskDetailView.proposalState`（`b7C01.ts:110-121`）把历史绑定、当前版本关系（`current | superseded | unknown`）和当前状态彻底拆开；`ProgressSnapshot` 通过类型测试严禁出现 `progressPercent` 伪精度。**可选优化（`CR-07`）**：建议后续可选补 `failureCode?: string | null`，便于中文错误提示而不必解析英文字符串。
5. **Runtime Capability 边界展示（含阻塞项 `CR-02`）**：`RuntimeStatus.controls`（`modes`, `permissionModes`，区分 `null` 与 `[]`）完美支撑 Restricted OpenCode ACP 的模式禁用与诚实提示。但存在一个**阻塞性缺口（`CR-02`）**：
   - `CapabilityRouteSummary`（`b7C01.ts:84-87`）把原本 `CapabilityRoutes` 的 **7 个分组拍平成了一个一维数组，既丢弃了所属分组 `category: keyof CapabilityRoutes`，又丢弃了 `CapabilityRoute.phase`（`analysis | execution | both`）**。
   - 若不补齐这两个字段，Renderer（`RuntimeStatusPanel`）只能靠解析 `route` 字符串去猜分组，无法区分规划期与执行期能力，违背“严格从后端快照渲染、不靠名称推断”的原则。
6. **IPC 完整性与旧类型清理**：将无副作用的 `getReviewState` / `getPreview` 与有草稿捕获副作用的 `proposals.review` 分开，是极佳的设计。补齐 `CR-01`（历史版本摘要 + `planPath`）与 `CR-02`（`category` + `phase`）后，Batch 1 所有交互均无需绕路。另外需在 `B7-U03` 明确淘汰 `renderer/src/execution/contract.ts` 中与 `@shared/b7C01` 冲突的旧本地类型（`CR-06`）。
7. **Memory（M1/M2）与 Scope Deviation（S1）扩展空间**：`ExpectedFile`、`EvidenceReference`、`WorkspaceChangeObservation` 以及 `ExecutionTaskDetailView` 的纯加法可选字段都为 Batch 2 留好了无破坏挂点。建议 Codex 顺手确认后续命名空间约定（`CR-08`）：`M1/M2` 挂在 `GalaxyApi.memory` 同级命名空间（通过 `projectId`、`taskId`、`EvidenceReference` 关联），`S1` 新增独立只读 `execution.getScopeCheck(taskId)`。

---

## 2. 四项专项安全与规范核查

| 核查要求 | 结果 | 证据依据 |
|---|---|---|
| 不要求 Renderer 直接修改治理状态 | **PASS** | 所有投影均为 `readonly`；`CorrectionRequest` 仅提交意图与乐观锁 `ProposalRef`；`RecoveryState` 明确不含 `resume`/`retry`；`buildBlocker` 仅作提示 |
| 不重复定义 Main 已有的权威类型 | **PASS（附 `CR-06`）** | `b7C01.ts` 全部 `import`/`Pick`/`Extract` 自 `proposals.ts`、`execution.ts`、`omniharness.ts`、`api.ts`；旧 `renderer/src/execution/contract.ts` 的 `RuntimeStatusRecord`/`ProposalStatusRecord` 须在 `B7-U03` 退役 |
| 不为了 UI 便利降低安全约束 | **PASS** | `GalaxyApi` 本阶段未变动；Main 在 Build 入口重新核验批准与 scope；修订失败不复活旧批准；`null`/`unknown` 从不被当作允许 |
| 不将 Fixture 数据与真实 Runtime 数据混淆 | **PASS** | `b7C01Contract.test.ts` 以类型测试强制确保未接线的 `revise` 等方法不在 `GalaxyApi` 上；IPC 错误不静默回退 fixture |

---

## 3. 发现清单与最小补丁建议（供 Codex 实施，本次未改源码）

| ID | 级别 | 问题 | 建议最小加法补丁（仅扩 `b7C01.ts` 与文档） |
|---|---|---|---|
| **CR-01** | `blocking` | 无副作用读取路径缺历史版本引用列表与可选 `planPath`，导致无法读 `v1` 的 `getPreview`、无法安全响应 `review-proposal` 恢复动作 | 在 `ProposalReviewState` 增加可选只读字段：`versions?: readonly { readonly ref: ProposalRef; readonly parentVersion: number | null; readonly createdAt: string; readonly status: ProposalStatus }[]` 与 `planPath?: string | null` |
| **CR-02** | `blocking` | `CapabilityRouteSummary` 拍平了 7 个 `CapabilityRoutes` 分组且丢弃 `phase`，前端只能靠字符串猜分组 | 在 `CapabilityRouteSummary` 增加 `readonly category: keyof CapabilityRoutes` 并从 `Pick<CapabilityRoute, ...>` 中保留 `'phase'` |
| **CR-03** | `should_fix` | `IntentSummary` 缺上一版误解摘要，v2 审阅页无法置顶高亮“修正了什么” | 在 `IntentSummary` 增加可选 `readonly previousMisunderstanding?: string | null` 与 `readonly correctionCategory?: CorrectionCategory | null` |
| **CR-04** | `should_fix` | `CorrectionReceipt` 只有 `{ accepted: true }`，缺乏前端刷新与 `STALE_PROPOSAL` 草稿保留约定 | 在 `B7_C01_IPC_REFERENCE.md` 补充：`accepted` 后监听 `galaxy:chat-event` 等待完成再重取；遇 `STALE_PROPOSAL` 保留用户输入并提示对照最新版 |
| **CR-05** | `should_fix` | 相邻版本对比 `v1 → v2` 的请求代次与版本引用来源未闭环 | 结合 `CR-01` 的 `versions` 列表，明确 `B7-U01` 在 SidePanel 用 `(chatId, proposalId, from, to)` 防乱序对比相邻版 |
| **CR-06** | `should_fix` | `renderer/src/execution/contract.ts` 保留旧 `RuntimeStatusRecord`/`ProposalStatusRecord` 可能与 `@shared/b7C01` 分叉 | 在 `B7_C01_AGENT_BOUNDARIES.md` 标注 `B7-U03` 切换为直接消费 `@shared/b7C01` 并退役旧竞争类型 |
| **CR-07** | `minor` | 任务失败信息缺少结构化脱敏错误码 | 可选在 `ExecutionTaskSummaryView` 增加 `readonly failureCode?: string | null` |
| **CR-08** | `minor` | 未写明 Batch 2 `M1/M2` 与 `S1` 的顶层 IPC 挂载约定 | 确认 `GalaxyApi.memory`（`M1`/`M2`）与 `execution.getScopeCheck(taskId)`（`S1`）的关联键约定 |

---

## 4. 签收条件与暂停声明

- **签收前提**：Codex 在 `agent-a-b7-c01-contract` 上合入 **`CR-01`** 与 **`CR-02`** 的最小补丁（并书面确认 `CR-03`–`CR-06` 处理方式），复跑 `npm test` 与 `typecheck` 后，Antigravity 即刻签收更新后的 C01 冻结提交，并基于该提交创建 `agent-b-b7-product` 启动 `B7-U01`/`B7-U03`。
- **暂停声明**：本阶段未修改任何生产代码或 Codex 契约文件，未合并、未推送 GitHub。**现在暂停，等待 Codex 与用户确认最终契约。**
