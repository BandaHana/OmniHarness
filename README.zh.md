# OmniHarness

[English](README.md) | 中文

OmniHarness 是面向编程智能体的 macOS 桌面工作区。你可以在智能体修改项目之前审阅方案，执行时跟踪进度，完成后逐项检查代码变更。

同一工作区支持 Galaxy Native、OpenCode 和 Codex。切换运行环境时，尚未使用的批准会立即失效。

> **开发预览版。** Claude Agent SDK 仍为实验性功能，尚未通过真实推理验证。

## 从源码启动

请先安装 Git 和 Node.js 22.12+（含 npm）。可选的 Python Core 及其测试需要 Python 3.10+。

```sh
git clone https://github.com/BandaHana/OmniHarness.git &&
cd OmniHarness &&
(cd omni && npm ci) &&
./"Open OmniHarness.command"
```

以后双击 `Open OmniHarness.command` 即可启动。

## 试试第一个任务

添加项目，选择已配置的运行环境，切换到 **方案对齐** 模式。以带有登录表单的项目为例，可以这样提问。

> 找到登录表单校验密码的位置，提出一个空密码测试方案。只允许修改测试文件。

检查方案涉及的文件和验证步骤。你可以要求调整方案，也可以批准后点击 **执行** 开始执行，再到 **智能体监控** 中查看文件差异。

## 许可

[MIT 许可证](LICENSE) · [上游许可声明](omni/LICENSE)
