# Execution Task Storage

## Records and references

| Record | Location under Electron userData | Content |
|---|---|---|
| Proposal and approval | `omniharness/proposals/<chat-hash>.json` | Existing immutable proposal history and approval references. New approvals add the current host configuration fingerprint to scope |
| ExecutionTask | `omniharness/tasks/<taskId>.json` | Schema version, checksum, task and append-only event list |
| CapabilitySnapshot | `omniharness/capabilities/<snapshotId>.json` | Schema version, checksum, complete observation, route classifications and evidence |
| Worktree | `omniharness/worktree-bindings/<workspaceId>.json` | Existing B2 manifest for restricted worktrees, indexed by checkout and owning chat |
| Checkpoints | `checkpoints/<chatId>/` | Existing before and after manifests used to observe workspace differences |

Task IDs are random UUIDs. A task stores immutable project/chat identity, proposal ID, proposal version and SHA-256, approval ID, runtime ID/type, and admission snapshot ID/fingerprint. Workspace binding is assigned once at `starting` with workspace ID, canonical path, baseline commit if available, and device/inode. For OpenCode the baseline is the B2 manifest's original commit. The workspace belongs to the B2 chat, while each Build has a distinct task and generation. A later approved Build may use the same verified checkout. Native local builds use a physical directory identity too.

At `running`, the task binds a runtime session correlation ID and actual runtime snapshot ID/fingerprint once. Native uses chat and user item IDs for the turn. ACP correlation is an opaque value derived from connection and session identity. No recovered ID permits process reattachment. `capabilitySnapshotId` in the UI is the stable admission snapshot reference. The runtime observation is available in the persisted task record.

The task tracks status, creation/update/start/terminal timestamps, cancellation and failure reasons, revision and execution generation. Transitions append a history record and a lifecycle event together. Generations increment on entering cancelling and terminal states. Revisions are compare-and-swap counters for state transitions.

## Atomicity and failures

The task repository serializes writes and verifies the previous revision. Lifecycle and events are written with a single atomic JSON replacement using Galaxy Code's `writeJsonAtomic`. Snapshot records are immutable by ID. Reads check schema, identity, referential fields, state history and the canonical JSON checksum. Malformed records are reported and preserved. Recovery scans readable records even if another file is damaged. Queries or new admission that cannot verify the complete task index fail closed.

Proposal, snapshot, worktree, task and process effects span different resources. The proposal lock prevents application approval changes while reserving a task. The snapshot is validated before the task is made runnable. Starting is persisted before calling the engine and running is persisted at the native loop or ACP prompt boundary. A crash can occur between any durable write and an external action. Startup therefore preserves uncertainty, retires old generations and never launches an old task. Snapshot files may outlive a failed reservation. Storage is designed for a single application writer. Atomic rename offers no power-loss durability guarantee, and checksums are integrity checks within local userData rather than authentication against another process running as the same user.

Events are intentionally modest in size and stored with the task. The repository scans task files for lists, writes a complete record on append, and caps per-file workspace entries at 500 plus a summary. There is no event compaction or database index in B4/B5.
