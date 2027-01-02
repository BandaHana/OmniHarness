# B7.5-B 补充验收

整合分支 integration/b75-unified，基线 594cc5b 加已有 10 个修改文件和 2 个未跟踪测试文件。仅提交本轮报告和复现实验补丁，未改业务代码、合并或推送。文件清单与命令见[报告](../../agents/integration/B75-B-RECOVERY.json)。

- 首次本机监听受限，4 项失败。允许回环监听后 337/337 通过。启动器 6/6，类型检查和构建通过，有 CSS 警告。
- Skydive 临时项目新对话中 Codex 共享未允许，历史仍一条，模型返回 NO_MEMORY，本轮本地记录未发现标记。上下文由初始 200,000 更新至 258,400。退出窗口后仍有后台进程，核对测试配置路径后终止，已解除临时登录链接。上轮授权已消费，尚需独立验证使用前撤销。
- 模拟模型和确认框下，真实 Electron 在待批准写入时被强制结束。重启后任务需要恢复，补交旧批准未改变文件。未证明外部进程终止。复现时在 galaxy-code 完成构建后执行以下命令，仅对临时副本应用补丁。

```sh
d=$(mktemp -d)
patch -o "$d/crash.mjs" scripts/golden-path/electron-probe.mjs < ../reports/handoffs/B75-B-RECOVERY/crash.patch && node "$d/crash.mjs" "$d/result.json"
```

下一会话待确认后再推进。需保持只读保护，复测默认 MCP 配置、明确文件与模糊范围、能力标签、完成态 ETA 和中文文案。外部中断应无自动续跑和越权写入，需独立核对进程终止。未进入 B8。
