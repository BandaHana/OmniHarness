# B4/B5 Integration Readiness

**Status** `review_required`. Technical entry prerequisites passed at the inspected tips. Merge and integrated acceptance remain pending user confirmation.

## Verified source baseline

| Source | Verified commit | Worktree | State |
| --- | --- | --- | --- |
| Main | `13507b650e883a4e349ec1f131ec8c3b71dfa446` | Repository root | Unstaged `AGENTS.md` retained |
| Agent A Core | `8f79948f6ae29247ba7751b74f8d85f00d391e56` | `worktrees/agent-a-core` | Clean. Included in integration via `f0b5476` |
| Agent B UI report tip | `563934b8e753e54921d6a77695539f892795461b` | `worktrees/agent-b-ui` | Clean. Contains original UI commit `e00ef6e4cc2d05b5bb2d16000c12d5ee9af0823b` |
| Integration | `80e3bf14aa0c59881fe8ddeb217159fe5eb2b687` | `worktrees/phase-b4-b5-integration` | Clean at preflight. Contains CORE-01 fix `c098faa97087c0cddc36940179477019d94bf2c5` and report. Agent B is outside this ancestry. |

Local safety refs still pin both source tips. Agent B's report commit adds only the structured report, and its UI tree retains the original UI commit. The original Galaxy Code upstream points to `47344ad9096980f50543dabc753f827c2ba9a0d3`.

## File and interface review

Read-only Git path comparison used merge base `13507b6`, with 52 changed paths in the inspected integration tip and 26 in Agent B. The sets have no shared paths or file-versus-directory collisions. A real merge was not attempted.

| Contract item | Verified state |
| --- | --- |
| Task and event transport | Main IPC and preload expose `listTasks`, `getTask`, `listEvents` and `cancelTask`. |
| Shared types | The ten mirrored declarations for status, tasks, events, paging, result and API match structurally after expanding the UI error alias. Replace the mirror with imports from `@shared/execution` and use `RuntimeId` from `@shared/omniharness`. |
| Runtime lifecycle and capability detail | Agent B's lifecycle/status records are UI types. The v1 execution surface does not supply capability snapshot details or a live Runtime status list. Keep unsupported views marked unavailable or unverified. |
| Proposal, task title, progress and ETA | Task Detail supplies proposal version and approval reference. Core v1 has no proposal-detail, title or duration-sample query. Preserve the existing proposal workflow, derive an honest display label and leave unknown progress or ETA unavailable. |
| Data source | Agent B already has a typed IPC adapter and an in-memory fixture adapter. The automatic factory falls back to fixtures when the IPC endpoint is absent. Explicit fixture mode and honest production errors are needed at integration. |

Agent A's contract source is [EXECUTION_UI_CONTRACT.md](../../../docs/contracts/EXECUTION_UI_CONTRACT.md). Agent B's independent implementation and reports can be read directly from its pinned tip.

```sh
git show 563934b:galaxy-code/src/renderer/src/execution/contract.ts
git show 563934b:B_AGENT_TEST_REPORT.md
git show 563934b:reports/agents/agent-b/execution-monitor-ui-phase1.json
```

## Evidence and risks

- The committed Core record reports 140 passing tests, typecheck, build and a real isolated Electron smoke test. Live model/OpenCode tests were not run. [CORE-01 evidence](../../security/CORE-01_SECURITY_TESTS.json)
- Agent B reports 132 passing tests, typecheck, build and isolated Electron fixture smoke. Its historical screenshots were kept outside Git. The actual integrated app still needs screenshots, tests and IPC acceptance.
- `ExecutionMonitorPane` opens a file from the active chat's workspace and only loads data on visibility or explicit actions. Verify task-bound workspace routing and visible refresh behavior. Cover stale responses in `loadMoreEvents` and `cancelSelectedTask` when the selection or data source changes.
- Preserve the distinction between AgentActivity, HostExecutionEvent and WorkspaceChangeEvent. Cancellation acceptance does not confirm external process termination.
- Keep the documented CORE-01 creation/deletion race and possible partial multi-file writes in the risk register. Address any new security failure before continuing integration.

## Required before resuming

1. Obtain explicit approval to resume. Recheck local tips, safety refs and worktree status. Leave the original `AGENTS.md` change where it is.
2. Use the integration worktree and normal Git history once authorized. Stop if the source tips, local changes or security findings differ from this preflight.

During the next phase, reconcile the types and fixture boundary, test real list/detail/event/cancel calls while switching tasks and workspaces, and verify completion and recovery in isolated Electron. Run the combined regression, typecheck and Electron build. Keep the resulting commit on the integration branch for user review.
