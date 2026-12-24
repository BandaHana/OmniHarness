# B7-C01 IPC 参考

## 传输与兼容

当前调用入口为 `ipcRenderer.invoke('galaxy:invoke', route, args)`，其中 args 是位置参数数组。Renderer 通过现有 Preload 的 `window.galaxy` 调用。Main 的 IPC handler 验证请求来自登记过的 Electron 窗口；后续 handler 仍须核对项目、聊天、任务、版本和审批。C01 未修改该消息入口、Preload 或 Main handler 注册。

- **已接线**的方法可以直接使用。已接线方法的可选 DTO 补充只在 C03 签入后才可能存在。
- **已冻结、待接线**的三个 route 只供强类型 fixture 和后续实现。本阶段 `GalaxyApi` 未声明它们。Renderer 应在开发 fixture 中通过 `C01ProposalApi` 的适配器消费，遇未启用真实接口时给出“当前版本暂不支持”，不回退为普通聊天发送。
- 类型和语义采用 C01 v1；方案聚合与任务记录的 schemaVersion 仍为 1。旧核心回传缺少可选字段时按未知/未提供处理，禁止映射为已批准、能力可用或终止已确认。

## Request / Response

| Route | Request | Success | 状态 |
| --- | --- | --- | --- |
| `proposals.review` | `[chatId, path]` | `ProposalReview \| null` | 已接线。显式 Plan 审阅可以捕获合法草稿，有写入历史的副作用。 |
| `proposals.decide` | `[chatId, ProposalDecisionInput]` | `ApprovalRecord` | 已接线。版本、哈希、前次批准和实际 scope 均由 Main 核验。 |
| `proposals.compare` | `[chatId, from, to]` | `ProposalComparison` | 已接线。C01 交互承诺旧版与其相邻后继 v1 → v2；任意双版本选择 UI 延后。既有后端仍允许有效版本对。 |
| `proposals.getPreview` | `[chatId, ProposalRef]` | `C01Result<IntentPreview>` | 待 C02/C03 接线。按版本和哈希读冻结数据，包含历史版本；不读写草稿作为批准来源。 |
| `proposals.getReviewState` | `[chatId]` | `C01Result<ProposalReviewState>` | 待 C03 接线。只读查询治理关系、最新状态和可用纠错模式；不触发草稿捕获。 |
| `proposals.revise` | `[CorrectionRequest]` | `C01Result<CorrectionReceipt>` | 待 C02 接线。只启动 Native Plan 修订，接收回执不是完成或批准。 |
| `chats.send` | `[SendInput]` | `void` | 已接线。首版走 `mode: 'plan'`；批准 Build 只携带 `chatId`、空 `text`、空 `attachments`、`plan` 和精确 `proposal` 引用。 |
| `chats.stop` | `[chatId]` | `void` | 已接线。停止聊天或修订 turn；受管任务在 Monitor 通过 taskId 取消。 |
| `execution.listRuntimes` | `[]` | `ExecutionResult<ExecutionRuntimeSummary[]>`，将兼容增加 `RuntimeStatus` 可选字段 | 已接线基础；补充字段待 C03。 |
| `execution.listTasks` | `[query?: TaskListQuery]` | `ExecutionResult<ExecutionPage<TaskSummary>>`，将兼容增加 `ExecutionTaskSummaryView` 字段 | 已接线基础；补充字段待 C03。 |
| `execution.getTask` | `[taskId]` | `ExecutionResult<TaskDetail>`，将兼容增加 `ExecutionTaskDetailView` 字段 | 已接线基础；补充字段待 C03。 |
| `execution.listEvents` | `[taskId, query?: ExecutionPageQuery]` | `ExecutionResult<ExecutionPage<ExecutionEventDTO>>` | 已接线；保留三类事件。 |
| `execution.reviewWorkspace` | `[taskId]` | `ExecutionResult<TaskWorkspaceReview>` | 已接线；Main 验证任务绑定目录，返回 Git 可观察 Diff。 |
| `execution.resolveWorkspaceFile` | `[taskId, relativePath]` | `ExecutionResult<string>` | 已接线；Main 解析并验证任务内路径。 |
| `execution.cancelTask` | `[taskId]` | `ExecutionResult<TaskDetail>`，将兼容增加 `ExecutionTaskDetailView` 字段 | 已接线基础；补充字段待 C03。 |

