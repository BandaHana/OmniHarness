# B4/B5 integration baseline

Integration starts from committed main `13507b6` in a separate worktree. The unstaged reporting update to `AGENTS.md` remains in the original main worktree. Its SHA-256 is recorded in the JSON baseline.

| Source | Verified tip | Worktree state at capture |
| --- | --- | --- |
| Main | `13507b6` | One unstaged change to `AGENTS.md` |
| Agent A | `8f79948` | Clean |
| Agent B | `563934b` | Clean |
| Galaxy Code upstream | `47344ad` | Upstream commit reachable from main |

Agent A's contract commit `a732111` and Agent B's UI commit `e00ef6e` are ancestors of their respective tips. Local safety refs under `refs/safety/integration/phase-b4-b5/` pin both tips before integration.
