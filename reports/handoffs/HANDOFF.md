# ROOT-CLEANUP-01

Implementation `39728eb` replaces the root Python layout with `omni/python/`. The optional Core remains disabled by default. Its interpreter override and repository-level virtual environment remain supported. Use `Open OmniHarness.command` instead of the retired `scripts/dev.sh`. Run the launcher tests from `omni/`. See [AGENTS.md](../../AGENTS.md).

[Verification](../agents/integration/ROOT-CLEANUP-01.json) includes real Electron startup in two isolated profiles and an IPC ping with the Core enabled, 405 Vitest passes (2 skipped), 12 Python and 7 launcher passes, typecheck, desktop build and offline Python packaging. No installer or live provider testing. The CSS warning persists.

[Previous layout](https://github.com/BandaHana/OmniHarness/tree/7de995507bec27b97bccebaf94ab454dd48b1ef7) retains old probes, snapshots and reports. Check remote main for publication. External automation must adopt the new paths. Keep Claude unverified. Await explicit approval for B8.
