# OmniHarness 工作区入口

**2026 年 12 月 29 日 · 本地候选版，待最终验收**

在 Finder 双击 [Open OmniHarness.command](Open%20OmniHarness.command)。本机默认打开 `candidates/custom-api-setup/galaxy-code/`。如果是新检出的仓库，请先按[还原说明](reports/snapshots/2026-12-29/README.md)恢复候选版，否则启动器可能打开旧版。

## 只有 API 时怎么用

1. 打开 **Settings → Providers → Add custom API**，填写名称、Base URL 和 API Key。
2. 点击 **Find models** 并选择模型。没有列表时可以手填 Model ID。需要改代码时，请选择支持工具调用的模型。
3. 点击 **Add provider**，回到聊天框，在模型选择器里搜索刚填的名称。

这个入口适用于 OpenAI 兼容接口。保存后，当前对话仍使用原来的模型，直到你主动切换。

## 版本怎么选

| 用途 | 位置 | 说明 |
| --- | --- | --- |
| 日常试用、后续验收 | `candidates/custom-api-setup/` | 当前默认版，包含自定义 API、方案审批、任务监控和项目记忆 |
| 回看上一版 | `candidates/host-runtime-project-memory/` | 默认目录缺失时的首个备用版本，需要先装依赖 |
| 查看独立中文界面 | `candidates/ui-03-redesign/` | 基于较早的只读 Codex 版，尚未与当前功能版合并 |
| 追溯旧版 | 根目录 `galaxy-code/` | B0–B3 基线，供还原和对照使用 |

## 本机只保留一份 Electron

唯一的依赖安装目录是 `candidates/custom-api-setup/galaxy-code/node_modules/`。根目录的旧版和独立中文界面通过本地相对链接复用它。三者的依赖清单和锁文件一致，构建输出各自独立。要预览中文界面，在仓库根目录运行 `./'Open OmniHarness.command' candidates/ui-03-redesign`。

请在默认版目录维护这份共享依赖。链接只存在于本机，移动默认版目录会使链接失效。其他历史候选和旧工作树保留源码与报告。如果在这些旧版本中单独执行 `npm ci`，会再次安装 Electron。历史记录中的“最新”以各自日期为准。

## 这次验收到了哪一步

从仓库基线和一份累计补丁还原了当前版本，复用本机依赖，319 项应用测试、类型检查和桌面构建通过。另有 9 项启动器测试和 12 项 Python 测试通过。此前桌面端已用本地模拟服务验证 API 配置、聊天和重启后保留配置。

**发布前还需确认** 中文界面取舍、真实服务商下的编程与取消流程、正式集成和安装包验收。尚未发布。详见[还原说明及验证范围](reports/snapshots/2026-12-29/README.md)和[离线检查记录](reports/snapshots/2026-12-29/offline-check.json)。
