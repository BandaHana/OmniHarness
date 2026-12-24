# Agent A B4/B5 Core Test Report

## Results

| Verification | Result |
|---|---|
| Existing Galaxy Code and B0–B3 tests | 92/92 |
| Python Sidecar TypeScript regression | 15/15 |
| Task repository, governance, recovery and DTO tests | 9/9 |
| Additional end-to-end ChatManager cases | 4/4 |
| Full Vitest | 120/120 across 16 files |
| TypeScript typecheck | Passed for Main and Renderer |
| Electron build | Passed, including native helper on the permitted retry |
| Real Electron Execution IPC and startup recovery fixture | Passed |
| Real Electron existing file, Git, Terminal, B3 proposal and P0 Core probes | Passed |

The repository tests exercised UUIDs, same-chat tasks, duplicate submissions, immutable scopes, compare-and-swap revisions, atomic failure, corruption, archived snapshots, generation invalidation, crash classification, mixed evidence, and stable pagination. New ChatManager tests exercised an approved Native file edit, duplicate Build rejection, explicit reapproval, queued cancellation, changed draft while an edit awaited approval, and ACP cancellation. The latter used a synthetic external ACP process in a real Git worktree with the real loopback MCP Bridge, including allowed TodoWrite, denied Edit, stale-handle rejection, observed cancel notification, prompt timeout and direct child close. The task correctly remained recovery_required. Earlier B3 authorization and B2 permission tests remain present.

An initial unit fixture used a noncanonical macOS temporary path. The fixture now resolves the real path before capturing device/inode. An additional assertion was moved from TaskSummary to TaskDetail to match the published UI contract. The first Electron build succeeded with the optional Swift helper skipped because sandbox policy denied its cache. The permitted build rebuilt the helper and succeeded. Existing dynamic/static import and CSS highlight warnings remain.

Real Electron ran from the built application against a new isolated profile. The [Execution IPC probe](audit/launch-execution-audit.cjs) seeded a queued record with a missing chat, then observed startup recovery without any engine restart. It used the real preload to call all four operations.

```json
{"listed":true,"recovered":true,"historical":true,"paginated":true,"terminal":true,"error":true}
```

The existing [desktop regression probe](audit/launch-audit.cjs) separately passed file read/list/write, Git Diff, real PTY, B3 proposal approval/history, stale Build rejection and Python Core ping/confirmed exit. The model and ACP fixtures in Vitest do not constitute live model verification. No real API key was required. OpenCode was not present on PATH in this worktree environment.

## Reproduction

```sh
cd galaxy-code
npm test -- tests/main/omniharness/governance
npm test -- tests/main/omniharness/proposalIntegration.test.ts tests/main/omniharness/runtime/restrictedBridge.test.ts
npm test
npm run typecheck
npm run build
```

The two integration groups use temporary app data and localhost MCP. From the repo root after building on macOS:

```sh
fixture=$(mktemp -d /tmp/omni-a-execution.XXXXXX)
OMNI_GUI_FIXTURE="$fixture" OMNI_GALAXY_SOURCE="$PWD/galaxy-code" ZDOTDIR="$fixture" \
  galaxy-code/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron \
  "$PWD/audit/launch-execution-audit.cjs"

fixture=$(mktemp -d /tmp/omni-a-regression.XXXXXX)
OMNI_GUI_FIXTURE="$fixture" OMNI_GALAXY_SOURCE="$PWD/galaxy-code" ZDOTDIR="$fixture" \
  OMNI_GUI_PROPOSAL=1 OMNI_GUI_TERMINAL=1 OMNI_GUI_CORE=1 \
  galaxy-code/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron \
  "$PWD/audit/launch-audit.cjs"
```

## Agent A file ownership and changes

- Contracts and reports: `docs/contracts/EXECUTION_UI_CONTRACT.md`, `EXECUTION_GOVERNANCE_DESIGN.md`, `EXECUTION_TASK_SCHEMA.md`, `TASK_LIFECYCLE.md`, `CANCELLATION_AND_RECOVERY.md`, `EXECUTION_EVENT_MODEL.md`, `B4_B5_CORE_TEST_REPORT.md`.
- Main domain and storage: `omniharness/governance/{events,executionApi,executionGovernance,taskRepository}.ts`, `omniharness/runtime/{capabilityRegistry,capabilityRepository,restrictedPolicy}.ts`, `omniharness/collaboration/{proposalManager,proposalModel}.ts`.
- Main integration: `agent/{manager,session}.ts`, `engines/{native,acp,jsonrpc}.ts`, `services/checkpoints.ts`, `tools/{index,types}.ts`, `index.ts`, `ipc.ts`. These paths are relative to `galaxy-code/src/main`.
- Shared and preload: `galaxy-code/src/shared/{api,execution,proposals,types}.ts`, `galaxy-code/src/preload/index.ts`.
- Tests: `galaxy-code/tests/main/omniharness/governance/execution.test.ts`, `galaxy-code/tests/main/omniharness/proposalIntegration.test.ts`, `audit/launch-execution-audit.cjs`.

## Remaining validation and integration

- Integrate Agent B's Renderer using the v1 contract after branch review. Current progress is unknown and ETA is unavailable.
- Live OpenCode and Native model runs, complete descendant termination, cross-platform behavior, and OS isolation remain unverified. Restricted worktrees and checkpoint file evidence have the same scope limitations as B2.
- Audit results refer to the host operation, reported runtime event or checkpoint observation. The B4/B5 core does not introduce per-path scope expansion approvals, automatic re-execution, post-crash reattachment, or proof of workspace change attribution.
- Task storage and capability archive use local atomic JSON. The current file scan and record replacement suit modest history sizes. Power loss, concurrent external mutation of userData, and long-term data retention remain outside this verification.
