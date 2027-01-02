# B7.5-C 多运行环境联合验收

状态为 review_required。分支 integration/b75-unified，基线 b28c9a6，保留已有 10 个修改文件和 2 个未跟踪测试。仅新增本记录和[结构化报告](../../agents/integration/B75-C.json)。未改业务代码、合并、推送或进入 B8。

真实 Electron 使用已有 B2 工作区构建的临时副本。通过应用接口驱动方案与受控补丁，Skydive 操作真实交接和记忆弹窗。使用临时项目 JointCheck、现有 Codex 登录及 OpenCode 免费模型。Claude SDK 握手通过，应用未发现 Anthropic API 密钥，未完成推理。类型检查和 39 项定向测试通过，未重建或全量回归。

- Codex 按审批将 token.txt 从 NAVY-318 改为 SKY-319。新 OpenCode 方案初始未批准，复用源审批被拒，独立批准后读到工作树中的 NAVY-318。三棵受限工作树均无 Git 变更。
- 两端并行时取消待批准的 Codex 写入，OpenCode 继续完成。重启后 3 项完成、1 项取消，39 条事件归属匹配。
- 同一项目标记分别授权。使用前撤销的 Codex 回复 NONE，同轮仅 OpenCode 有分发记录，重新授权后 Codex 收到标记。已关闭测试共享。

## 下一会话的复核条件

1. 检查 galaxy-code/src/main/agent/manager.ts 的 readHandoff、memoryRecipient 和 handoffTranscript。新目标尚未创建工作树时附带记忆预览失败，不带记忆则成功。保留身份校验，明确可授权时间，并验证撤销和工作树变化时拒绝分发。
2. 交接文本应提醒目标重新读取文件，不得声称未提交修改已同步。使用源目录与目标工作树内容不同的样本复测。
3. Claude 需在应用中配置可用 Anthropic 凭据后再补测。真实推理仍限获授权的临时项目。等待用户确认后再实施修复。
