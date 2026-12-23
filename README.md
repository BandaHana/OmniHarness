# OmniHarness

A local-first AI coding workspace, based on Galaxy Code 2.0.0.

## Repository layout

- `galaxy-code/` — the Electron/React/TypeScript application, imported from the upstream history at `47344ad9096980f50543dabc753f827c2ba9a0d3`.
- Root Markdown files — the product brief, architecture and implementation decisions.
- `audit/` — isolated, historical source and runtime audit probes.
- `src/omniharness/` and `pyproject.toml` — the original Python scaffold retained for reference.

The root Git repository is the OmniHarness development repository. The Galaxy Code upstream main history is preserved as a merge parent and local upstream ref. The original clone's Git metadata, including the original origin URL and refs, is retained under `.git/galaxy-code-upstream.git`. The root upstream remote points to that local copy. No OmniHarness GitHub remote is configured.

Original upstream: https://github.com/galaxysj/galaxy-code

The imported baseline is commit `6530d9d`, with the OmniHarness documentation/scaffold
commit `2485cbe` and upstream main as its two parents. The application tree at
`6530d9d:galaxy-code` is identical to `upstream/main^{tree}`. The archived Git
metadata is local to this checkout; the upstream commit ancestry is also stored
in the root repository itself.

## Development

The application uses the original `galaxy-code/package-lock.json` without dependency upgrades.

```sh
cd galaxy-code
npm ci
npm test
npm run typecheck
npm run build
npm run dev
```

## Phase 1 — B1 capability foundation (historical baseline)

The new main-process capability registry is in
`galaxy-code/src/main/omniharness/runtime/`, with shared immutable contracts in
`galaxy-code/src/shared/omniharness.ts`. Native and OpenCode ACP adapters observe
the existing engines at turn boundaries. ACP also observes reported session option
changes. The selected Galaxy tool catalog, known host settings, protocol claims
and scoped test evidence are separately represented. Each changed observation
produces a new snapshot; earlier snapshots remain frozen and addressable by ID.

```mermaid
classDiagram
    CapabilityRegistry o-- RuntimeAdapter
    RuntimeAdapter <|.. NativeRuntimeAdapter
    RuntimeAdapter <|.. OpenCodeAcpAdapter
    CapabilityRegistry --> CapabilitySnapshot : creates
    CapabilitySnapshot --|> RuntimeCapability
    CapabilitySnapshot *-- HostConfiguration
    CapabilitySnapshot *-- ProtocolReport
    RuntimeCapability *-- CapabilityRoute
    RuntimeCapability *-- CapabilityEvidence
    CapabilityRoute ..> CapabilityEvidence : references IDs
```

The registry is descriptive and process-local. The `profile` field identifies
the intended first-release profile, while `policyStatus: baseline` identifies the
actual upstream policy. ACP direct file services still lack an approval gate.
Native and Bridge tool gates have their original exceptions. An ACP initialize
claim, a catalog entry or a worktree binding does not establish tested enforcement.
The registry does not authorize an operation or bind a proposal.

The fingerprint covers observed workspace/session identity, permission modes,
session grants, selected tool catalog, known ACP launch permissions, connection
identity and reported options. Arbitrary external server configuration, external
agent policy and effects between observations are outside its coverage. The
process-local equality tokens deliberately omit raw workspace paths, approval
scope strings, tool names from external MCP servers and ACP session/Bridge tokens.
Snapshots and test evidence currently remain in main-process memory.

### Focused tests

Vitest tests mirror the source directory under
`galaxy-code/tests/main/omniharness/runtime/*.test.ts`.

```sh
cd galaxy-code
npm test -- tests/main/omniharness/runtime
```

The engine observation fixture uses the existing ChatManager with a synthetic
Native model and a synthetic ACP JSON-RPC peer in a temporary project. It does
not call a model provider or use account credentials. It verifies capture and
the existing engine entry points; external runtime enforcement remains
unverified.

The B0/B1 validation on 2026-12-22 passed 42 Vitest tests (21 original and
21 new), both TypeScript checks, the Electron build and the existing
`audit/launch-audit.cjs` desktop smoke check using an isolated temporary
project. The build emitted non-fatal warnings about an existing mixed
dynamic/static import and CSS `::highlight`.

## Phase 1 — B2 Restricted ACP

OpenCode now requires a verified independent Git worktree, uses a fresh
connection each turn, rejects the direct write handler and limits its host
text read service. The host Bridge exposes only Ask and TodoWrite. The
capability registry reports effective policy and its evidence separately
from external agent reports. Worktree isolation does not constrain the
external process at the OS level. See [B2 implementation](RESTRICTED_ACP_IMPLEMENTATION.md)
and [permission boundaries](ACP_PERMISSION_BOUNDARIES.md).

The B2 baseline passed all 64 tests. The integration
tests need local loopback access for the temporary Galaxy MCP server.
See [B2 test report](B2_TEST_REPORT.md).

## Phase 1 — B3 Proposal versioning

Plans are captured as immutable complete Markdown versions with SHA-256
hashes. Proposal and approval history are saved atomically in userData.
Both existing Build controls use a version review. Main validates the
exact approval, runtime/workspace policy and current draft before enqueue,
preparation and engine launch, using the saved content for execution.
Legacy plans can be imported and explicitly approved. A revoked approval
invalidates its active controlled turn.

Run `npm test` (92 tests) from `galaxy-code/`. Focused tests use
`npm test -- tests/main/omniharness/proposalManager.test.ts` and
`npm test -- tests/main/omniharness/proposalIntegration.test.ts`.
The integration test requires local loopback access. The isolated
Electron probe also verifies proposal UI and restart persistence.
See [B3 implementation](PROPOSAL_VERSIONING_DESIGN.md) and [B3 tests](B3_TEST_REPORT.md).

- [Product brief](PROJECT_BRIEF.md)
- [Architecture](OMNIHARNESS_ARCHITECTURE.md)
- [Technical decisions](TECHNICAL_DECISIONS.md)
- [Roadmap](ROADMAP.md)
