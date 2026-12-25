# GP-01-A-FIX — Handoff

## Fixes

- `reviseProposal` now synchronously reserves the chat before its first async operation. Competing corrections reject; ordinary sends cannot enter the queue during validation. The existing `runTurn` installs the controller synchronously before the reservation is released.
- The Main path requires the expected ref to match the latest persisted version and checks current draft SHA-256 before starting. Stale refs, drift, busy/queued chats and duplicate requests reject. The existing `beginRevision` revocation and `capturePlan` append-only version path remain responsible for invalidation and history.
- Native Plan instructions require the six frozen headings and evidence-backed file paths. Correction instructions include the stored original goal, require a full revised plan, and ask for explicit prior-misunderstanding and exact correction-category sections. Preview extracts these fields only from frozen version content; it does not infer them.
- ReviewState now matches consumed tasks by proposal ID, version and exact approval ID; it reports queued chats as busy, detects draft drift, and reports unknown when draft state cannot be verified. Returned ProposalRefs contain only their three authoritative fields.

## Verification

- Targeted Main ProposalIntegration, ProposalManager and C01 contract tests: 49 passed.
- Full `npm test`: 22 files, 187 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed, including Main, Preload, Renderer and the Swift helper step. Existing Vite dynamic import and CSS highlight warnings remain.
- Synthetic Native model fixture only; no paid provider or live runtime call.

## Git and ownership

- Branch: `agent-a-b7-core`
- Starting commit: `f1d82295674c4846fe4a29115f77bdb0399bdeae`
- Fix implementation commit: `bf8d078` (report finalization follows in a separate commit).
- Files changed: Main manager/prompt/IPC/ProposalManager, Main ProposalIntegration tests, and Agent A fix reports.
- The companion JSON records the local implementation commit.

## Acceptance notes

The v2 test reads `previousMisunderstanding` and `correctionCategory` through the production Main Preview method after a synthetic Native Plan tool edit. It verifies v1 content/hash preservation and rejection of a Build using the old approval. Failure and cancellation tests verify the old approval remains revoked.

This fix is complete and awaits project control center review. Do not merge, push, or start further work.
