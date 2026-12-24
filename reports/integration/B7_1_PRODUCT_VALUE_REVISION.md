# OmniHarness B7.1 产品价值修订

本次确立以 **Understand → Align → Execute → Verify → Remember** 作为可验收的完整用户流程。首批让用户能审阅并纠正 Agent 理解，第二批让用户能核对执行结果并在后续对话复用经授权的项目事实。

## 原路线保留与实际变更

- 保留全部 **17/17 个原任务 ID**，其中 **15 个留在原批次**。`B7-C06` 和 `B7-U07` 提前至 Batch 2，解除对 Batch 3 视觉 Artifact 的依赖。
- 新增 **6 个任务**。C07/C08/U09 交付记忆，C09/U10 交付范围核对，I02 验收跨 Runtime 产品链路。
- 保留三个产品批次、独立 R 轨、原 Batch 1 七个任务和 C01 先行策略。Memory 与只读 Scope 从延期进入 Batch 2，ETA 和强制范围策略仍单独排期。
- 基线为 `integration/phase-b6-2-roadmap` 的 `3b6b5cff485bb5847dc3a1706e190e9d6f6c8b20`。同时核对 B6 审查及优先级分支 `85356a25ab0e839b3f3a1cbe18f10b6ddb80bc98` 的现有文档，历史审查原件未改写。

## A · Intent Alignment 体验

当前 PlanReview 仍用原始预览弹层，SidePanel 已具备 Markdown、编辑、Git Diff 和 VisualView。本计划把现有正式阅读区域接到 Main 冻结版本的内容。评阅 Markdown 使用安全配置；旧 Markdown 未结构化时仍完整阅读，字段显示未知。批准始终绑定同一完整版本和内容哈希。

| 阶段 | 用户体验 | 最低验收 |
| --- | --- | --- |
| 1 · 正式预览与完整纠错 | 通俗目标、预期最终结果、主要步骤、预计文件或模块、重要技术假设和不确定性、必要时的静态视觉说明 | 新用户可在同一 SidePanel 读懂目标、结果和实施范围，无需读原始 Markdown 弹窗。缺项标为未知并显示完整冻结正文。 至少用一条多步骤或 UI 任务验证可核对的静态预览，简单任务允许省略。 v1 内容和批准可只读查看，v2 从未批准状态开始。使用 v1、变更后的草稿或过期引用发起 Build 均由宿主拒绝。 |
| 2 · 任务相关结构化预览 | 现有 Diff 任意版本比较、可展开技术细节、按任务类型选择路径清单、步骤/流程或 UI 结构示意 | UI、流程和重构分别显示同一冻结版本中的合适结构，信息不足时仍显示完整正文。 可比较 v1 与 v3；技术层、结构化预览和批准按钮指向同一版本。预览是计划表达，使用既有只读渲染。 |
| 3 · 高级视觉 Artifact 与交互预览 | 基于明确版本、项目、内容哈希的可选 Artifact、批准范围、示意与实际实现可区分 | 检查工作区与 artifact 归属，哈希/版本失配或安全渲染不可用时回退到静态方案。 通过现有受约束 VisualView/Markdown 验证至少一种安全交互示意，无网络、脚本或高权限能力的扩张；最终依现有渲染能力和单独安全评审核验。 |

首批纠正入口覆盖 **Agent 理解错了、目标偏差、缺少要求、修改预期结果**。Agent 必须描述上一版误解、重述纠正意图并生成完整新方案；Main 保存新 ProposalVersion，旧版本与审批历史可读，新版本待用户批准。没有必要视觉内容的任务不强制预览；需要示意的任务先用现有 Markdown 中的静态结构图、表格或流程表达，复杂互动留到第三阶段。

## B · Shared Project Memory MVP

现有 `services/memory.ts` 的 `MEMORY.md` 不按项目 ID 分开。Restricted ACP 当前在 `gatherContext` 跳过全局记忆。批次 2 用现有 TS Main 持久化新增项目级权威，单独冻结 M1 读写与 M2 注入审计，无需 Python Core 或额外服务。

