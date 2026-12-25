# OmniHarness Golden Path v1.0

The delivery baseline is a complete Native user journey in Electron. A step counts as accepted when the required behavior has been observed and recorded on the same candidate commit. Automated fixture coverage and real Native provider runs are recorded separately. This phase establishes the specification and audits the existing implementation.

## User journey and exit criteria

| Step | Observable acceptance criteria |
| --- | --- |
| 1. User intent | Start Electron with an isolated application profile and Git project. Enter and send a natural-language development goal in the Composer with Galaxy Native in Plan mode. Record the input, selected runtime, and chat. |
| 2. Proposal v1 | The selected Native provider generates a complete plan from the input. Electron Main persists an immutable v1 and records its proposal ID, version, and content hash. Plan mode leaves project files unchanged. |
| 3. Intent Preview | The official SidePanel renders the frozen body with `Markdown.tsx`. It presents the plain-language goal, expected result, main steps, expected files, technical assumptions, and uncertainties. Known gaps in legacy plans are shown as unknown. |
| 4. User correction | Submit a correction from the official preview. Supported categories cover misunderstanding, goal deviation, missing requirements, and a changed expected result. The Agent identifies the previous misunderstanding. A receipt indicates acceptance for processing. Same-chat completion and the persisted version establish the outcome. |
| 5. Proposal v2 | The Agent generates a complete replacement proposal. Verify that v1 can still be opened with the same original content and hash, including after restart. Check the adjacent v1 → v2 comparison using `proposals.compareRefs` and both exact references. |
| 6. Independent approval | Approve the displayed v2 through a separate user action. Main binds ApprovalRecord to the proposal ID, version, content hash, and runtime/workspace scope. An unapproved version, a stale approval, and a mismatched hash each fail admission. |
| 7. Governed Build | Click Build for approved v2 in Electron. Main validates the proposal, approval, hash, runtime capability, task, and workspace binding before controlled execution. Verify that the observed task references v2 and the approval, and that resulting operations and file changes match the approved scope. |
| 8. Execution Monitor | Observe actual task state transitions during execution. Verify Agent activity, Host execution, and Workspace changes as separate evidence sources. Open the task-scoped file diff. Verify Cancel and Recovery as separate scenarios and record authority invalidation and the resulting states. |

## Repeatable scenarios and evidence

- **Successful run** Use a throwaway Git repository with a tracked `greeting.txt`. Ask Native Plan to replace its greeting. Correct the target text in the SidePanel and require the revised plan to identify the misunderstanding. Compare v1 and v2, approve v2, Build, and confirm the exact one-file Git diff and the three evidence sources. Record whether saved history survives reopening.
- **Authorization rejection** Use a separate run with a previously approved v1. Create v2, then attempt admission without approval, with v1's approval, and with a mismatched hash. Verify there is no new governed execution or file change in each rejected case. The successful run separately proves the explicit approval of v2.
- **Cancellation** Trigger Cancel on a separate approved task with a documented reproducible running checkpoint. Verify the visible transition, Main's final status and generation, and denial of further controlled operations from the old generation. Inspect the workspace for any writes made before cancellation.
- **Recovery** In a separate isolated run, interrupt the host with an active governed task and restart it against the same profile. Verify task identity and history, generation invalidation, the persisted and visible `recovery_required` state when termination remains uncertain, and the absence of automatic resumption. A fresh Build requires separate authorization.
- **Evidence bundle** Record the candidate commit, environment and Electron version, launch, actual prompt and correction, both proposal references and diff, approval and task identifiers, status timeline, file diff, and Cancel and Recovery outcomes. Retain key screenshots and a demonstration record. Exclude credentials and unrelated user data.

## Baseline protection and follow-on work

After acceptance, retain an automated Electron regression, deterministic test scenarios, isolated Git data, screenshots and the demo record. Tag the accepted commit `omniharness-golden-path-v1.0`. On every feature commit run Golden Path regression, proposal governance, execution governance, Electron smoke, and the affected feature tests. Classify failures using reproduction and environment evidence, and preserve existing test assertions.

Each later feature slice has its own ID, implementation scope, acceptance criteria, tests, and rollback. The suggested order is Shared Project Memory MVP, OpenCode ACP integration, cross-runtime handoff, scope deviation, coarse ETA, and enhanced visuals.

Codex owns Main, Proposal Governance, approval, Build, tasks, IPC, persistence, E2E and integration. Antigravity owns SidePanel, preview, correction, comparison, Monitor and product/demo acceptance. Use separate worktrees and the same frozen C01 v1.1 commit `7b82b716957c6a1414732bd3cbba80dabf9d332c`. Coordinate shared contract changes before either agent edits the authoritative files.

[Current evidence](GOLDEN_PATH_PROGRESS.md) · [Structured acceptance](GOLDEN_PATH_ACCEPTANCE.json)
