# B3 测试报告

日期 2026-12-23。macOS，Node.js 24.15.0，npm 11.12.1，Vitest 3.2.7。本轮使用临时项目、隔离的应用数据及模拟模型/ACP 对端，无真实 API Key 依赖。

## 1. 自动化测试

| 测试 | 通过/总数 |
|---|---:|
| B0/B1/B2 原有全部测试 | 64/64 |
| proposalManager.test.ts | 19/19 |
| proposalIntegration.test.ts | 9/9 |
| 总计 13 个测试文件 | **92/92（100%）** |

运行 `cd galaxy-code` 后 `npm test`。定向命令 `npm test -- tests/main/omniharness/proposalManager.test.ts` 和 `npm test -- tests/main/omniharness/proposalIntegration.test.ts`。集成测试使用真实主进程、Git、JSON-RPC 及本机 MCP Bridge，环境需要允许本机 loopback 监听。

| 验收组 | 覆盖 |
|---|---|
| A | v1/v2 完整正文、规范化 SHA-256、parentVersion、冻结、对比、Repository 重建读取 |
| B | 批准、拒绝、撤销、陈旧审批、不同 scope、旧版 supersede、篡改摘要检查、缺失指针历史阻断、草稿不可读时保留历史及撤销能力 |
| C | 真实 ChatManager Plan 自动保存、裸路径及无批准拒绝、实际 Native Build 内容与冻结版一致、Renderer 字符串无效、准备过程中草稿变化、排队请求在新版本后拒绝、运行中等待写入时撤销、运行中审阅新版本取消旧授权、Fork/Side Chat 拒绝继承批准、原版普通 Native 请求、合成 OpenCode Restricted Build 创建真实 Worktree 与关闭直接写入 |
| D | 10 个并发版本连续编号、审批与修订两种排序、实际 atomic rename 失败保留原记录、同时写入独立临时文件、持久化异常与损坏历史拒绝 |
| E | B2 64/64 原用例，包括真实 Git Worktree 和本机 MCP；typecheck、build、桌面 IPC、Terminal、真实 PlanReview 和重启验证 |

初次未提升权限的 ACP 集成用例出现 chat.status=error，允许本机监听后七项断言通过。第一次提升权限运行还产生一次异步 JSON 写入 rename ENOENT，可能来自同一时间戳的临时文件竞争或测试清理时序。随后为 writeJsonAtomic 使用独占随机临时文件，并在 fixture 清理前等待当前写入，新增并发和实际 rename 失败测试。最终全套退出码 0，未处理异常 0，失败 0。

## 2. 构建

- `npm run typecheck` 主进程与 Renderer 通过。
- `npm run build` 主进程、Preload 和 Renderer 全部成功，原有混合动态/静态 import 与 CSS ::highlight 两项非致命警告。
- 依赖锁文件未升级。

## 3. 真实 Electron UI 与重启

通过 `audit/launch-audit.cjs` 的 OMNI_GUI_PROPOSAL=1、OMNI_GUI_TERMINAL=1 模式，在临时 home、userData、项目及 Git 中启动已编译应用。通过真实 UI 点击审阅 v1、批准，修改保存草稿，向真正 IPC 发出旧 Build（被拒绝，未调用模型），刷新并展示 v2、差异与历史选择、拒绝 v2。

```json
{"platform":"darwin","models":87,"loaded":true,"registeredProject":true,"read":true,"listed":true,"git":true,"diff":true,"terminal":true,"proposal":{"approved":true,"staleRefused":true,"diff":true,"history":true,"versions":2,"rejected":true,"buildDisabled":true}}
```

使用完全相同临时用户数据以 OMNI_GUI_PROPOSAL_RESTART=1 重新启动应用，经真实 IPC 复核结果。

```json
{"versions":2,"first":true,"second":true,"parent":true,"superseded":true,"rejected":true,"blocked":true}
```

两次进程均退出码 0。旧 Build 错误日志为满足预期的拒绝。随后加入运行中修订、不可读草稿、继承上下文的边界用例，最终重新运行全量 92 项及 typecheck/build 均通过。

## 4. 未验证项

真正的模型执行与 OpenCode 自有操作边界仍需真实 Runtime 测试，B2 的 OS 和路径竞态限制延续。Build 在准备期间、排队及最终启动时校验，实际运行中撤销阻断受控后续入口；已开始的操作及外部进程效果不可回滚。B4 将引入持久化 ExecutionTask、能力快照引用、完整任务授权代次与恢复。单实例 JSON 原子替换保护进程异常退出期间的完整记录，尚未实现完整断电耐久确认。
