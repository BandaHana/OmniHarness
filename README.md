# OmniHarness

基于 [Galaxy Code](https://github.com/galaxysj/galaxy-code) 的本地 AI 编程工作区。可以审阅和修订方案、批准执行、查看任务进度与变更，并在同一项目的对话间分享选定的记忆。

## 启动

在 macOS 上双击 [Open OmniHarness.command](Open%20OmniHarness.command)。本机默认打开 `candidates/custom-api-setup/`。独立中文界面通过 `./'Open OmniHarness.command' candidates/ui-03-redesign` 预览，功能基线较早。

在 **Settings → Providers → Add custom API** 填写名称、Base URL 和 API Key，点击 **Find models** 选模型，或手填 Model ID。保存后在聊天框搜索服务商名称。编程任务需要支持工具调用的模型。

## 从仓库还原

根目录 `galaxy-code/` 是旧基线。新检出时先还原默认版，否则启动器可能打开旧版。两份[源码补丁](snapshots/)各自基于同一提交，无需历史候选目录。使用 Node.js 22.12+ 和 npm，原有 Python 测试需要 Python 3.10+。

在仓库根目录执行以下命令，仅用于目标目录尚不存在的情况。

```sh
mkdir -p candidates &&
mkdir candidates/custom-api-setup &&
git archive 95aadfc5a139924449b2a9ffb4aee8ee8b2964b7 galaxy-code src pyproject.toml .python-version | tar -xf - -C candidates/custom-api-setup &&
git apply --directory=candidates/custom-api-setup/galaxy-code snapshots/custom-api-setup.patch &&
(cd candidates/custom-api-setup/galaxy-code && npm ci)
```

本机唯一一份 Electron 在默认版的 `galaxy-code/node_modules/`。根目录旧基线和中文预览版通过相对链接复用它。请从默认版维护依赖。

应用测试、类型检查和构建分别在默认版的 `galaxy-code/` 中执行 `npm test`、`npm run typecheck` 和 `npm run build`。真实服务商及安装包仍需验收。

[MIT 许可证](LICENSE) · [Galaxy Code 许可证](galaxy-code/LICENSE)
