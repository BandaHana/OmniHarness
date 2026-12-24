# B4/B5 integration report

**Status** `blocked`

Both Agent tips were pinned before integration. The integration branch is based on committed main `13507b6`. Core merge `f0b5476` preserves Agent A's original commits. Agent B's commits remain on the source branch and safety ref.

## Stop condition

Source review found a Native operation approval gap in the host's artifact-write boundary. Artifact eligibility relies on a textual path, and the final write can follow a symbolic link outside the current chat's artifact directory. The generation check validates the task and workspace without validating that individual target. Mixed patch preparation can write approved-exempt artifacts before the ordinary operation prompt.

Evidence and the required remediation are recorded in [CORE_REVIEW.json](CORE_REVIEW.json) and [SECURITY_REGRESSION_REPORT.json](SECURITY_REGRESSION_REPORT.json).

## Verification

| Check | Result |
| --- | --- |
| Core branch after Agent A merge, `npm test` | 120 passed across 16 files |
| Physical artifact write boundary | Blocked by source finding CORE-01 |
| Agent B merge and contract reconciliation | Pending |
| UI through real IPC, integrated E2E, typecheck and build | Not run |
| Electron acceptance screenshots or live model/runtime acceptance | Not run |

The Core suite used synthetic Native and ACP peers while exercising the host code. No proof-of-concept write was performed for CORE-01. The clean original Agent worktrees and main's unstaged `AGENTS.md` update were preserved.

The review hold can be lifted after the Native artifact write boundary is corrected and verified with isolated regression coverage. The authoritative state is recorded in [phase-b4-b5-integration.json](phase-b4-b5-integration.json).