`from` 是旧版本，`to` 是新版本；`added` 归新版本，`removed` 归旧版本。Renderer 以 `parentVersion` 启用相邻比较，保存 `(chatId, proposalId, from, to)` 上下文并丢弃过期结果。已保存初版无父版本时不发比较请求。草稿未保存时不替代任一版本。

## 纠错与错误约定

`CorrectionRequest` 提交当前聊天、完整 `expected ProposalRef`、四类之一和去首尾空白后 1–4000 字符的说明。Main 在每聊天串行授权边界检查所有者、当前版本哈希、正在运行/排队的冲突、Native 模式及草稿是否已变。先确认请求符合条件再使用既有修订/撤销代次逻辑。重复或过期提交按 BUSY/STALE_PROPOSAL 拒绝，不追加第二轮；用户刷新后可重新编辑。接收成功只返回 `{ accepted: true }`，记录对应聊天的运行行为，完成后以已保存版本和正常 ChatEvent 重取为准。保留反例：取消或生成失败不复活旧批准，不能自动 Build。

新增 proposal route 使用 `{ok:true,data}` 或 `{ok:false,error:{code,message}}`。失败码：`INVALID_ARGUMENT` 为格式错误，`NOT_FOUND` 为记录缺失，`CONFLICT` 为所有者/绑定/草稿冲突，`UNAVAILABLE` 为底层不可用，`STALE_PROPOSAL` 为引用与当前不同，`BUSY` 为活跃或待执行冲突，`RUNTIME_UNSUPPORTED` 为所选 Runtime 不可做复核/修订。消息为可展示的脱敏文本。

旧 proposals/chats 方法保持 Promise reject 语义；旧 execution 方法保留现有 `ExecutionResult` 四个错误码。Electron 通道本身也可能 reject。Renderer 按可识别错误码给出中文说明，否则显示脱敏通用错误，不直出内部方法名、堆栈、凭据、工作树绝对路径或工具原始参数。IPC 读取错误不使用 fixture 静默替代。

`ProposalReviewState.latest.buildBlocker` 可空只表示 Main 没看到已知方案阻塞。对无法核验的记录用 `unknown`，不得把未知当成可 Build。明确优先显示当前版本拒绝/撤销/被替换、草稿或作用域变化、已消费或缺少批准、正忙等明确结果；同一事件流不以该字段发放授权。Build 正常仍需 fresh `proposals.review` 的 `canBuild` 和 exact ApprovalRecord，由 Main 在任务创建与开始处再次校验。

## 事件、轮询与取消

- **订阅** 使用现有 `galaxy:chat-event`，payload 为既有 `ChatEvent`。`chat` 携带 Chat；`chat-removed` 携带 chatId；`item` 携带 chatId 与 item；`delta` 携带 chatId、itemId、field、delta、offset；`items-reset` 携带 chatId 与 items。Preload `onChatEvent(listener)` 返回解除函数；按聊天/数据源过滤，在切换或卸载解除。聊天事件用于重新查询，不是许可或终止证明。未新增任务 push channel。
- **轮询** Monitor 可见且有活跃任务时默认 2 秒有界轮询，错误退避至 10 秒。单个查询避免并发重叠；切换任务、项目、过滤条件或数据源后，丢弃旧查询代次的迟到结果。到达终态后最后一次读取任务与事件。隐去或卸载停止计时与消费。
- **任务分页** 默认 30，允许 1–100 整数，cursor UUID 为最后项的 taskId。按 createdAt 倒序再按 taskId 倒序。同一游标只在同一 projectId/chatId 查询内复用。记录更新可改变分页视图，不承诺跨请求快照。cursor 缺失是首批，`nextCursor:null` 表示此次没有更多页。
- **事件分页** 按每任务连续递增 sequence 读，cursor UUID 为 eventId。重连或轮询时用最后已收 eventId 衔接，包括上次返回 `nextCursor:null` 的情况。去重 eventId 并核对 sequence；缺页或 invalid cursor 时重新同步并显示不完整状态，不从其他任务补数据。
- **取消** `execution.cancelTask(taskId)` 幂等返回当前任务状态，先作废受控授权。未确认外部终止可显示 `cancelling` 或 `recovery_required`。对读请求本地停用旧视图不会中止已送出的 IPC。对 `revise` 回执的丢弃不撤销该请求；需使用已接线的 stop 并重取状态。C01 无 resume/retry 或通用授权写接口。

[C01 数据契约](B7_C01_CONTRACT.md) · [机器可读 IPC 与数据定义](B7_C01_CONTRACT.json)
