# OmniHarness

OmniHarness is a local-first AI coding workspace built by extending [Galaxy Code](https://github.com/galaxysj/galaxy-code). Its goal is to help people clarify and review an agent's plan before a coding task runs, while keeping the existing desktop IDE, terminal, Git, and agent infrastructure.

> **Development status:** B0–B3 are implemented. The project is still under active development; this is not a security-certified product. See the limitations below and the phase reports before relying on runtime controls.

## What is in the repository

- `galaxy-code/` — the Electron, React, and TypeScript desktop application, based on Galaxy Code 2.0.0.
- Root Markdown files — product brief, architecture, technical decisions, roadmap, and phase reports.
- `audit/` — isolated audit and desktop smoke-test probes.
- `src/omniharness/` and `pyproject.toml` — the original Python scaffold retained for reference; it is not the desktop app backend.

The root Git history preserves the Galaxy Code upstream ancestry and the OmniHarness development commits. The original upstream clone metadata is archived locally at `.git/galaxy-code-upstream.git`. This archive is checkout-local and is not needed to build the application.

## Current implementation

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

## Run locally

The desktop application and its locked dependencies are under `galaxy-code/`. Use Node.js 24 and the checked-in lockfile:

```sh
cd galaxy-code
npm ci
npm test
npm run typecheck
npm run build
npm run dev
```

`npm run dev` launches the Electron application. Model-backed work requires configuring an account or provider in the app. The automated tests use temporary projects and synthetic agents; they do not require a real API key or prove the behavior of every external Runtime.

## Validation

The latest B3 report records **92/92 automated tests passing**, TypeScript checks and Electron build passing, and an isolated Electron UI/restart probe passing. The B2 report records the restricted ACP and worktree checks. These results describe the tested paths and environment, not a blanket security guarantee.

- [B3 test report](B3_TEST_REPORT.md)
- [B2 test report](B2_TEST_REPORT.md)
- [Restricted ACP implementation](RESTRICTED_ACP_IMPLEMENTATION.md)
- [ACP permission boundaries and limitations](ACP_PERMISSION_BOUNDARIES.md)
- [Worktree lifecycle](WORKTREE_LIFECYCLE.md)

## Project direction

The intended collaboration loop is **Understand → Align → Execute → Verify → Remember**. The current work focuses on runtime capability reporting, Restricted ACP boundaries, and version-bound proposal approval. Persistent execution tasks, complete operation-level governance, broader event observation, project memory, and cross-runtime handoff remain future work; see [ROADMAP.md](ROADMAP.md).

- [Product brief](PROJECT_BRIEF.md)
- [Architecture](OMNIHARNESS_ARCHITECTURE.md)
- [Technical decisions](TECHNICAL_DECISIONS.md)
- [Proposal versioning design](PROPOSAL_VERSIONING_DESIGN.md)

## License

Galaxy Code's application license and notices are retained in [`galaxy-code/LICENSE`](galaxy-code/LICENSE). Review upstream and bundled component licenses before redistributing a build. OmniHarness-specific licensing and attribution should be kept consistent with the project brief and applicable upstream obligations.
