# OmniHarness

Read the [README](README.md), [handoff](reports/handoffs/HANDOFF.md) and relevant reports. Verify Git state and scope. Protect user changes. Get owner approval before changing these rules, security boundaries or architecture, or starting B8 or any new phase.

## Agents

- Codex coding requires the latest **Luna High** by default or **Sol High** for hard problems. Verify and record the model and effort. If unavailable, stop the affected coding work and report it.
- **Astra** may only plan, delegate and verify. Never use it to write or modify code, patches, tests or scripts, even indirectly.
- Antigravity and DeepSeek Harness choose their own models. All agents may run authorized scripts and headless checks directly. Never use Computer Use. For manual checks, give numbered steps, expected results, redaction and recovery instructions. Request screenshots and wait for evidence.

## Delivery

- Share one checkout and one local `dev` branch. No extra branches or worktrees. One writer per file. Only the coordinator changes Git state.
- Fetch origin and fast-forward `main`, then `dev`. Stop on divergence. Stage only task files and review the staged diff. Never force-push, rewrite history or discard user work.
- In `omni/`, run `npm run typecheck && npm test && npm run build` and `node --test tests/open-omniharness.test.mjs`. Add regression tests for code changes. For Python Core, run `PYTHONPATH=src python3 -m unittest discover -s tests` in `omni/python/`. Check links and run `git diff --cached --check`.
- After acceptance and authorization, merge `dev` into `main` with `--no-ff`, verify the result, push only `main`, then fast-forward `dev`. Verify all three tips match and the checkout is clean.

## Execution safeguards

- Enforce authorization in Electron Main and fail closed. Bind tasks to immutable approval, scope, runtime, worktree and generation. Reapprove scope changes and require fresh confirmation for each controlled edit.
- Serialize decisions per chat. Runtime switches permanently revoke unused approvals. Block cancelled or stale tasks. Respect memory grants and revocation. Never transfer permissions on handoff.
- Preserve Restricted ACP and macOS isolation for governed Codex and OpenCode. Verify tool identity and physical paths, including symlinks. Never authorize by title or self-reported kind. Deduplicate only identical in-flight requests.
- Keep Claude visibly **unverified** on selection. Skip live inference until authorized with credentials. Never commit secrets or private data.

## Records

Keep unique JSON reports in `reports/agents/{agent_id}/{task_id}.json` using the [report format](https://github.com/BandaHana/OmniHarness/blob/8f264bf194d143a1ecb342067123f08007a17eec/reports/agents/integration/GALAXY-CLEANUP-01.json). Store redacted evidence in `reports/evidence/{task_id}/`. Distinguish simulated, live, manual and skipped checks.

Only on completion, replace the single `reports/handoffs/HANDOFF.md` with the revision, outcome, checks, risks and next step. Report actual publication status and stop.
