# OmniHarness Golden Path v1.0 规范

**规范版本**：`1.0`  
**制定日期**：`2026-12-25`  
**当前基线状态**：`not_accepted`（B7 Batch 1 尚未实施，真实 Native Runtime 端到端验收尚未执行）  
**契约依据**：C01 v1.1 冻结提交 `7b82b716957c6a1414732bd3cbba80dabf9d332c`（待 Antigravity 第二轮签收）

---

## 1. 核心开发原则

OmniHarness 正式采用 **Golden Path First（垂直切片优先，Vertical Slice-driven Development）** 开发原则：

> **先完成一条能够在 Electron 中完整运行的垂直切片，将其作为不可随意破坏的交付基线。之后所有迭代都必须在该基线上增加可以独立验收的功能。**

执行要求：

1. 不再以大量独立模块或类型定义完成作为主要开发进度指标。
2. 以**完整、真实可运行的用户旅程**作为交付标准。
3. 严禁将已规划功能、仅冻结的类型契约、合成 Fixture 或单元测试通过计入 Golden Path 端到端完成度。
4. 保留并复用 Galaxy Code 既有 Electron / React / TypeScript / Monaco / Terminal / Git / SidePanel / Markdown 底座，不重建并行 IDE。

---

## 2. Golden Path v1.0 定义（8 步垂直切片）

| 步骤 | 名称 | 用户动作与核心语义 | 权威边界与关键契约 | UI 与交互要求 |
| --- | --- | --- | --- | --- |
| **Step 1** | **User Intent** | 用户在 Electron 中输入自然语言开发目标。 | `chats.create` / `chats.send` 经 Electron Main 校验；受治理聊天不得经普通入口绕过方案审批。 | `Composer` 支持首轮与后续清晰入口；受治理聊天中隐藏或改写会撞击 `guardOrdinaryTurn()` 的普通快捷操作。 |
| **Step 2** | **Proposal v1** | Galaxy Native Agent 理解需求并生成完整方案 v1。 | `ProposalManager.capturePlan()` 在 Main 生成不可变 `ProposalVersion`（v1，`parentVersion: null`，UTF-8 Markdown 规范化行末 + SHA-256）。 | 方案正文按 C01 v1.1 六个二级标题组织（任务目标、预期结果、主要步骤、预计文件或模块、技术假设、不确定性）。 |
| **Step 3** | **Intent Preview** | 在正式 SidePanel 中展示方案供用户评阅。 | 只读查询 `proposals.getReviewState` 与 `proposals.getPreview`（无草稿捕获副作用）；旧版缺项返回 `null` 并保留完整冻结正文。 | 复用正式 `SidePanel` 与 `Markdown.tsx`（GFM 表格、列表、标题、代码块；禁原始 HTML 与自动加载远端图片）；展示通俗目标、预期最终结果、主要实施步骤、预计涉及文件、技术假设、不确定性。 |
| **Step 4** | **User Correction** | 用户指出理解错误、目标偏差、需求遗漏或预期结果需要修改；Agent 重新理解并指出此前理解偏差。 | `proposals.revise` 接收 `CorrectionRequest`（`chatId`、`expected: ProposalRef`、4 类 `CorrectionCategory`、1–4000 字文本）；Main 在每聊天串行边界校验归属、哈希、忙状态与 Native Plan 模式。 | 4 类中文纠错入口：`misunderstanding`（Agent 理解错了）、`goal-mismatch`（目标不是我想要的）、`missing-requirement`（缺少某项要求）、`outcome-change`（修改预期结果）。回执 `accepted: true` 仅代表已接收；`STALE_PROPOSAL` 保留本地输入且禁止自动改绑重发。 |
| **Step 5** | **Proposal v2** | 生成完整新方案 v2，保留 v1 并可比较 v1 → v2 差异。 | `ProposalManager` 追加不可变 v2（`parentVersion: 1`），严禁覆盖 v1，系统追加 `supersede` 或撤销旧批准；`proposals.compareRefs` 校验 `chatId` 与两端完整 `ProposalRef`（同一 `proposalId`、精确 version 与 SHA-256）。 | 完整展示 v2 与相邻 `v1 → v2` 差异；v1 保持只读可回看；Renderer 维护请求代次隔离（A→B→A 丢弃过期响应）；比较失败不得降级为旧数字比较。 |
| **Step 6** | **Independent Approval** | 用户明确批准 v2。 | `proposals.decide` 在 Main 校验最新版本、`contentHash`、`expectedApprovalId`、`ApprovalScope` 与草稿一致性；`ApprovalRecord` 绑定 `proposalId` / `version` / `contentHash`；旧版本批准不能授权新版本；未批准或已消费禁止进入 Build。 | 在 SidePanel 明确区分批准状态与阻塞原因（`approval-required` / `approval-consumed` / `rejected` / `revoked` / `superseded` / `scope-changed` / `draft-changed` / `busy` / `unknown`）；v2 默认从未批准开始。 |
| **Step 7** | **Governed Build** | 用户触发 Build，只有有效授权才能进入受管执行。 | `chats.send` 携带精确 `proposal` 引用；Electron Main 经 `ProposalManager.withApproved()`、`CapabilityRegistry` 与 `ExecutionGovernance` 校验 `ProposalVersion`、`ApprovalRecord`、`contentHash`、`RuntimeCapability` 与 `ExecutionTask` 创建/启动绑定，保留代次与工作区身份验证。 | 失败关闭（fail closed）：任何引用、哈希、批准、能力或工作区身份不匹配必须拒绝进入执行；受管执行开始前保存初始与启动能力快照。 |
| **Step 8** | **Execution Monitor** | 实时展示受管执行状态、事件、三层证据、文件变化与 Diff、取消及恢复状态。 | 复用 `execution.*` 真实 IPC（`listRuntimes`、`listTasks`、`getTask`、`listEvents`、`reviewWorkspace`、`resolveWorkspaceFile`、`cancelTask`）；区分 `AgentActivity`（自述）、`HostExecutionEvent`（宿主记录）与 `WorkspaceChangeEvent`（工作区观察）。 | 所有状态必须来自实际数据来源，禁止用静态 UI 或 Fixture 假装实时执行；支持活跃态有界轮询、可读任务标识（项目/聊天/目标）、清晰 `task.lifecycle` 与 `tool.Read` 映射、真实能力/方案状态投影、Git Diff 与路径导航、取消及可操作 Recovery 状态。 |

