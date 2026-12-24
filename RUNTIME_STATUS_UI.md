# Runtime Status 与 Progress/ETA UI 说明

更新日期：2026-12-24 | 组件：`RuntimeStatusPanel.tsx`、`ProgressPanel.tsx` | 逻辑：`viewModels.ts`

---

## 1. 8 种 Runtime 生命周期状态

`RuntimeStatusView` 严格区分以下 8 种状态，顶部 `RuntimeStatusStrip` 与 `Runtimes` 标签页使用同一映射规则：

| status | UI 标签 | 语义色调 | 说明 |
|---|---|---|---|
| `available` | `Available` | `ok` | 可用且后端已确认就绪 |
| `starting` | `Starting` | `active` | 正在初始化会话或能力快照 |
| `running` | `Running` | `active` | 正在执行已批准任务 |
| `stopping` | `Stopping` | `warn` | 已发起停止，等待退出确认 |
| `stopped` | `Stopped` | `neutral` | 已正常停止 |
| `failed` | `Failed` | `danger` | 进程或执行发生未恢复故障 |
| `restricted` | `Restricted` | `warn` | 受限安全策略边界模式（非故障） |
| `unverified` | `Unverified` | `neutral` | 尚未取得后端能力快照（非可用） |

### 关键语义约束

1. **`Restricted` ≠ `Failed`**：
   - `restricted` 的 `isRestricted === true`、`isFailed === false`，色调为警示色 `warn` 而非错误色 `danger`。
   - 卡片内显式说明：*Restricted is an intentional policy boundary, not a runtime failure. Direct host writes are disabled and external runtime tools operate under runtime control.*
2. **`Unverified` ≠ `Available`**：
   - `unverified` 的 `isUnverified === true`、`isAvailable === false`。
   - 缺失 `capabilitySnapshot` 时绝不标记为 `Available`。
3. **禁止根据 Runtime 名称推断能力**：
   - 能力路由列表严格来源于后端提供的 `CapabilitySnapshot` 对象。
   - 若 `capabilitySnapshot === null`，`capabilityGroups` 强制为空，并展示说明：*No backend capability snapshot available. Capabilities remain unverified and are not inferred from the runtime name.*

---

## 2. Capability Snapshot 展示

当后端提供 `CapabilitySnapshot` 时，按 7 个分组渲染实际路由条目：

- File Read（`fileReadCapability`）
- File Write（`fileWriteCapability`）
- Host Approval（`hostApprovalCapability`）
- External Tools（`externalToolControl`）
- Event Reporting（`eventReportingCapability`）
- Session Resume（`sessionResumeCapability`）
- Workspace Isolation（`workspaceIsolationCapability`）

每条路由展示：

- 路由标识（如 `acp.fs.write_text_file`、`bridge.mcp.allowlist`）
- 分类（`host-controlled` / `runtime-controlled` / `restricted` / `unsupported`）
- 验证级别（`source-reviewed` / `fixture-tested` / `live-tested` / `unverified`）
- 可用状态（`enabled` / `disabled` / `unknown`）
- 限制说明（`limitations`，例如 Git Worktree 不是 OS 级沙箱）

Fixture 模式下，`Runtimes` 页面默认展示两个核心 Runtime（`Galaxy Native` 与 `OpenCode ACP`），并提供 `Inspect all 8 status fixtures` 切换按钮用于检查全部 8 种状态样式。

---

## 3. Progress Visualization 与 ETA 诚实性规则

`computeProgressView()` 遵守“宁可显示不可用，绝不制造虚假精度”原则：

| 指标 | 计算规则 | 不可用时的表现 |
|---|---|---|
| Elapsed Runtime | 仅当 `startedAt` 合法时计算（终态使用 `completedAt - startedAt`，活跃态使用 `now - startedAt`） | `startedAt === null` 时显示 `Not started`，绝不用 `createdAt` 冒充 |
| Current Stage | 结合 `task.status` 与最近一条 `HostExecutionEvent`（优先）或 `AgentActivity` 的操作名称 | 仅显示任务状态标签 |
| Measured Progress | 仅采用后端在 `[0, 100]` 范围内的 `task.progress` | 显示虚线说明框：`Measured progress is not yet reported by the backend.` |
| Historical Median | 同一 `runtimeId` 至少具备 **3 条** 有效正耗时样本才计算中位数 | 显示 `Insufficient data` 与实际样本数 |
| ETA | 仅当同时满足：`status === 'running'`、`0 < measuredProgress < 100`、`elapsedMs > 0`、`historicalMedianMs !== null` 时计算 | 显示 `Unavailable` 与具体原因 |
| Agent-Reported Plan Steps | 从 `AgentActivity` 的 `agent.plan` 元数据提取 | 明确标记 `Unverified`，附注：*Agent-reported plan steps do not represent host-verified completion.*，绝不用于计算百分比 |