| 字段 | 类型及原因 |
| --- | --- |
| `memoryId` | `uuid`。Main 发放的稳定条目标识，与路径无关。 |
| `projectId` | `registered project ID`。唯一租户键，从可信 project/session/task 绑定派生。 |
| `content` | `string`。用户可核对的短事实/说明，应用每项与总上下文大小上限。 |
| `source` | `{kind, reference, verification}`。用户陈述、Agent 建议、宿主证据分开。reference 只记录已校验且允许显示的引用，Agent 建议为 unverified。 |
| `sourceTaskId` | `uuid\|null`。计划或用户编辑没有 task 时可空；存在的 task 必须同项目。 |
| `sourceRuntimeId` | `RuntimeId\|null`。Runtime 建议由 Main 记录实际 Runtime，用户编辑允许 null。 |
| `createdAt` | `ISO UTC`。首次写入时间，由 Main 声明。 |
| `updatedAt` | `ISO UTC`。每一版确认更改的时间，读和注入不更新时间。 |
| `confidence` | `unverified\|user_confirmed\|host_verified`。证据/用户确认等级，无数值置信度伪精度。人工确认不等于宿主实测。 |
| `freshness` | `current\|stale\|unknown`。主观陈旧标记或匹配基准失效，与可信等级独立。 |
| `status` | `proposed\|active\|superseded\|deleted`。更新、冲突和删除可见；只有活动且符合授权约束的版本可被自动选中。 |
| `revision` | `positive integer`。更新、删除、冲突检查和实际注入均绑定版本。 |
| `supersedesMemoryId` | `uuid\|null`。可选的替代关系保留审计，不能跨项目引用。 |
| `verifiedAgainst` | `{workspaceRef?,baseCommit?,evidenceRef?}\|null`。可选验证基础，基础变化时重新核对或标 stale，不以时间猜测正确性。 |

**持久化与项目身份**

- **位置** Electron userData/omniharness/projects/<validated-projectId>/memory.json 与最小注入审计记录
- **写入与查询** 复用现有原子写入、schema 校验和每项目串行写入；写操作带 expectedRevision。查询采用项目内关键词/标签、已确认等级和最近相关性，有界结果和字节上限。
- **重启** 从已提交 JSON 恢复。损坏、身份未知或缺授权时停止注入并明确告知，不能退回全局记忆。
- **项目移动和变更路径** 路径不是存储键。经用户重新定位且 Main 验证的同一 projectId 继续使用原记录；路径/工作区基础改变时重新校验引用并标 stale 或 unknown。路径相同的新 ID 不读取旧库，合并与转移需显式授权。
- **旧记录** 旧项目无分区时按空列表处理；全局 MEMORY.md 和既有数据可保留供用户检查并逐条导入，不能自动转成项目已验证事实，也不作为已纳管项目的跨项目 fallback。
- **冲突、更新和删除** 同一条目用 expectedRevision 拒绝陈旧覆盖。相互矛盾的条目保留其来源及状态，默认不注入冲突版本，交由用户选择、修订或标过时。更新产生新 revision，删除先停止将来检索/注入并在审计保留最小 tombstone。

**读写和上下文**

- **Native** Main 仅在校验 projectId、活跃 session 或 task 绑定且获许可后做相关性选择，默认只注入活动、未过时且有足够证据的少量条目。 沿用受控工具入口和显式用户确认；模型提出新增/替换/删除建议，Main 校验 capability、task/generation（如适用）、条目源与 expectedRevision，用户逐项确认差异后原子提交。旧全局 Memory 路径不能作为纳管项目写入入口。
- **Restricted ACP** 由 Main 在启动和发送前复核活跃的 Restricted 连接/任务/工作区及同一 projectId。仅用经用户明确允许传给此目标 Runtime 的所选条目与修订（preview/consent），走宿主生成的只读上下文段。 无宿主 Memory 写入口、无额外 ACP 文件通道、无新增 Bridge 工具或任意仓库路径；仍保留独立 Worktree、现有 fs/read_text_file 与 Ask/TodoWrite 约束。
- **用户** 通过既有 SidePanel 新增项目检索/条目详情和注入明细；只读当前经验证项目。 Main typed IPC 验证项目与记录归属，用户可确认、改正、标 stale、解决冲突或删除，不可任意改变来源证明。

已确认条目不是指令。把选择结果作为带来源的数据上下文与冻结正文和授权分开。Native 与 Restricted ACP 都按同一项目、同一记录修订与明确许可选择；Restricted ACP 仍不得访问记忆仓库、写记忆或新增工具。

**实际注入审计**

- 记录 `auditId`, `projectId`, `chatId`, `taskId 或 turn/request ID`, `RuntimeId`, `workspaceId 或 null`, `authorizationRef`, `selected entries(memoryId,revision,contentHash,source)`, `selection/rejectionReason`, `createdAt`, `dispatchState`, `bounded text actually attached or sealed local reference`。状态以 `prepared`, `attached`, `failed_before_send`, `dispatch_attempted` 区分。
- 把选择结果作为带来源的数据上下文与冻结 ProposalVersion 分栏。发出前重新检查项目、Runtime、绑定、授权、状态和条目版本；上下文范围变化需重审明确授权。记忆文本不能扩大批准、执行权限或 Gate。真实 Provider 出站依旧需要 R 轨授权。
- 先保存审核记录，再在最终组装请求位置记录实际附上的文本或可复验的受限快照引用。组合或落盘失败时停止注入；若批准的任务依赖该上下文则停留复审。
- attached 记录实际提交给适配器的项目记忆，不证明模型已接收或遵循。日志只保留必要记录和可见的脱敏原因。
- 删除或撤销授权立即阻止后续附送。受限审计正文保护与清除策略另定，清除后只留 IDs/哈希与原因，引用明确标不可回读。已经外发的副本无法从宿主撤回。

