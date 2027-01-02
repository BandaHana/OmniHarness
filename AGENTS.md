# OmniHarness 开发与交付规范

适用于 Codex、Antigravity、DeepSeek Harness 及其调用的所有 Agent。进入子目录仍须遵守本文件。修改 Agent 规则须有项目所有者明确授权。

## 1. 开工前

1. 阅读本文件、README.md、唯一的 [当前交接](reports/handoffs/HANDOFF.md) 和本任务相关的结构化报告。修改 galaxy-code/ 前再读该目录的 AGENTS.md。
2. 确认仓库根目录、当前分支、HEAD、工作区和远端状态。用源码、测试和 Git 历史核对交接中的结论。发现用户改动先保护，不能覆盖、顺手提交或清空。
3. 明确任务范围、验收条件、文件负责人和发布负责人。小任务直接执行。架构、权限、产品行为和不可逆操作有未决事项时，先给出方案并取得用户决定。
4. 一次只推进一个已授权任务。交付后停止。B8 及后续大阶段须单独获得明确批准。

## 2. Agent 与模型分工

### Codex

由 Astra 负责规划、调用和验收。开始时核对当前环境实际提供的最新模型标识及推理档位，不把版本号写死。

| 模型 | 职责 |
| --- | --- |
| Astra | 仅拆解任务、分派调用、审阅结果、组织验收和汇报。严禁写代码、改代码、生成补丁、测试、调试脚本或通过命令间接写入代码。可调用已有检查并阅读结果。 |
| 最新 Luna，High | 默认主力编码模型。负责实现、重构、测试、调试脚本和常规修复。 |
| 最新 Sol，High | 负责高难问题，包括并发、执行权限、跨运行时故障和 Luna 未解决的复杂缺陷。解决后交回 Luna 集成。 |

所有 Codex 编码工作只允许使用上述两个模型的 High 档。调用前确认实际模型和档位，记录实际执行者。无法选择或核实所需模型时，暂停受影响的编码并说明缺失的能力，不降档、不让 Astra 代写、不声称已切换。模型角色约束适用于开发过程，不改变产品内用户的 Runtime 选择。

### Antigravity 与 DeepSeek Harness

各自选择模型，无需套用 Codex 模型分工。调试、协作、权限、验证和交付规则对所有工具一致。

## 3. 调试与人工验证

- 在用户授权范围内，能通过代码、脚本、日志、命令行、单元测试、集成测试或无界面程序验证的，直接执行，无需逐项询问。遵守宿主权限、数据保护和项目审批，不绕过环境限制。
- 不调用 Computer Use 操作用户桌面。确实需要看界面、点击原生弹窗、登录或人工判断时，先完成其余可自动验证项，再交给用户操作。
- 给出可照做的编号步骤，包含系统及版本、启动目录和命令、测试数据、入口和按钮、逐步预期、失败时停止的位置、需要截取的画面和日志、如何恢复现场。提醒遮挡密钥、账号、私有路径和项目内容。
- 等待用户回传截图或结果后再判定。没有证据时明确标记待人工验证。不得把模拟测试、脚本结果或截图推断写成真人操作或真实模型推理。

## 4. 一个工作区，两条分支

- main 是已交付基线。dev 是唯一修改分支，长期复用。所有 Agent 在同一个仓库根目录、同一份 dev 上工作。禁止另开任务分支、个人分支、开发 worktree 或独立副本并行修改。该规则不移除产品自身的工作树隔离功能。
- 指定一位协调者负责切换分支、暂存、提交、合并和推送。其他 Agent 不改 Git 状态。按文件分工，同一文件同一时间只有一名写入者。共享接口先对齐再实现，接手前重读最新文件和差异。
- 开始时执行 git fetch origin，确认工作区干净。用 git switch main 和 git merge --ff-only origin/main 同步基线，再用 git switch dev 和 git merge --ff-only main 同步修改分支。已有未交付提交时先核对归属和范围。若分叉或存在冲突，停止自动同步并协调处理。
- 仅暂存本任务明确拥有的文件，逐项审查 git diff --cached 和 git diff --cached --check。按逻辑提交，禁止直接在 main 开发、强推、改写已发布历史、破坏性重置、批量清空或擅自丢弃他人修改。
- 完成验收和交接、所有写入者停笔后，由协调者按用户授权执行以下发布流程。用户仅要求评审、暂缓发布或验收未通过时，不合并、不推送。

```sh
git fetch origin
git switch main
git merge --ff-only origin/main
git merge-base --is-ancestor main dev
git merge --no-ff dev -m "merge: integrate approved changes"
git diff --exit-code dev HEAD
git push origin main
git switch dev
git merge --ff-only main
git status --short --branch
git ls-remote origin refs/heads/main
```

