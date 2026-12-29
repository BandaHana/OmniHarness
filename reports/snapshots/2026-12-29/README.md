# 2026-12-29 review snapshots

The [workspace guide](../../../START_HERE.md) identifies the two review targets. The cumulative [default app patch](custom-api-setup.patch) contains 140 files changed from the tracked Galaxy Code tree at `95aadfc5a139924449b2a9ffb4aee8ee8b2964b7`. That commit already contains the launcher and the older incremental patches. The default app snapshot includes two tests under `tests/renderer/release/` that the app's release-directory ignore rule would otherwise omit.

## Restore the default app

From the repository root, use an empty candidate path. Skip restoration when the local candidate is already present. The following commands require the base commit in local Git history. The dependency install requires Node.js 22.12+ and npm. The existing sidecar tests use Python 3.10+.

```sh
mkdir -p candidates &&
mkdir candidates/custom-api-setup &&
git archive 95aadfc5a139924449b2a9ffb4aee8ee8b2964b7 galaxy-code src pyproject.toml .python-version | tar -xf - -C candidates/custom-api-setup &&
git apply --directory=candidates/custom-api-setup/galaxy-code --whitespace=error reports/snapshots/2026-12-29/custom-api-setup.patch &&
(cd candidates/custom-api-setup/galaxy-code && npm ci)
```

Double-click **Open OmniHarness.command**. The default app uses its own dependencies. To check it, run `npm test`, `npm run typecheck` and `npm run build` inside its `galaxy-code` directory.

## Preserve the independent UI-03 review

The [UI-03 patch](ui-03-redesign.patch) changes only 26 renderer files relative to the read-only Codex candidate. Keep this experiment separate from the default app. If the original candidates are unavailable, copy the restored source and tests of the December 29 default app to a disposable directory. Inside that copy's `galaxy-code` folder outside any Git repository, reverse these repository-root patches with `git apply -R` in order.

1. `CUSTOM-API-SETUP.patch`
2. `HOST-RUNTIME-PROJECT-MEMORY.patch`
3. `CLAUDE-AGENT-SDK-BUILD.patch`
4. `CODEX-APP-SERVER-BUILD.patch`

Apply `ui-03-redesign.patch` normally with `git apply` there. This reconstructs the older review app and removes the later feature layers from that copy.

## Evidence

| File | SHA-256 |
| --- | --- |
| `custom-api-setup.patch` | `b70b0d789a3af9f220d4cc3646de44d5ac48117a2826c7eb1826fc7fa70379fd` |
| `ui-03-redesign.patch` | `3eb13f94087b1b74748d4f69e410cccca57b32bda21be51ed5e9793d5e19468e` |

Both reconstructions matched their local source and test trees. A temporary default app copy passed all 319 tests, type checking and the Electron build with a copy of the installed dependencies. [Offline checks](offline-check.json) passed 31 static checks and 132 selected tests with 12 filtered out. Those cases overlap the full suite. A clean dependency download, authenticated inference, OS credential storage and installer behavior remain outside this verification.