### 安全与权威边界（继承自 AGENTS.md 与 C01 v1.1）

1. Electron Main Process 是 `ProposalVersion`、`ApprovalRecord`、`ExecutionTask`、能力快照与权限验证的唯一权威，Renderer 不得作为最终授权权威。
2. 禁止在只读查看历史、比较或监测状态时触发有写入副作用的 `proposals.review`。
3. 取消操作必须先作废后续受控授权；外部终止未确认时必须保留 `cancelling` 或 `recovery_required`，不得自动恢复或续跑。
4. 不得将 Git Worktree 描述为 OS 级沙箱，不得将事后工作区观察宣称为事前访问控制。
5. 保留既有 OpenCode Restricted ACP B2 安全边界与 CORE-01 Edit 边界，不得为简化联调放宽限制。

---

## 3. 基线验收要求（Baseline Acceptance）

Golden Path v1.0 必须通过**真实 Electron 应用内的端到端验收**，不得仅依赖：

- Unit Tests
- Mock IPC
- Fixture 数据
- 静态 UI 截图
- TypeScript 编译或构建通过

Fixture / 合成模型流测试允许作为自动化回归层保留，但**必须与真实 Native Runtime（`galaxy-native` + 真实 Provider）验收报告严格分离**，严禁将 synthetic 结果记为 live-tested。

### 3.1 必须记录的 12 项端到端演示证据

1. Electron 启动过程（隔离 profile、应用版本/commit、环境信息）
2. 实际用户输入（自然语言开发目标）
3. Proposal v1（完整冻结正文与 `contentHash`）
4. 用户纠正（所选 4 类之一、纠正文本、Agent 对此前理解偏差的说明）
5. Proposal v2（完整冻结正文、`parentVersion: 1`、新 `contentHash`，且 v1 保持不可变）
6. 版本比较（`v1 → v2` 精确引用差异展示）
7. 独立批准（旧 v1 批准被拒绝用于 Build v2；用户显式批准 v2 并绑定版本与哈希）
8. Build（Main 校验通过后创建 `ExecutionTask` 并进入 `running`）
9. Execution Monitor（实时任务列表/详情、阶段与事件、Agent / Host / Workspace 三层证据）
10. 文件 Diff（绑定任务目录与基准 commit 的真实文件变化与 Diff）
11. Cancel（可重复的取消场景：运行中取消 → 授权失效 → 持久化 `cancelled` 或终止未确认时 `recovery_required`）
12. Recovery（可重复的恢复场景：中断/重启后任务对账 → `recovery_required` / `interrupted` → 旧代次不可恢复 → 用户可见安全检查与重新审阅入口）

