# OmniHarness

OmniHarness 是一个基于 [Galaxy Code](https://github.com/galaxysj/galaxy-code) 的桌面 AI 编程工作区。你可以让 Agent 先写方案，逐版确认修改范围，再启动执行。任务结束后，可以回看批准记录、执行时间线和文件变更。

**当前为开发预览版。** B7.5-C6-FINAL（含中文界面、跨 Agent 交接、任务权限治理、Runtime 切换自动撤销方案 A 与项目记忆）已合并至 `main`。

## 在 macOS 上安装与启动

准备 Git、Node.js 22.12+、npm 和 Python 3.10+。在新目录中安装，已有工作区可以继续保留。

```sh
git clone https://github.com/BandaHana/OmniHarness.git &&
cd OmniHarness &&
(cd galaxy-code && npm ci) &&
./"Open OmniHarness.command"
```

以后双击 **OmniHarness** 目录下的 **Open OmniHarness.command** 即可。启动时终端会打印实际应用目录，应指向仓库根目录的 `galaxy-code`。

| 运行环境 | 接入与权限 |
| --- | --- |
| Galaxy Native | 支持自定义 OpenAI 兼容 API，由宿主控制工具权限 |
| OpenCode Restricted ACP | 使用独立工作树和私有配置，不能假定已继承本机登录 |
| Codex App Server | 需要本机 Codex 和登录状态，受控编辑需逐次确认 |
| Claude Agent SDK | 需要 Anthropic 凭据，当前为实验性、未经真实推理验收 |

### 还原早期预览版（`candidates/custom-api-setup`）

以下步骤只适用于需要复现早期自定义 API 预览版的用户。在仓库根目录执行。已有 `candidates/custom-api-setup` 时可跳过还原。

默认启动已指向根目录 `galaxy-code/`；仅当需要启动早期快照时才使用 `candidates/custom-api-setup`。

```sh
git clone https://github.com/BandaHana/OmniHarness.git
cd OmniHarness
mkdir -p candidates && mkdir candidates/custom-api-setup &&
git archive 95aadfc5a139924449b2a9ffb4aee8ee8b2964b7 galaxy-code src pyproject.toml .python-version |
  tar -xf - -C candidates/custom-api-setup &&
git apply --directory=candidates/custom-api-setup/galaxy-code snapshots/custom-api-setup.patch &&
(cd candidates/custom-api-setup/galaxy-code && npm ci)
```

安装完成后，双击 [Open OmniHarness.command](Open%20OmniHarness.command)，或在仓库根目录运行以下命令。以后启动只需这一步。

```sh
./"Open OmniHarness.command"
```

## 用自己的 API 开始对话

1. 打开 **Settings → Providers → Add custom API**。
2. 填写服务名称、服务商提供的 **Base URL**（例如 `https://api.example.com/v1`）和 **API key**。无需鉴权的本地服务可以留空密钥。
3. 点击 **Find models** 选择模型。如果服务商不提供模型列表，直接填写 **Model ID**。多个 ID 用英文逗号分隔。
4. 点击 **Add provider**。回到聊天窗口，在模型选择器中搜索刚填的服务名称，选中模型即可对话。

如果要让 Agent 读写代码，请选择支持工具调用的模型。自定义 API 用于 Galaxy Native，Codex 和 Claude 等外部工具需要单独配置。

## 试一次从方案到执行

在侧栏添加项目，切换到 **Plan** 模式，试着提出一个范围明确的任务。

> 给现有的登录表单补一个空密码测试。只改测试文件，先告诉我准备改哪里，以及怎么验证。

- **审阅方案** · 如果方案还涉及修改登录逻辑，可以要求缩小范围。每次修订都会生成新版本，确认后批准对应版本，再点击 **Build**。
- **跟踪执行** · 在 **Execution Monitor** 中打开任务，查看批准版本、执行时间线和文件变更。运行中可以请求取消，取消后仍需核对已经写入的改动。
- **复用项目记忆** · 在 **Project Memory** 中保存测试命令或项目约定。切换对话或 Agent 时，可以选择要共享的条目。

先用只读任务核对范围。允许修改时选择受控编辑，权限变更会生成新方案版本，需要重新批准，每次编辑还要单独确认。切换运行环境会立即撤销尚未消费的批准（方案 A），切回原环境也不会自动恢复。交接给另一个 Agent 后，请让它在自己的工作树重新读取文件，未提交的改动不会自动同步。

## 验收进度与限制

[B7.5-C6-FINAL 交接记录](https://github.com/BandaHana/OmniHarness/blob/c225660d352915fc7c4ced0a36ecf239c5d1626d/reports/handoffs/B75-C6-FINAL/HANDOFF.md) 与 [结构化报告](reports/agents/integration/B75-C6-FINAL.json) 记录了合并前的最终验收结果：全量 Vitest **394 passed、2 skipped、0 failed**，启动器测试 **6/6**，并发重复验证 **20/20**，全新 `npm ci` 与独立启动验收通过。审批与 Runtime 切换并发一致性、重启后配置指纹稳定性及共享记忆原生弹窗场景已完成验证。B8 尚未启动。

Claude Agent SDK 仍为实验性、未经真实推理验证（`validation_state: unverified`）。受治理的 Codex 和 OpenCode 任务依赖 macOS 文件访问限制，其他平台会拒绝启动。OpenCode 网络未隔离。Native 和 Claude 依赖宿主工具检查。Git 工作树只分开文件，无法提供系统级隔离。取消后若任务显示需要恢复，请检查文件和外部进程。

## 开发与验证

开始前阅读 [开发规范](AGENTS.md) 和 [最新交接](reports/handoffs/HANDOFF.md)。所有 Agent 在同一工作区的 `dev` 分支修改，验收后由协调者合并至 `main`，仅推送 `main`。首次克隆后在仓库根目录从最新 `main` 执行一次 `git switch -c dev`。已有 `dev` 时直接复用。

在仓库根目录执行以下检查：

```sh
cd galaxy-code
npm ci
npm test
npm run typecheck
npm run build
cd ..
node --test tests/open-omniharness.test.mjs
```

在 `galaxy-code/` 下运行 `node scripts/golden-path/release-check.mjs` 可做离线发布检查。它只覆盖静态检查和模拟测试。全量 ACP 测试需要本机回环连接。macOS 构建后，可用 `node scripts/golden-path/electron-probe.mjs /tmp/omni-probe.json` 检查隔离配置下的 Electron IPC、编辑、取消和重启持久化。用 `node scripts/golden-path/runtime-init.mjs` 检查运行时协议启动。上述检查均不能证明真实模型推理已通过。

如需运行旧版预览，请将上述目录切换到 `candidates/custom-api-setup/galaxy-code`。

[源码快照](snapshots/) 中的 `custom-api-setup.patch` 对应默认开发版，`ui-03-redesign.patch` 是基于较早功能版本的中文界面预览。两份补丁独立使用，不能叠加。安装包仍待验证。

[旧预览源码归档](https://github.com/BandaHana/OmniHarness/tree/2624d64c7354a91b98e62802ed8603d01662dfaa/candidates) 保留了快照之后的本地界面变化。[试用反馈修复](https://github.com/BandaHana/OmniHarness/tree/1261602cd3af449be055c1793e3821dacbc9bad5) 基于统一开发版，独立于 C4。

## 许可

OmniHarness 使用 [MIT 许可证](LICENSE)，保留 [Galaxy Code 的原始许可声明](galaxy-code/LICENSE)。
