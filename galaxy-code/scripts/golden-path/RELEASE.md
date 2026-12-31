# Release acceptance

From `galaxy-code`, install the locked dependencies in an authorized environment, then run
`node scripts/golden-path/release-check.mjs`. An optional first argument chooses the evidence directory.
The check runs static wiring checks and offline synthetic tests. Its JSON records actual Electron IPC
and live providers as not run. It does not launch a desktop, open a network listener, or call a provider.

The fixed scenario is in `release-scenario.json`. For an authorized desktop acceptance session,
build with `npm run build` and start the app with `npm run dev`. Create a disposable local Git project
with the scenario's file, select a permitted runtime, and enter the goal in Plan mode. Review the
frozen plan, submit the correction, compare versions, and approve the new version before Build.
Inspect the task's Diff and evidence in Monitor. Separately cancel a disposable queued/running task
and inspect recovery requirements when termination cannot be established. Record observed results
and runtime identity. Use a real provider only with separate authorization.

The existing `electron-probe.mjs` is an optional isolated synthetic Electron probe after build.
It needs a functioning desktop host and is never invoked by the offline check.

Cancellation does not roll back file changes. Inspect the workspace and retained evidence before
recovery. Preserve failure logs and any uncertain termination state for review. Do not treat a
cancelled request as confirmation that every external process stopped.

The full `npm test` suite also includes real loopback-dependent ACP tests. On a restricted host,
record those failures and rerun the suite on a host that permits loopback before accepting ACP.
A passing offline check does not replace that run. The JSON reports matched test counts and skipped
tests for each synthetic run. Tests outside the listed selections, actual Electron IPC and live
providers remain unverified by this script.

## B7.5-B local checks (macOS)

From galaxy-code, run the following after installing dependencies.

    npm run build
    node scripts/golden-path/electron-probe.mjs /tmp/omni-b75b-verified.json
    node scripts/golden-path/runtime-init.mjs

The Electron probe launches twice with one disposable profile. It uses renderer IPC,
a loopback HTTP model fixture, a fixed title and simulated responses for three
native memory prompts in a temporary Main copy. Expect two rejected Build calls
in the log. The script checks their reasons, the approved file edit, Git and PTY
output, project memory isolation, cancellation and persistence after restart.
It does not click the UI, exercise live inference or simulate a process crash.

The second script initializes installed Codex and OpenCode binaries and the
bundled Claude Agent SDK with temporary configuration. It requires loopback
access for OpenCode. No user prompt is submitted. It checks protocol startup
independently of the Electron adapters and does not verify login or model access.
