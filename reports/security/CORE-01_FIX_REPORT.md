# CORE-01 Native Edit boundary

The fix is committed on `integration/phase-b4-b5` as `c098faa97087c0cddc36940179477019d94bf2c5`. The B4/B5 integration hold remains in place for user review.

## Root cause and execution path

The original Native engine called `runTool`. `Edit.approval` could exempt a pathname based on its spelling. The Ask and Plan wrapper also skipped operation approval. For a mixed patch, `beforeApproval` could send the artifact portion directly to `applyEditPatch` and pathname-based writes before the operation gate reviewed the remaining changes.

The patched engine still calls [runTool](../../galaxy-code/src/main/tools/index.ts#L248). [prepareEdit](../../galaxy-code/src/main/tools/fs.ts#L306) binds the allowed root to the current chat. [prepareEditPatch](../../galaxy-code/src/main/tools/patch.ts#L77) enumerates all source and destination paths before producing a read-only preview. [inspectEditTarget](../../galaxy-code/src/main/tools/editPaths.ts#L62) records the normalized path, physical target, parent identity and any existing file identity. Missing targets use their verified parent chain. Unsafe or ambiguous artifact links and unsupported file shapes are rejected.

The [existing Main gate](../../galaxy-code/src/main/agent/approval.ts#L183) approves or denies the full operation where policy requires it. Only after approval does [commitEditChanges](../../galaxy-code/src/main/tools/editPaths.ts#L134) recheck the whole batch, then check each mutation. Existing files are opened without truncation and checked by identity before their descriptor is used for writing. New files use exclusive creation and receive content only after the opened object and its parent are checked. Artifact deletions and moves use the ordinary operation gate.

## Verification

| Check | Result |
| --- | --- |
| `npm test -- tests/main/tools/editBoundary.test.ts` | 20 passed |
| `npm test` | 140 passed across 17 files, including 120 pre-existing checks |
| `npm run typecheck` | Passed |
| `npm run build` | Passed with existing Vite and CSS warnings |
| Isolated Electron desktop probe | Passed for existing file, Git, PTY and proposal UI/IPC |
| Live Native model and OpenCode verification | Not run |

The host tests use real files in temporary directories and compare target bytes before approval and after denial. They check successful edits, target absence, linked leaves and parents, resolution failure, and target replacement both during approval and immediately before writable open. The tests use controlled timing and no real API key.

## Remaining limits

Node pathname-based creation and deletion retain a narrow race if another process with the same OS privileges changes the namespace after the final check. A redirected create may leave an empty file or directory. Detected identity changes stop content writes. Approved deletion also retains a pathname race. Existing updates use a checked descriptor, and a concurrent same-user process can still move or modify that object.

Approval covers the entire patch before any target mutation. A subsequent I/O error or cancellation can leave partially applied changes. There is no automatic rollback. The tested platform was macOS. The fix and its capability description remain on the integration branch for review.

The [machine-readable fix report](CORE-01_FIX_REPORT.json) lists the exact changed files and commands. The [security test matrix](CORE-01_SECURITY_TESTS.json) records byte comparisons and evidence scope.
