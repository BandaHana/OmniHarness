# OmniHarness

A local-first AI coding workspace, based on Galaxy Code 2.0.0.

## Repository layout

- `galaxy-code/` — the Electron/React/TypeScript application, imported from the upstream history at `47344ad9096980f50543dabc753f827c2ba9a0d3`.
- Root Markdown files — the product brief, architecture and implementation decisions.
- `audit/` — isolated, historical source and runtime audit probes.
- `src/omniharness/` and `pyproject.toml` — the original Python scaffold retained for reference.

The root Git repository is the OmniHarness development repository. The Galaxy Code upstream main history is preserved as a merge parent and local upstream ref. The original clone's Git metadata, including the original origin URL and refs, is retained under `.git/galaxy-code-upstream.git`. The root upstream remote points to that local copy. No OmniHarness GitHub remote is configured.

Original upstream: https://github.com/galaxysj/galaxy-code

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

- [Product brief](PROJECT_BRIEF.md)
- [Architecture](OMNIHARNESS_ARCHITECTURE.md)
- [Technical decisions](TECHNICAL_DECISIONS.md)
- [Roadmap](ROADMAP.md)
