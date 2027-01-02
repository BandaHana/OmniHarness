# OmniHarness

English | [中文](README.zh.md)

OmniHarness is a macOS desktop workspace for coding agents. Review a plan before an agent edits your project, follow its progress, and inspect the resulting diff.

Use Galaxy Native, OpenCode or Codex in the same workspace. Switching runtimes revokes unused approvals.

> **Developer preview.** Claude Agent SDK support is experimental. Live inference has not been verified.

## Run from source

Requires Git and Node.js 22.12+ with npm. The optional Python Core and its tests require Python 3.10+.

```sh
git clone https://github.com/BandaHana/OmniHarness.git &&
cd OmniHarness &&
(cd omni && npm ci) &&
./"Open OmniHarness.command"
```

To reopen the app, double-click `Open OmniHarness.command`.

## Try a first task

Add a project and choose a configured runtime. Switch to **Plan** and try this request.

> Find where the login form validates passwords. Propose one test for an empty password. Only change test files.

Review the proposed files and checks. Ask for revisions or approve the plan and select **Build**. Review the diff in **Execution Monitor**.

## License

[MIT](LICENSE) · Based on [Galaxy Code](omni/LICENSE).
