# Repository Guidelines

## Project Structure & Module Organization

- `src/main/`: Electron lifecycle, IPC handlers, agent execution, provider engines, services, and tools.
- `src/preload/`: the IPC bridge exposed to the renderer.
- `src/renderer/src/`: React components, Zustand state, styles, and UI helpers.
- `src/shared/`: shared contracts, model definitions, and the ACP registry.
- `scripts/`: icon generation and PTY preparation; `resources/` and renderer `assets/`: app assets.
- `out/` and `release/`: generated build and packaging output. Do not edit these directly.

Keep privileged operations in the main process and expose typed interfaces through preload and shared contracts.

## Build, Test, and Development Commands

Use Node.js 22.12+ and npm.

- `npm ci`: install dependencies from the lockfile.
- `npm run dev`: start Electron with the development renderer.
- `npm run typecheck`: check main-process and renderer TypeScript.
- `npm run build`: compile the application into `out/`.
- `npm start`: preview the compiled application.
- `npm run dist`: package a macOS app bundle.
- `npm run dist:dmg`: generate a macOS DMG in `release/`.
- `npm run dist:pkg`: generate a macOS installer in `release/`; `build/pkg-scripts/postinstall` runs after install.

## Coding Style & Naming Conventions

Follow existing TypeScript style: two-space indentation, single quotes, and no semicolons. Use PascalCase for React component files and types, camelCase for functions and variables, and descriptive module names such as `projectFiles.ts`. Use `import type` for type-only dependencies and `@shared/*` for shared imports where configured.

No ESLint or Prettier configuration is currently provided; avoid unrelated formatting changes.

## Testing Guidelines

Unit tests run with Vitest: `npm test`. Tests live in `tests/` under `main/` or `shared/` folders, mirror the `src/` path, and end in `.test.ts`. Import shared code through the `@shared/*` alias. Run `npm test`, `npm run typecheck` and `npm run build` for code changes, then verify affected flows using scripts or request user-run steps and redacted screenshots per the root AGENTS.md. Do not use Computer Use. For provider changes, verify connection, streaming, cancellation, and approvals when credentials are available. Report untested paths explicitly. If adding automated tests, document the runner, naming convention, and command.

## Commit & Pull Request Guidelines

History uses short, informal subjects such as `Add icon to worked for Ns log`; no enforced commit convention is evident. Prefer concise, imperative subjects describing one focused change.

Follow the root AGENTS.md for model selection, debugging, handoff and delivery. All agents edit the shared `dev` branch in the same checkout. Only the coordinator commits, merges into `main` and pushes `main`. Never develop directly on `main` or create agent branches or worktrees.

## Language

Use English only in this repository: code, comments, UI text, docs, commit messages, PR text and agent prompts. Do not write text in any other language.

PRs should explain the problem, resulting behavior, validation performed, and remaining limitations. Link relevant issues and include screenshots for UI changes. Keep generated artifacts and credentials out of commits.

## Security & Configuration

Never commit API keys, authentication files, or local conversation data. Preserve approval checks and the Electron process boundary. Update shared IPC types alongside handlers and preload APIs when changing contracts.
