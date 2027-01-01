# OmniHarness

OmniHarness 是一个基于 [Galaxy Code](https://github.com/galaxysj/galaxy-code) 的桌面 AI 编程工作区。你可以让 Agent 先写方案，逐版确认修改范围，再启动执行。任务结束后，可以回看批准记录、执行时间线和文件变更。

**当前为开发预览版。** 要体验中文界面、跨 Agent 交接和任务权限，请使用 [B7.5-C4 评审分支](https://github.com/BandaHana/OmniHarness/tree/fix/b75-c4)。这些改动尚未合并到 `main`。

## 在 macOS 上试用 B7.5-C4

准备 Git、Node.js 22.12+、npm 和 Python 3.10+。在新目录中安装，已有工作区可以继续保留。

```sh
git clone --branch fix/b75-c4 https://github.com/BandaHana/OmniHarness.git OmniHarness-C4 &&
cd OmniHarness-C4 &&
(cd galaxy-code && npm ci) &&
./"Open OmniHarness.command"
```

以后双击 **OmniHarness-C4** 目录下的 **Open OmniHarness.command** 即可。启动时终端会打印实际应用目录，应指向 `OmniHarness-C4/galaxy-code`。

| 运行环境 | 接入与权限 |
| --- | --- |
| Galaxy Native | 支持自定义 OpenAI 兼容 API，由宿主控制工具权限 |
| OpenCode Restricted ACP | 使用独立工作树和私有配置，不能假定已继承本机登录 |
| Codex App Server | 需要本机 Codex 和登录状态，受控编辑需逐次确认 |
| Claude Agent SDK | 需要 Anthropic 凭据，C4 尚未完成真实推理验收 |

### 在 main 上还原旧版

以下步骤只适用于需要复现早期自定义 API 预览版的用户。在 `main` 仓库根目录执行。已有 `candidates/custom-api-setup` 时可跳过还原。

此分支根目录的 `galaxy-code/` 保留了早期版本。直接运行它会缺少自定义 API 等新功能。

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

在 C4 中，先用只读任务核对范围。允许修改时选择受控编辑，权限变更会生成新方案版本，需要重新批准。每次编辑还要单独确认。交接给另一个 Agent 后，请让它在自己的工作树重新读取文件，未提交的改动不会自动同步。

## 验收进度与限制

[C4 交接记录](https://github.com/BandaHana/OmniHarness/blob/8f4f7d0/reports/handoffs/B75-C4/HANDOFF.md) 记录了 356 项测试通过、1 项跳过，以及 Codex 和 OpenCode 的真实读写、取消和重启检查。权限界面及原生弹窗、Claude 真实推理、共享记忆撤销和批准后切换运行环境仍需补验。B8 尚未启动。

受治理的 Codex 和 OpenCode 任务依赖 macOS 文件访问限制，其他平台会拒绝启动。OpenCode 网络未隔离。Native 和 Claude 依赖宿主工具检查。Git 工作树只分开文件，无法提供系统级隔离。取消后若任务显示需要恢复，请检查文件和外部进程。

## 开发与验证

C4 在仓库根目录运行以下检查。旧版请将第一行换成 `cd candidates/custom-api-setup/galaxy-code`。

```sh
cd galaxy-code
npm test
npm run typecheck
npm run build
```

[源码快照](snapshots/) 中的 `custom-api-setup.patch` 对应默认开发版，`ui-03-redesign.patch` 是基于较早功能版本的中文界面预览。两份补丁独立使用，不能叠加。安装包仍待验证。

[旧预览源码归档](https://github.com/BandaHana/OmniHarness/tree/archive/local-previews/candidates) 保留了快照之后的本地界面变化。[试用反馈修复](https://github.com/BandaHana/OmniHarness/tree/fix/b75-dogfood) 基于统一开发版，独立于 C4。

## 许可

OmniHarness 使用 [MIT 许可证](LICENSE)，保留 [Galaxy Code 的原始许可声明](galaxy-code/LICENSE)。
