# PRE-B8-RELEASE-01

Owner accepted COMPUTER-USE-REMOVAL-01 and authorized release. Source revision `9da1ac0` includes `997871c` and `9da1ac0`. [Release report](../agents/integration/PRE-B8-RELEASE-01.json) records the verification and publication procedure.

Typecheck and build passed. The initial restricted-environment test run failed on sandbox-exec, localhost permissions and an ACP assertion and was interrupted. The authorized full run outside the outer sandbox passed 412 tests with 2 existing skips and 0 failures. Launcher 7/7 and Python Core 12/12 passed. Local links and diff checks passed. The [prior live Electron evidence](../evidence/COMPUTER-USE-REMOVAL-01/electron-startup.json) confirms removal and retained browser APIs.

Scoped review found no P0/P1 blockers. No production or test code or security boundaries were changed. Existing CSS and Vite warnings remain. Manual GUI, installer packaging and live provider inference remain unverified. Claude remains unverified.

Publication is authorized. The release merge on main records the published candidate. Push only main, then fast-forward dev and verify the three tips and clean checkout. Do not start B8.
