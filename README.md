# OmniHarness

OmniHarness 是一个基于 [Galaxy Code](https://github.com/galaxysj/galaxy-code) 的桌面 AI 编程工作区。你可以让 Agent 先写方案，逐版确认修改范围，再启动执行。任务结束后，可以回看批准记录、执行时间线和文件变更。

**当前为开发预览版。** 有 OpenAI 兼容 API 的用户可以直接接入自己的模型。项目也接入了 OpenCode、Codex 和 Claude，各自的登录要求和工具权限有所不同。

## 快速开始

以下步骤适用于 macOS。请先准备 Git、Node.js 22.12+、npm 和 Python 3.10+。

**首次启动请先还原开发版。** 仓库根目录的 `galaxy-code/` 保留了早期版本。直接运行它会缺少自定义 API 等新功能。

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

外部 Agent 可能自行执行工具。执行监控只展示已收到的事件，Git 工作树也不提供操作系统级隔离。

## 开发与验证

在默认开发版目录运行以下检查。

```sh
cd candidates/custom-api-setup/galaxy-code
npm test
npm run typecheck
npm run build
```

[源码快照](snapshots/) 中的 `custom-api-setup.patch` 对应默认开发版，`ui-03-redesign.patch` 是基于较早功能版本的中文界面预览。两份补丁独立使用，不能叠加。真实云端服务和安装包仍待验证。

## 许可

OmniHarness 使用 [MIT 许可证](LICENSE)，保留 [Galaxy Code 的原始许可声明](galaxy-code/LICENSE)。
