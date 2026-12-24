# B5 Unified Execution Event Model

Execution events correlate evidence to a persisted task UUID and runtime ID. Original Galaxy Code ChatEvent streaming, tool cards, timeline, checkpoint and Git behavior continue to serve their current purposes. This implementation uses the same execution points to record compact historical evidence for the task monitor. It does not mirror full chat history or run an extra agent loop.

| Event type | Producers | Evidence |
|---|---|---|
| AgentActivity | Native model tool call and ACP tool-call notification | reported. The runtime asked for or reported a tool action |
| HostExecutionEvent | Task transitions, native/Bridge tool gate and host call outcomes, ACP permission/read/write-denial handlers, ACP shutdown observations | host-recorded. Main observed a decision or function result |
| WorkspaceChangeEvent | Galaxy Code before/after checkpoint comparison | observed. A workspace path differed between two snapshots |

The authoritative [shared declarations](galaxy-code/src/shared/execution.ts) and [UI contract](docs/contracts/EXECUTION_UI_CONTRACT.md) specify eventId, taskId, runtimeId, per-task sequence, timestamp, operation, filePath, status, result, source, evidence and scalar metadata. Lifecycle events share a commit with lifecycle state. Other events append in repository order. ACP chunks, command text, arguments, response bodies, connection URLs and approval tokens are omitted. Source and evidence are stored as a discriminated union and validated on read. Old generations cannot append new activity as if they were live. An already invoked operation can still report its outcome while cancellation is pending.

Host gate approval and host execution result have separate statuses. A recorded gate allow does not override a later failed generation check. Some operations delegate to processes or external servers; a host invocation or return records that boundary. ACP tool-call messages are AgentActivity even if the reported status is completed. No model report is promoted to HostExecutionEvent or WorkspaceChangeEvent.

Workspace evidence uses the existing checkpoint manifests with fresh content reads for governed Builds. The summary records checkpoint identifiers and changed path count, and includes up to 500 relative changed paths. It does not attribute the change to the agent. Large files, excluded directories, missing snapshots and filesystem concurrency limit coverage. A failed capture is recorded as unavailable rather than a zero-file result. The evidence is retrospective. Neither a worktree nor a checkpoint constitutes preventive permission control.

The UI pages task events through `execution.listEvents`, preserving ordered history. It should render reported activity, host evidence and workspace observations distinctly. Progress remains null and elapsed time does not imply completion or ETA.
