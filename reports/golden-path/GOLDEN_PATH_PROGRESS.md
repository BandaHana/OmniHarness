# Golden Path establishment audit

**Result** B7 Batch 1 has no implementation in the available local refs or worktrees. The B7.3 candidate has reusable B3–B5 functionality on all eight steps, with material gaps in the official review, correction, comparison, and live Monitor journey. **0 of 8 steps have complete acceptance evidence from a single real Native Electron demonstration.** The baseline is pending.

## Git scope

- Audited application source was exported from `integration/phase-b7-3-scope-reduction` at `c49fadebfa74e8f3a170737c6fb6e406bce9f3c0`. Reviewed the local refs and status of all 12 registered worktrees. The B7.3 handoff records Batch 1 pending. The Galaxy Code diff from B4/B5 evidence head `7d10db1` consists of `src/shared/b7C01.ts` and two test files. The B7.3 commits after `b74f20d` change reports only.
- Main began at `13507b650e883a4e349ec1f131ec8c3b71dfa446` with an existing local `AGENTS.md` modification. The B4/B5 integration commit `da3c2744db1bc9b248d8c6ddc61b1a93f1ea1edd` and C01 v1.1 commit `7b82b716957c6a1414732bd3cbba80dabf9d332c` are in the candidate history. Main is a separate, older app snapshot.

## Eight-step assessment

Paths in the evidence column are relative to `galaxy-code/` at the audited commit.

| Step | Implementation and production IPC | Electron observation and missing acceptance |
| --- | --- | --- |
| 1. Intent | Existing Composer sends text and Plan mode through `chats.send` into Main. `src/renderer/src/components/Composer.tsx`, `src/main/ipc.ts`. | The app loaded. The existing probes used seeded chats or direct IPC calls. Submitting a new development goal from the Composer with a real Native provider remains unverified. |
| 2. v1 | Native Plan capture and immutable storage exist. `src/main/agent/manager.ts`, `src/main/omniharness/collaboration/proposalManager.ts`. The real-ChatManager integration test substitutes model responses. | Electron opened a seeded draft and reviewed it as v1. Live generation of a complete six-part proposal remains unverified. |
| 3. Preview | SidePanel has generic Markdown support and a Plan draft view. `PlanReview.tsx` shows frozen version text in a `pre` element through `proposals.review`. The dedicated six-part frozen Markdown preview and `proposals.getPreview` / `getReviewState` are contract-level only. | The legacy review UI opened v1. The formal frozen Markdown preview has yet to be implemented and demonstrated. |
| 4. Correction | General Plan follow-up can start a revision via `chats.send`. Typed categories, the prior misunderstanding summary, receipt and same-chat synchronization are defined in `src/shared/b7C01.ts`. `proposals.revise` and the formal SidePanel interaction are missing. | The proposal probe edits the draft via `files.write`. A user correction through the formal UI with a real Native response remains unverified. |
| 5. v2 | Main appends immutable versions. `proposals.compare` and the existing review popup compare adjacent numeric versions. C01 exact-reference `compareRefs` is frozen and unregistered. | Desktop probe showed the two versions, diff and history, then reopened them after restart. Its v2 came from a fixture draft edit. Full Native revision and exact-reference UI comparison remain open. |
| 6. Approval | `proposals.decide` is wired. Version, hash, current record, and scope are validated in Main. UI exposes separate approval and Build actions. | The proposal probe approved v1, refused stale admission after a draft edit, rejected v2 and verified Build was disabled. A separate Monitor probe approved seeded proposals via IPC. Independent approval of a real corrected v2 in the same journey remains open. |
| 7. Build | `chats.send` with the approval binding enters Main governance. `manager.ts` and `executionGovernance.ts` validate admission, handle capability and workspace binding and create the persisted task. The native integration test exercises the actual Edit tool with synthetic provider output. | A real Electron Main, preload and renderer completed an approved fixture-model Build via IPC and created task records. The successful run was sent by the probe. Clicking Build for real corrected v2 and observing the approved Native edit remain open. |
| 8. Monitor | SidePanel uses production `execution.*` for task state, three evidence sources, task workspace diff and Cancel. Development fixture mode is opt-in. The visible pane loads on activation and refreshes selected details while cancelling. General active-task polling is missing. Main can record recovery on restart. | Desktop Monitor displayed real task records, three evidence sources, pagination, task workspace Diff, Cancel and an injected IPC error. The probe changed the tracked file directly in the synthetic provider callback. A separate seeded-task restart probe verified `recovery_required` via IPC. Live Native Monitor updates, task-scoped Native edit evidence, and an interrupted real task displayed in the Recovery UI remain unverified. |