## C · Scope Deviation Awareness

**Scope Deviation 是事后只读核对，不是事前写入拦截。** 分类是给用户核对的观察说明，Unexpected 表示超出已明确写下的预期，不能作为违规、暂停或回滚依据。

- **批准范围** 只从 ExecutionTask 的 ProposalBuildBinding 引用已批准并核对内容哈希的 ProposalVersion。以当时版本的冻结 Markdown 中清楚列出的文件/目录/模块为预期，并记录章节与原始声明。 首批提示采用清楚的“预计文件或模块”段；批次 2 仅识别明确 repo 相对文件、明确包含子路径的相对目录和 Main 可验证的模块映射。迁移旧方案不补写范围。只有方案明确表达范围完整且无含糊条件时标 explicit_complete。 笼统模块、推测范围、动态路径、排除项冲突、不可校验相对路径或没有明确范围保持 partial/unknown；禁止自动推断文件列表、跟随链接或以当前草稿替代。
- **实际证据** WorkspaceChangeEvent，要求 taskId、绑定 workspaceId/目录身份和观察基线一致；只用 Main 验证的 workspace 对应结果。 可引用已绑定工作区的宿主 checkpoint 或已跟踪 Git Diff。HostExecutionEvent 只在明确记录到独立观察的文件结果并可绑定时补证，不用普通操作请求、自报或仅工具成功推断落盘。补充证据仍标来源和覆盖。 现有 checkpoint 可能被排除、截断、缺失，且文件事件为 changed 路径。先表达 per-path coverage 和诊断，只有可信快照能证明该预期路径覆盖时才判“未观察到变化”。任务后续手工 Git Diff 单列观察时点，不能冒充该任务当时证据。 明确 rename 观察保留 oldPath/newPath 对并分别按源与目标判断。只有 changed 路径时不猜 rename；删除需要证据明确或只显示 changed，路径映射不可靠则 Uncertain。

| 分类 | 判定依据 |
| --- | --- |
| Expected | 变化已有已绑定宿主观察，路径明确匹配批准版本的预期文件或可靠的目录/模块映射。 |
| Unexpected | 变化已有已绑定宿主观察，路径可核对且批准版本的预期是明确完整集合或含明确排除，能够判断该路径未提及。只描述计划差异，不能称违规。 |
| Uncertain | 范围缺失/不完整/不可映射，缺少可信实变动、证据不匹配、截断/覆盖不明或解释有冲突。单纯匹配失败不能直接变为 Unexpected。 |
| Unchanged | 预期路径有可靠的前后覆盖，且对应基准与终点都未观察到变化。若只有无事件/缺样本则 Uncertain；瞬态变化可能未观察。 |

用户可以查看以下内容。

- 批准版本/哈希、观察时点与覆盖说明
- 预期文件/模块清单和宿主观察到的实际路径
- 四类筛选，突出 Unexpected 与 Uncertain
- 每项依据，可见原声明、来源、观察事件/快照及覆盖限制

专项测试须覆盖下列情况。

- 完全符合预期
- 新增且未在明确完整预期中提及
- 修改预计之外文件
- 明确删除与仅 changed 的区分
- 明确 rename 的旧端和新端、只有路径变化时保留未知
- 工作树或项目路径变化及重定位
- 预期不明确、无法映射、部分范围
- 缺失/截断 WorkspaceChangeEvent 与 AgentActivity 不作证据
- Native 和 Restricted ACP 多 Runtime 同证据规则
- 任务绑定 v1 后出现 v2，仍按批准 v1 核对
- 已观察未改变和没有观察到数据可区分

## 未决事项

- 用户是否批准 Batch 1 及 R 轨的独立环境、模型、OpenCode 路径、预算、数据出站。C01 双方签收精确类型后才开始共享实现。
- Batch 2 的记忆本地保存上限、可检查附送正文的默认保留/清除期限、Restricted ACP 分享授权交互。默认最小出站且隐私优先。
- 范围 Markdown 约定、哪些目录/模块映射可确认、现有快照对 rename 和路径级 coverage 的可证明性；无法确定时默认 Uncertain。
- Batch 3 的外部 Artifact 是否进入批准内容哈希与既有渲染边界。Python 迁移和硬范围拦截保留独立议题；ETA 仍等待真实样本与另行授权。

[最终路线图及任务清单](B7_FINAL_ROADMAP.md) · [结构化修订](B7_1_PRODUCT_VALUE_REVISION.json)
