# Cancellation and Crash Recovery

## Cancellation

```mermaid
sequenceDiagram
    participant U as User IPC
    participant M as Main
    participant S as Task repository
    participant R as Runtime and host tools
    U->>M: Cancel by task UUID
    M->>M: Immediately invalidate controlled authorization
    M->>S: Persist cancelling and increment generation
    S-->>M: Durable transition
    M->>R: Abort root and workers, release pending prompts
    M->>R: ACP session/cancel for active prompt
    R-->>M: Actual turn/worker and direct-child observations
    M->>S: Persist cancelled or recovery_required
```

Cancelling a queued task removes its pending Build and records cancelled. For an active task, Main immediately closes its in-memory operation gate, then persists `cancelling` before notifying the runtime. If persistence fails, Main still stops the live authorization and signals the runtime. The IPC reports the failure and startup recovery can reconcile the last durable state.

Host tools verify their task/runtime/workspace/generation at operation entry and after an approval wait. A decision arriving after invalidation cannot start the tool. ACP RPC and Bridge calls continue to check the B2 token, runtime session, verified worktree, enabled service and active connection. Governed Bridge handles also bind task UUID and generation, remain non-rebindable, and reject invocations while the runtime is winding down. Normal disposal removes the token. Host read requests revalidate before returning bytes. Direct host writes remain denied.

Native cancellation waits for the main turn and allows up to two seconds for protected workers to settle after root teardown. Unconfirmed workers or delegated tools lead to recovery_required. Restricted ACP gives the prompt five seconds to answer cancellation, then tears down the connection and awaits direct child close for up to three seconds. The task remains recovery_required for a cancelled external run even when direct close was seen, because descendant state is unknown. A ten-second task cancellation deadline also retires unresolved runs, including an unresponsive Native engine. Main keeps any still-running chat handle invalidated. Cancellation cannot reverse completed writes, interrupt every in-flight syscall or prove external process rollback.

## Startup recovery

```mermaid
flowchart TD
    A[Main opens application data] --> B[Read nonterminal task records]
    B --> C[Compare proposal, approval, archive and workspace]
    C --> D{Never reached starting and checks intact?}
    D -->|Yes| E[Persist interrupted]
    D -->|No or uncertain| F[Persist recovery_required]
    E --> G[Expose updated history without starting engine]
    F --> G
```

A durable runtime session correlation ID is diagnostic history. It does not recreate a runtime connection. Workspace path/device/inode and B2 Git registration are checked when available. Proposal validity is checked against the historical approval scope for diagnosis. Both persisted capability references are verified when present. Corrupt task files stay on disk and are reported, while readable tasks can still be recovered.

On restart, an unstarted task with intact bindings is interrupted. Starting, running, cancelling and incomplete or mismatched bindings require review. The recovered generation is invalid. Recovery never interprets the last model message as success and never resends task content or reconnects a previous ACP session. A deliberate new Build requires a fresh approval. Application shutdown uses existing stop/dispose behavior. If shutdown interrupts a final write, startup classifies the last durable record.
