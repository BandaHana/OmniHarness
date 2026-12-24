# Session Handoff

## 1. Project State

- **Project** OmniHarness
- **Current Phase** CORE-01 Native Edit security fix
- **Status** `completed` for the fix and handoff. B4/B5 UI integration remains `review_required`.
- **Branch** `integration/phase-b4-b5` in `worktrees/phase-b4-b5-integration`.
- **Latest Commit** Verified pre-handoff HEAD `80e3bf1` contains fix `c098faa`. Agent A `8f79948` is included via merge `f0b5476`. Agent B `563934b` is outside this branch.
- **Working Tree** Integration and both Agent worktrees were clean before the handoff. The original `main` worktree still has the user's unstaged `AGENTS.md` update, which contains the current Session Handoff Protocol.

## 2. Completed Work

- **Implemented** The Main process parses the entire Edit patch, binds concrete targets and builds a read-only preview before evaluating policy. Required approval covers the whole patch. Denial leaves existing target bytes intact and absent targets uncreated in the tested cases.
- **Modified Modules** Native Edit and the Ask/Plan wrapper in `tools/fs.ts`, tool dispatch and types, patch preparation and target validation in `tools/patch.ts` and `tools/editPaths.ts`, Main approval preview, runtime capability description, and `tests/main/tools/editBoundary.test.ts`.
- **Important Architecture Changes** Only verified additions and in-place updates directly within the current chat's artifact store qualify for the exemption. Existing-file writes use an identity-checked descriptor. New files use exclusive creation. Proposal authorization and Restricted ACP policy remain in place.

## 3. Verification

- **Tests Passed** The committed CORE-01 report records 20 targeted tests and 140 full regression tests, including the targeted suite. Denial cases compare real filesystem bytes in temporary directories.
- **Tests Failed** Zero in the recorded final run.
- **Typecheck** Passed on `c098faa`.
- **Build** Electron build passed with existing Vite and CSS warnings.
- **Runtime Verification** An isolated Electron smoke test passed for IDE file, Git, Terminal and Proposal UI/IPC. Native model and OpenCode live runs were not performed. This handoff inspected committed evidence and Git state. It did not rerun product tests.

## 4. Unresolved Issues

- **Blockers** User confirmation is pending before starting B4/B5 UI integration. The branch and source-commit prerequisites passed the read-only check.
- **Known Limitations** Node pathname-based creation and deletion still have a time-of-check/time-of-use race. A concurrent namespace change can leave an empty file or directory or race an approved deletion. A multi-file patch can be partially applied after an I/O error or cancellation. Recovery is manual.
- **Risks** Keep these limitations visible during UI acceptance. Agent B's current UI evidence is fixture-based. Real Execution Monitor IPC, cancellation and worktree-specific review navigation remain unverified together.

## 5. Next Phase

- **Objective** B4/B5 UI Integration on the existing integration branch after explicit confirmation.
- **Required Tasks** Preserve Agent B's original commits through a normal local merge, consume shared types, wire the four real execution IPC operations, isolate fixtures and verify refresh, pagination, cancellation and worktree targeting. See the [integration handoff](../B4-B5-INTEGRATION/HANDOFF.md).
- **Acceptance Criteria** Real Electron uses Main task and event data, exercises Cancel and distinguishes all three event sources. Empty, error, recovery and unavailable states are accurate. Capture actual app screenshots and run the combined suite, typecheck and build.

## 6. Important Constraints

- **Confirmed Technical Decisions** Electron Main owns authorization and execution facts. Renderer consumes the typed preload contract. The Git worktree separates checkouts. OpenCode's own tools remain runtime-controlled.
- **Prohibited Changes** No Agent B merge in this handoff. Preserve main, upstream history, both Agent worktrees and test coverage. No GitHub push, Shared Project Memory, Dogfooding or CORE-02 in this phase.
- **Security Requirements** Carry forward CORE-01's residual races and partial-write limits. Preserve the Proposal, generation and Restricted ACP boundaries and the distinction between reported activity and observed changes.

## 7. Required Reading

1. The original workspace root's `AGENTS.md`, which includes the currently unstaged Session Handoff Protocol, then [PROJECT_BRIEF.md](../../../PROJECT_BRIEF.md).
2. This handoff and [B4/B5 readiness](../B4-B5-INTEGRATION/INTEGRATION_READINESS.md).
3. [OMNIHARNESS_ARCHITECTURE.md](../../../OMNIHARNESS_ARCHITECTURE.md), [Execution Governance](../../../EXECUTION_GOVERNANCE_DESIGN.md), and [Execution UI Contract](../../../docs/contracts/EXECUTION_UI_CONTRACT.md).
4. `galaxy-code/src/main/tools/editPaths.ts`, `galaxy-code/src/shared/execution.ts`, the Main and preload execution bindings, and Agent B's committed Renderer files.

## 8. Instructions for Next Session

Read the required documents and inspect the actual Git state before making changes. Verify the source commits and both worktrees independently. Use committed reports as evidence of previous runs and use source inspection to confirm current behavior. Repeat completed work only if verification exposes a problem. Continue only the assigned phase after user approval.
