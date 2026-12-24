# B4 Execution Governance

## Implemented boundary

The Electron Main process owns proposal admission, execution tasks, capability observations, and host operation authorization. TypeScript extends the existing Galaxy Code Build path. The historical Python system sidecar has no governance role. Existing ordinary chats and B2 OpenCode Restricted ACP retain their original execution paths. Task records cover explicit proposal Builds.

The reviewed baseline is `13507b6`. B1 already has CapabilityRegistry, B2 already verifies the ACP worktree and connection token, and B3 already has immutable proposal versions and append-only approval decisions. Approval validation lives in ProposalManager. There is no separate ApprovalManager. The previous B4 prototype was present in a local stash and supplied a starting point for the new repository and launch integration.

## Responsibilities

```mermaid
classDiagram
  ChatManager --> ProposalManager : verifies approved Build
  ChatManager --> ExecutionGovernance : owns task admission and cancellation
  ChatManager --> ExecutionApi : exposes controlled IPC
  ExecutionGovernance --> ExecutionTaskRepository : state and audit records
  ExecutionGovernance --> CapabilityRegistry : binds immutable observations
  CapabilityRegistry --> CapabilityRepository : archives observations
  ExecutionTaskRepository *-- ExecutionTask
  ExecutionTaskRepository *-- ExecutionEventDTO
  ExecutionGovernance --> TaskExecution : creates process-local handle
  TaskExecution ..> NativeEngine : checks before model/tool operations
  TaskExecution ..> RestrictedACP : checks prompt, RPC and MCP
```

## Authorization flow

```mermaid
flowchart TD
  B[Build IPC sends exact proposal reference] --> P[ProposalManager verifies version, draft hash and approval scope]
  P --> S[Archive capability observation and atomically reserve a task for this approval]
  S --> Q[Queue or validate at actual start]
  Q --> W[Verify approval and prepare workspace]
  W --> C[Bind physical workspace and persist starting]
  C --> V[Engine supplies runtime session and active capability observation]
  V --> L[Recheck approval, identity and capability archive]
  L --> R[Commit running and issue generation handle]
  R --> T[Revalidate before each controlled tool/RPC operation]
  T --> G[Existing host tool gate where applicable]
  G --> F[Revalidate after approval and invoke]
  R --> E[Compare existing checkpoints after the turn]
  F --> E
```

A single approval ID reserves one task, including when requests are concurrent. Another task for the same chat requires a new explicit approval. Build admission calls the existing B3 `withApproved` under its per-chat lock, then awaits atomic task creation before releasing it. The initial snapshot may be orphaned if the task write fails. An orphan snapshot grants no authorization. Startup does a second admission after worktree preparation. Opening an engine context still requires a valid task and approval. A new checkout may satisfy a policy that approved an as-yet unbound worktree. Later operations check its real path, device and inode, repository binding and runtime. Cross-process storage is governed by Galaxy Code's single application instance.

Protected Builds record a process-local fingerprint of relevant host configuration, including Runtime/model selection, tool catalog, permission mode, remembered grants, restricted settings and configured MCP services. Existing B3 approvals remain in history and require explicit reapproval for governed execution. Approval generated in one app process cannot authorize a fresh Build in the next process, because the private configuration fingerprint key is process-local. No request payload, raw MCP configuration, credential or ACP token is persisted in governance records. Settings drift or failure to revalidate invalidates the live handle. Proposal version and draft content are still validated through B3.

Runtime setup creates a second immutable snapshot for the actual launch. Restricted ACP must have a verified worktree and active matching connection, no direct write handler or terminal, and the B2 allowlist. Runtime claims and verification levels stay distinct. Native subagents inherit the root generation, with each worker retaining its own turn signal. Proposal Builds use existing Galaxy tool approval and treat a requested session grant as a single operation grant. Ordinary chat approval behavior is preserved.

Workspace checks are made at admission and operation entry. B4 does not establish a new per-file policy or an OS sandbox. Existing exact host operation boundaries govern what Main can enforce. An in-flight operation, external ACP tool, shell subprocess, or external MCP server may have already caused effects. See [cancellation and recovery](CANCELLATION_AND_RECOVERY.md).

## Ownership and integration

Agent A owns `src/main/omniharness/governance/`, execution-related Main integration, capability archive, the shared execution types, execution IPC and preload binding, the contract and Agent A tests/reports. Shared changes to `src/shared/api.ts`, `src/shared/types.ts` and `src/preload/index.ts` add typed Core fields and IPC. Agent B consumes the contract and owns all Renderer work. No edits to Renderer, AGENTS.md or the global architecture documents are part of this change.

The public API is defined in [Execution UI Contract](docs/contracts/EXECUTION_UI_CONTRACT.md). There is no renderer task creation, arbitrary transition or recovery execution method.