逐步检查结果，任何一步失败立即停下。合并前确认 main 没有意外的本地提交。合并后复核变更和相关检查再推送。确认远端 main、本地 main、dev 提交一致，工作区干净。默认只推送 main，dev 留在本地。恢复使用已验证的归档或新增回退提交，不改写历史。

## 5. 产品与工程边界

OmniHarness 基于 Galaxy Code。先理解意图、展示可修订方案、批准特定版本，再透明执行并支持取消与恢复。复用现有 Electron、React、TypeScript、Node.js、ACP、MCP、Monaco 和本地持久化。启动器默认使用根目录 galaxy-code/。旧预览仅供参考。

- 小步修改，优先复用现有模块。保持严格类型和清晰接口。新增依赖、数据库、跨语言服务或大规模重构需明确理由。IPC 合同同步更新 Main、preload、shared 和 Renderer。
- Electron Main 在真实执行边界授权，Renderer 只做展示和交互。权限无法验证时拒绝执行。区分宿主可控操作与运行时自行执行的操作。日志与事后监控不能替代强制检查。
- 方案版本、只读或受控编辑范围、批准记录不可变。范围变化须新版本和重新审批。ExecutionTask 绑定已批准版本、Runtime、工作树及执行代次。每次受控编辑都要新的宿主确认。取消、失效或旧代次不得继续执行。
- 保留每个会话的串行审批锁。切换 Runtime 立即撤销未消费批准，切回不恢复。共享记忆遵循授权和撤销，跨 Runtime 交接不传递执行权限。
- 保持 B2 Restricted ACP 限制。受治理的 Codex、OpenCode 依赖 macOS 隔离，其他平台拒绝启动。Native、Claude 依赖宿主工具检查。工作树不提供系统隔离，不假定网络隔离或子进程退出即所有后代已终止。
- Auto 只读去重须验证工具身份和实际路径，检查符号链接与越界。标题只能用于时间线去重。不得凭外部自报的只读类型放行。只合并同一调用中参数和上下文一致的并发审批，结算后不复用。
- Claude Agent SDK 保持 unverified。选择 Claude 时必须显著提醒尚未通过真实推理验证。按用户决定跳过真实 Claude 推理，直到凭据可用且用户授权验证。不得提交密钥、会话、未脱敏日志或截图。

## 6. 验收标准

修复前尽量复现，记录基线。补最小回归测试，同时验证成功、拒绝和失败路径。涉及权限时覆盖真实执行边界、撤销、取消、并发及受限运行时。涉及界面时按第 3 节验证实际操作。

代码改动在仓库根目录执行以下检查。全新安装或锁文件变化时先在 galaxy-code/ 执行 npm ci。仅文档改动检查链接、路径、报告格式及 Git 差异，按影响补充测试。

```sh
(cd galaxy-code && npm run typecheck && npm test && npm run build)
node --test tests/open-omniharness.test.mjs
git diff --check
```

区分单元、集成、模拟、真实运行时及人工验证。记录命令、退出码、通过数、跳过原因和未测范围。失败不得标为通过，关键验收缺失时不得宣称可交付。

## 7. 唯一交接与证据

- 固定使用 reports/handoffs/HANDOFF.md。所有 Agent 向同一位负责人汇总，由负责人统一写入。禁止创建按任务、阶段或 Agent 命名的交接子目录、副本和附加交接文档。
- 任务进行中保留上一份交接。第 t 个任务完成时，在同一次提交中用完整的新内容替换第 t−1 份。当前树始终只有一份，历史从 Git 查询。失败或中断时保留上次完成的交接，在本任务 JSON 记录进度和阻塞。
- 交接写明任务、实际结果、基线与实现提交、变更范围、验证与证据链接、未测项、风险、下一步和验收条件。只记录已经发生的 Git 操作，提交后用 Git 核对最终合并和远端状态。
- 结构化报告单独保存在 reports/agents/{agent_id}/{task_id}.json，脱敏证据放 reports/evidence/{task_id}/。使用唯一任务 ID，保留历次记录。历史报告中的旧交接路径按当时提交解析。
- JSON 必含 schema_version、agent_id、task_id、report_type、status、progress、summary、deliverables、changed_files、tests、git、blockers、risks、next_action。git 包含 branch、commit、working_tree_clean、uncommitted_changes。进度依据已验证事项填写。
- status 只用 pending、in_progress、blocked、completed、failed、review_required、integrated。测试结果只用 passed、failed、skipped、not_run。区分本地实现、验收、合并和远端发布。
- 最终向用户简报结果、实际提交、测试限制、工作区状态和后续决策。新会话从当前交接接续，无需复制整段聊天。