The four unregistered C01 routes are `proposals.getPreview`, `proposals.getReviewState`, `proposals.revise`, and `proposals.compareRefs`. No production consumer of `b7C01.ts` was found in Main, preload or Renderer. The C01 tests cover the frozen interfaces and synthetic behavior. Current runtime and task IPC responses use the older projections. Coarse ETA and the other feature slices are outside this baseline.

## This run

- **Tests** `npm test` initially passed 179/183 under sandbox restrictions. Two failures reported loopback `EPERM` explicitly; two related ACP fixture tests timed out or missed their Bridge output. The unchanged suite passed **183/183 across 22 files** with loopback allowed. This confirms the four failures were environment-related for this candidate. Proposal manager 20/20, proposal integration 14/14, execution governance 9/9, and C01 11/11 are included in that run.
- **Build** `npm run typecheck` and `npm run build` exited 0. Swift helper preparation initially hit a compiler cache permission error, then compiled with `swiftc -module-cache-path <local-temp-cache> -O scripts/computer-helper.swift -o resources/bin/computer-helper` in the isolated copy. This was an Electron application build, without installer packaging.
- **Electron** The first sandboxed Monitor launch exited 134 before logging. With local GUI execution enabled, four offline launches passed: `GUI_PROBE`, `PROPOSAL_RESTART_PROBE`, `EXECUTION_UI_ACCEPTANCE`, and `EXECUTION_IPC_PROBE`. The evidence records the intentionally injected transport failure and the expected stale Build refusal. Runtime provider responses were seeded or synthetic. The Recovery case starts with a synthetic queued record whose chat is missing.
- **Reproduction** Export the audited commit, install or reuse its locked dependencies, and build it. Set `OMNI_GALAXY_SOURCE` to the exported `galaxy-code` directory. Execute each existing script listed in the [acceptance JSON](GOLDEN_PATH_ACCEPTANCE.json) through the Electron binary. Use a clean `OMNI_GUI_FIXTURE` directory per case and reuse the proposal directory for the paired restart. GUI runs used a temporary profile; four Monitor screenshots are available locally under `/private/tmp/omniharness-golden.O8kMUV/runs/monitor/`. These are audit screenshots with temporary retention.
- **Real Native demonstration** Pending. No provider request was made. Availability of a configured provider and model for this session remains unverified. Golden Path regression and the associated baseline tag have yet to be established.

## Remaining work and estimate

| Work | Planning estimate |
| --- | ---: |
| Connect four frozen proposal routes and the official SidePanel preview, correction, immutable history and comparison. Reuse existing approval and Build. | 2–4 person-days |
| Add bounded Monitor updates and demonstrate task-backed Diff, Cancel and Recovery with repeatable scenarios. | 1–2 person-days |
| Stabilize the Electron regression, run and record the real Native candidate, and prepare acceptance evidence. | 2–3 person-days |

Total **5–9 person-days** of estimated effort, assuming the already-implemented host paths are reused and provider access is available. This is a planning estimate. Worktree review, provider access and runtime troubleshooting can affect elapsed time.

**Next smallest task** `GP-01` — connect the existing Native Plan review to the official SidePanel as a single review-and-revise slice. Wire the four frozen routes, show frozen v1 and v2 through `Markdown.tsx`, submit one typed correction, compare the exact references, and verify that v2 remains unbuildable until separately approved. Codex owns Main and preload. Antigravity owns the Renderer. Agree on the exact C01 v1.1 commit before starting. The slice can be rolled back by reverting the scoped integration commit(s) while preserving existing proposal records and the legacy review route.

[Specification](GOLDEN_PATH_SPEC.md) · [Structured acceptance](GOLDEN_PATH_ACCEPTANCE.json) · [Handoff](../handoffs/GOLDEN-PATH-ESTABLISHMENT/HANDOFF.md)
