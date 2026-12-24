# Execution UI Contract v1

Owner: Agent A. The authoritative declarations are in [execution.ts](../../galaxy-code/src/shared/execution.ts). The preload namespace is `window.galaxy.execution`. Main owns authoritative task state. The monitor refreshes through IPC and refetches after cancellation. Existing chat streaming is independent. In a development build with `VITE_EXECUTION_FIXTURES=1`, the user can select Fixtures. Missing or failed IPC surfaces a connection error.

## Operations

| IPC | Input | Successful data |
|---|---|---|
| `execution.listTasks` | Optional `{projectId?, chatId?, cursor?, limit?}` | `{items: TaskSummary[], nextCursor: string \| null}` |
| `execution.getTask` | Task UUID | `TaskDetail` |
| `execution.listEvents` | Task UUID, optional `{cursor?, limit?}` | `{items: ExecutionEventDTO[], nextCursor: string \| null}` |
| `execution.cancelTask` | Task UUID | `TaskDetail` after the cancellation request is persisted |
| `execution.listRuntimes` | None | Runtime policy, last host observation and active task count |
| `execution.reviewWorkspace` | Task UUID | Bound workspace path, base commit, Git availability and tracked-file diffs |
| `execution.resolveWorkspaceFile` | Task UUID and workspace-relative path | Validated absolute file path for the existing editor |


Responses use `{ok:true,data}` or `{ok:false,error:{code,message}}`. Codes are `INVALID_ARGUMENT` (invalid input or cursor), `NOT_FOUND` (unknown task), `CONFLICT` (state or ownership changed), and `UNAVAILABLE` (storage or service unavailable). The IPC transport can still reject a promise if the window or connection closes. Cancellation is idempotent for a terminal or already cancelling task. `cancelling` means the request is accepted and authorization invalidated. Completion is confirmed by subsequent reads.

Tasks sort by `createdAt` descending, then task UUID descending. Events sort by ascending per-task `sequence` starting at 1. Both queries default to 30 items and accept 1–100. Pass `nextCursor` back unchanged with the same filters for the next page. A null cursor means the current result is exhausted. Requery from the beginning for new tasks. For an active event feed the last event ID can also be used as a cursor to retrieve later events. An unknown or out-of-query cursor returns `INVALID_ARGUMENT`.

## TaskSummary and TaskDetail

A task is one admitted Build of an immutable proposal. Task UUIDs are independent of chats. Multiple separately approved tasks can share a chat. Historical chat entries do not synthesize tasks. All timestamps are UTC ISO 8601 strings. Durations and percentages are never inferred from timestamps.

`TaskSummary` contains `taskId`, nullable `projectId`, `chatId`, positive integer `proposalVersion`, `runtimeId`, `status`, nullable `progress`, `createdAt`, nullable `startedAt`, `updatedAt`, nullable `completedAt`, and nullable `failureReason`. Runtime IDs are `galaxy-native` and `opencode-acp`. Progress is an optional measured percentage in the range 0–100, represented by null when unknown. This release emits null. completedAt is the time a terminal state was recorded, including failure and recovery, rather than a claim that all runtime work stopped.

`TaskDetail` extends `TaskSummary` with `proposalId`, `proposalContentHash` (lowercase hex SHA-256), `approvalId`, `capabilitySnapshotId`, nullable `runtimeSessionId`, nullable `workspaceId`, nullable `worktreePath`, nullable `baseCommit`, positive integer `executionGeneration`, and nullable `cancellationReason`. Workspace and session are null until bound. The runtime session value is an opaque correlation identity. It carries no session credential.

Statuses: `created`, `validating`, `queued`, `starting`, `running`, `cancelling`, `cancelled`, `completed`, `failed`, `interrupted`, `recovery_required`. The last five are terminal for this task identity. Recovery requires review and a new Build with fresh approval. A completed task indicates the host run returned without a known execution error. Verify operation results separately.

## ExecutionEventDTO

Every record has `eventId`, `sequence`, `taskId`, `runtimeId`, `eventType`, `timestamp`, `operation`, `filePath`, `status`, `result`, `source`, `evidence`, `metadata`. filePath is a workspace-relative path or null. result is a bounded summary string or null. metadata contains safe scalar correlation fields. Operation/status strings are extensible. The UI should keep unknown values visible and avoid counting event types for percentage or ETA.

| eventType | source | evidence | Interpretation |
|---|---|---|---|
| AgentActivity | native-agent or acp-runtime | reported | A model request or ACP tool update |
| HostExecutionEvent | host | host-recorded | Main observed a permission decision, invocation, return or lifecycle transition |
| WorkspaceChangeEvent | workspace-checkpoint | observed | Checkpoint comparison found a difference in a tracked path or set of paths |

Example for a workspace observation:

```json
{"eventId":"68ad27ee-5585-4208-9637-c17050bdef92","sequence":9,"taskId":"d055ebde-3ab8-4ac4-af28-2433f1cd9cc2","runtimeId":"galaxy-native","eventType":"WorkspaceChangeEvent","timestamp":"2026-12-24T02:00:00.000Z","operation":"workspace.diff","filePath":"src/index.ts","status":"changed","result":null,"source":"workspace-checkpoint","evidence":"observed","metadata":{}}
```

Runtime activity may describe a change. A workspace observation proves a difference between snapshots. Neither attributes that difference to a specific agent or establishes a host approval. Host authorization and workspace observation must render as separate evidence.

Workspace review and navigation fail with `CONFLICT` when the task has no workspace or its directory identity changed. Git review uses the bound path and base. File navigation requires an existing regular file at a canonical path inside the workspace. Git status and diffs describe current workspace contents. Workspace change events describe historical checkpoints.
