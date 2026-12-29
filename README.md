# OmniHarness

OmniHarness is a local-first AI coding workspace built by extending [Galaxy Code](https://github.com/galaxysj/galaxy-code). Its goal is to help people clarify and review an agent's plan before a coding task runs, while keeping the existing desktop IDE, terminal, Git, and agent infrastructure.

> **Local review candidate, 2026-12-29.** [Start here · 工作区入口](START_HERE.md) covers the default app, custom API setup and restoration from a fresh checkout. The current candidate includes proposal review, task monitoring, memory sharing and direct provider setup. Final integration, live provider acceptance and installer validation remain open.

## What is in the repository

- `candidates/custom-api-setup/galaxy-code/` — the current local desktop candidate. Restore it using the [snapshot instructions](reports/snapshots/2026-12-29/README.md) if absent.
- `galaxy-code/` — the tracked B0–B3 baseline based on Galaxy Code 2.0.0. Running the baseline alone omits later candidate features.
- Root Markdown files — product brief, architecture, technical decisions, roadmap, and phase reports.
- `audit/` — isolated audit and desktop smoke-test probes.
- `src/omniharness/` and `pyproject.toml` — the Python Core package and its build configuration. P0 implements a system-method sidecar and protocol foundation.

The root Git history preserves the Galaxy Code upstream ancestry and the OmniHarness development commits. The original upstream clone metadata is archived locally at `.git/galaxy-code-upstream.git`. This archive is checkout-local and is not needed to build the application.

## Tracked baseline

### Runtime capability foundation

The main process records capability routes, their enforcement owner, and the evidence supporting each capability for Galaxy Native and OpenCode ACP. Runtime protocol claims are kept separate from host configuration and test evidence. Unknown or unverified behavior is not presented as a verified host guarantee.

### Restricted OpenCode ACP

- OpenCode ACP starts in a dedicated Git worktree. Failure to create or verify the worktree blocks Restricted ACP startup; it does not fall back to the user's main project directory.
- The host ACP text-write handler rejects writes. The host text-read service is limited to the bound worktree and applies path and file checks.
- The Galaxy MCP Bridge allowlist currently exposes `Ask` and `TodoWrite`; other and unknown tools are rejected at the host execution entry.
- Worktrees provide a separate Git checkout and a reviewable diff. **A Git worktree is not an operating-system sandbox.** OpenCode's own process and tools may still access other resources available to that process. Host checks also have documented filesystem race limitations.

### Proposal versions and approvals

Plans are stored as complete, immutable Markdown versions with normalized SHA-256 content hashes and parent-version links. Approval records bind to an exact proposal ID, version, hash, and runtime/workspace scope. Main-process Build checks validate that binding before enqueue, preparation, and engine launch. A revision does not inherit the previous version's approval.

This is a proposal-level Build gate, not complete per-file or per-operation authorization. Native tools may have additional existing approval checks. An external Runtime's self-managed tools and effects cannot be treated as host-controlled. Revocation can stop later controlled steps, but cannot undo effects already performed.

### Python Core Foundation

Electron Main starts a Python 3.10+ child process and negotiates application protocol version 1 over newline-framed JSON-RPC 2.0. The Core provides `system.getInfo`, `system.ping`, and `system.shutdown`. The renderer can query status and health through typed IPC. Existing B1–B3 business logic remains in TypeScript during this phase.

## Run locally

On macOS, double-click [Open OmniHarness.command](<Open OmniHarness.command>) in Finder. It starts the local `custom-api-setup` candidate when present, then tries Project Memory, Claude Build, Codex Build, read-only Codex, UI-02, and the checked-out app. In the app sidebar, use **Add project** to open a project folder. The **Open Files** panel (`⌘B`) browses the selected project.

**Use your own OpenAI-compatible API** with Galaxy Native. No OpenRouter account is required for this chat route.

1. Go to **Settings → Providers → Add custom API**. Give the connection a name, paste the provider's base URL (for example, `https://api.example.com/v1`) and enter its API key. Local servers that require no key can leave it blank.
2. Click **Find models** and choose a chat model. If the provider does not list models, enter the exact **Model ID** manually. Choose a model with tool calling support for coding tasks.
3. Click **Add provider**. In the chat model picker, search for the connection name and select the model. Saving a provider leaves the current conversation's model unchanged.

The [cumulative snapshot](reports/snapshots/2026-12-29/README.md) restores the current app without earlier local candidates. The [incremental custom API patch](CUSTOM-API-SETUP.patch) is only for a copy of the preceding Project Memory candidate.

In a Codex or Claude project chat, use **Plan**, review the versioned proposal, select **Approve**, then choose **Build**. Each Build patch shows a diff and requires separate confirmation. **Stop** cancels the active turn and revokes further edits. Codex uses the local `codex app-server` with your existing ChatGPT login. Claude uses the bundled Agent SDK and your Anthropic API key from **Settings → Providers** or `ANTHROPIC_API_KEY`. The [Claude Build patch](CLAUDE-AGENT-SDK-BUILD.patch) applies to the [Codex Build candidate](CODEX-APP-SERVER-BUILD.patch).

Project Memory lets you confirm and share selected revisions with another chat in the same project. In the recipient chat, open **Project Memory**, select the runtime currently used by the chat, allow it for the project, then select the entries and confirm **Share selected next turn**. Galaxy Native, Restricted OpenCode, Codex, and Claude support this flow. Codex and Claude use a temporary runtime conversation for the authorized turn. OmniHarness keeps the visible chat and restores its recent context on the next turn without reattaching the memory. The [memory patch](HOST-RUNTIME-PROJECT-MEMORY.patch) applies to the Claude Build candidate.

To start a different candidate or worktree, pass its checkout directory or its `galaxy-code` app directory. Relative paths are resolved from the repository root.

```sh
./'Open OmniHarness.command' candidates/rs-03-desktop
```

The local workspace keeps one dependency installation under `candidates/custom-api-setup/galaxy-code/node_modules`. UI-03 and the root baseline use local relative links to it. Their package manifests and lockfiles match. Manage shared dependencies from the default app directory. These links are local and absent in fresh checkouts. Historical candidates and worktrees retain their source. Running `npm ci` in a standalone historical app will install another Electron copy.

### Running the older baseline

The following commands target the original B0–B3 checkout. Use Node.js 22.12+ and Python 3.10+ with the checked-in lockfile. From the repository root, run both processes with:

```sh
./scripts/dev.sh
```

Main discovers Python from `OMNIHARNESS_PYTHON` (absolute executable path), the project `.venv`, or PATH. The script installs the locked npm dependencies when absent.

For a standalone baseline checkout, install dependencies with `npm ci` if missing. When using the local shared link, skip installation.

```sh
cd galaxy-code
npm test
npm run typecheck
npm run build
npm run dev
```

`npm run dev` launches the Electron application. Model-backed work requires configuring an account or provider in the app. The automated tests use temporary projects and synthetic agents; they do not require a real API key or prove the behavior of every external Runtime.

Run the Python Core or its tests independently from the repository root:

```sh
(cd src && python3 -m omniharness)
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

See [Python Core foundation](PYTHON_CORE_FOUNDATION.md) and [JSON-RPC protocol](JSONRPC_PROTOCOL.md) for the system methods and development setup.

## Validation

The restored December 29 candidate passed all 319 app tests, TypeScript checks and the Electron build with the existing local dependencies. The [offline check](reports/snapshots/2026-12-29/offline-check.json) covers an overlapping subset. Live provider behavior and the packaged installer remain unverified.

The P0 report records **107/107 TypeScript tests passing** (including all 92 B0–B3 tests), 12/12 Python tests on both Python 3.10 and 3.13, successful builds, and real Electron/Python IPC and shutdown probes. The B2 report records the restricted ACP and worktree checks. These results describe the tested paths and environment, not a blanket security guarantee.

- [P0 test report](P0_TEST_REPORT.md)
- [B3 test report](B3_TEST_REPORT.md)
- [B2 test report](B2_TEST_REPORT.md)
- [Restricted ACP implementation](RESTRICTED_ACP_IMPLEMENTATION.md)
- [ACP permission boundaries and limitations](ACP_PERMISSION_BOUNDARIES.md)
- [Worktree lifecycle](WORKTREE_LIFECYCLE.md)

## Project direction

The intended collaboration loop is **Understand → Align → Execute → Verify → Remember**. The local candidates extend capability reporting, Restricted ACP boundaries, and version-bound proposal approval with governed tasks, event monitoring, and opt-in project memory. See [ROADMAP.md](ROADMAP.md) for the broader project direction.

- [Product brief](PROJECT_BRIEF.md)
- [Architecture](OMNIHARNESS_ARCHITECTURE.md)
- [Technical decisions](TECHNICAL_DECISIONS.md)
- [Proposal versioning design](PROPOSAL_VERSIONING_DESIGN.md)

## License

OmniHarness is licensed under [MIT](LICENSE). Galaxy Code's original application license is retained in [`galaxy-code/LICENSE`](galaxy-code/LICENSE). Bundled components retain their applicable licenses and notices.
