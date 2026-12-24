# Execution Task Lifecycle

```mermaid
stateDiagram-v2
    [*] --> created
    created --> queued
    created --> validating
    queued --> validating
    validating --> starting
    starting --> running
    running --> completed
    created --> cancelling
    queued --> cancelling
    validating --> cancelling
    starting --> cancelling
    running --> cancelling
    cancelling --> cancelled
    cancelling --> recovery_required
    starting --> recovery_required
    running --> recovery_required
    queued --> interrupted
    validating --> interrupted
    created --> interrupted
    validating --> failed
    starting --> failed
    running --> failed
    completed --> [*]
    interrupted --> [*]
    recovery_required --> [*]
    cancelled --> [*]
    failed --> [*]
```

The exact transition table is authoritative in `taskRepository.ts`. It also permits failure and recovery classification during preparation and queued states. The state machine does not restart a terminal task. Chat status and assistant messages have no task authority.

- **Created** means one verified approval has reserved an independent task identity.
- **Queued** waits behind an existing turn. Start revalidates approval and policy.
- **Validating** verifies proposal and prepares worktree/checkpoint. **Starting** has a fixed physical workspace and waits for engine setup.
- **Running** means engine setup and the Main authorization checks succeeded and the host admitted the model loop or ACP prompt. There is a small interval between persisting state and invoking the runtime.
- **Cancelling** means prior generation authority is revoked and Main is waiting for termination, subject to a deadline.
- **Completed** records that the host turn returned without a known execution error. It does not certify success of every reported change.
- **Cancelled** records no active runtime to stop or confirmed settlement of the controlled Native turn and workers with no known delegated process uncertainty.
- **Failed** records an admission or runtime error. **Interrupted** records a restart of an uneventfully unstarted task. **Recovery required** retains ambiguous runtime, storage, or workspace state for review.

Receiving a cancellation request and receiving the engine result can race. Revision checks serialize the resulting state. Completion cannot resurrect an invalidated generation. Queue removal is also cancellation, with no runtime call.