---

## 4. 基线保护与回归门禁（Baseline Protection）

Golden Path v1.0 通过全部真实 Electron 验收后，必须立即建立以下保护措施：

1. **自动化端到端测试**：覆盖 8 步流程及反例（未批准拒绝 Build、旧版本/旧哈希拒绝 Build、取消、恢复）。
2. **固定测试场景**：确定性、无敏感信息的开发目标与纠正剧本。
3. **测试数据和隔离项目**：专用临时 Git 仓库与隔离 Electron `userData` 目录。
4. **关键页面截图**：涵盖 SidePanel Intent Preview、纠正与 v1→v2 对比、独立批准、Execution Monitor 三层证据、Diff、Cancel、Recovery。
5. **演示记录**：与验收报告一一对应的真实运行记录（含 Provider、模型、脱敏用量与时间戳）。
6. **Git Baseline Tag**：`omniharness-golden-path-v1.0`。
   - **强制门禁**：该 Tag **必须指向实际通过全部真实验收的提交**。
   - **当前状态**：**禁止创建**（当前 `eligible: false`，`created: false`）。

### 4.1 后续每次新功能提交的强制回归清单

- Golden Path regression（端到端流程与反例）
- Proposal governance tests（`proposalManager.test.ts`、`proposalIntegration.test.ts`、`b7C01Contract.test.ts`）
- Execution governance tests（`execution.test.ts`、CORE-01 `editBoundary.test.ts`、Restricted ACP 回归）
- Electron smoke tests（真实 Electron 启动、IPC 绑定、任务工作区 Diff、取消与恢复探针）
- 相关新功能自身独立测试

若既有测试失败，必须判定是**基线回归**还是**测试环境问题**；**严禁通过删除旧测试、降低断言或伪造 Fixture 结果来强行通过**。

---

## 5. 后续独立 Feature Slice 规则与建议顺序

Golden Path v1.0 锁定后，所有新功能必须以独立 Feature Slice 交付，每项必须具备：

1. 独立任务 ID
2. 独立技术实现范围与文件所有权
3. 独立验收标准
4. 独立自动化与产品测试
5. 不破坏 Golden Path 基线的回归证明
6. 清晰的回滚方案

### 建议后续顺序

1. **Shared Project Memory MVP**（项目隔离存储、来源/revision/过时状态、受控更新与审计）
2. **OpenCode ACP 完整接入**（真实二进制、受限策略实测、协议读/写拒绝/Bridge/Cancel 验收）
3. **Cross-Runtime Handoff**（冻结交接简报、目标 Runtime 新批准与新 `ExecutionTask`）
4. **Scope Deviation**（批准版本 vs 宿主观察事后只读核对）
5. **Coarse ETA**（Main 权威粗略剩余区间、可信度、`unknown` 处理）
6. **高级视觉预览**（版本绑定 Artifact、安全渲染评审与自适应视觉预览）

不得因开发新功能而推倒重来或破坏已经稳定的核心协作流程。

---

## 6. 双 Agent 协作与文件所有权

延续 [B7_C01_AGENT_BOUNDARIES.md](../contracts/B7_C01_AGENT_BOUNDARIES.md) 与 C01 v1.1 冻结契约：

| 角色 | 责任范围 | 典型权威文件 |
| --- | --- | --- |
| **Codex — Core and Integration Owner** | Electron Main、Proposal Governance、Approval、Build、ExecutionTask、IPC、Persistence、Golden Path E2E、最终集成 | `galaxy-code/src/main/**`、`galaxy-code/src/shared/**`、`galaxy-code/src/preload/**`、`audit/**`、集成与安全测试 |
| **Antigravity — Product and UI Owner** | SidePanel、Intent Preview、Correction Experience、Proposal Comparison、Execution Monitor、用户交互验收、产品演示质量 | `galaxy-code/src/renderer/**`（`PlanReview.tsx`、`SidePanel.tsx`、`Composer.tsx`、`components/execution/**`、`execution/**`）、Renderer 测试与产品验收报告 |

协作约束：

1. 双方必须使用独立 Git Worktree，严禁修改对方 Worktree 或同时修改同一权威文件。
2. 契约变更只能通过 Codex 提交补丁并经 Antigravity 评审签收后生效；UI 不得自建与 Main 冲突的权威数据模型。
3. 不推送 GitHub，不重写上游 Git 历史，未通过验证的功能不得标记为完成。
