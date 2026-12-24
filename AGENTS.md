# OmniHarness — AGENTS.md

# 1. Project Overview

OmniHarness is a multi-runtime Coding Agent Harness built upon Galaxy Code.

Its goal is to provide a unified environment for interacting with multiple Coding Agents, managing their execution, sharing project context, and improving collaboration between users and Agents.

OmniHarness is not simply an IDE or an Agent management dashboard.

Its core product philosophy:

**Understand the user's intention before execution, align on a concrete proposal, obtain approval, and maintain transparency throughout execution.**

The project should eventually become capable of developing itself through its own Agent management infrastructure.

This is a long-term dogfooding objective.

## 1.1 Core Product Goals

1. Support multiple Coding Agent Runtimes.
2. Provide a unified development environment.
3. Allow users to review and correct Agent understanding before execution.
4. Maintain immutable proposal versions and approval records.
5. Manage independent execution tasks.
6. Make Agent execution observable.
7. Support cross-Runtime project memory.
8. Support historical conversation retrieval.
9. Provide execution progress and estimated completion time.
10. Support reliable task cancellation and recovery.

---

# 2. Technology Decisions

The project uses the most efficient technology stack for the existing architecture.

There is no mandatory Python requirement.

## 2.1 Current Technology Stack

| Layer                   | Technology                            |
| ----------------------- | ------------------------------------- |
| Desktop                 | Electron                              |
| Frontend                | React                                 |
| Main application        | TypeScript                            |
| Runtime infrastructure  | Node.js                               |
| Existing IDE foundation | Galaxy Code                           |
| Code editor             | Monaco Editor                         |
| External Agent protocol | ACP                                   |
| Tool integration        | MCP                                   |
| Persistence             | Existing local storage infrastructure |
| Version control         | Git                                   |
| Runtime 1               | Galaxy Native                         |
| Runtime 2               | OpenCode Restricted ACP               |

TypeScript is the primary implementation language because it is already used throughout Galaxy Code.

Do not introduce Python Sidecar, FastAPI, or cross-language IPC without a concrete architectural requirement.

Do not introduce unnecessary dependencies or databases.

## 2.2 Preserve Existing Infrastructure

Galaxy Code is the upstream foundation.

Reuse existing implementations wherever possible.

Do not unnecessarily rebuild:

- Electron application infrastructure
- React application shell
- IDE
- Monaco Editor
- Terminal
- File Explorer
- Git integration
- Worktree infrastructure
- Native Agent Engine
- ACP Engine
- Existing session management
- Existing Plan and Build UI
- Existing tool execution infrastructure

Extend existing functionality rather than duplicating it.

---

# 3. Architectural Principles

OmniHarness is organized around the following logical layers.

### Presentation Layer

Responsible for:

- IDE integration
- Agent Chat
- Proposal Preview
- Execution Monitor
- Timeline
- Runtime selection
- Memory interface

### Collaboration Layer

Responsible for:

- User intent understanding
- Proposal generation
- Proposal revision
- Cross-Agent context handoff
- Shared project memory

### Execution Governance Layer

Responsible for:

- Proposal approval
- ExecutionTask
- Authorization validation
- Task lifecycle
- Cancellation
- Recovery

### Runtime Adapter Layer

Responsible for:

- Galaxy Native
- OpenCode Restricted ACP
- Runtime capability registration
- Runtime-specific integration

### Persistence Layer

Responsible for:

- Proposal history
- Approval records
- ExecutionTask records
- Capability snapshots
- Events
- Project memory

These are logical responsibilities, not requirements to create separate processes or services.

---

# 4. Security and Authorization

Security must be enforced at the actual execution boundary.

Python or TypeScript business validation alone does not replace host-side enforcement.

The Electron Main Process remains responsible for enforcing permissions on operations that it controls.

The Renderer must never be treated as the final authorization authority.

Important rules:

1. Protected operations must fail closed when authorization cannot be verified.
2. Proposal approval must bind to a specific immutable version.
3. ExecutionTask must bind to the approved proposal.
4. Runtime identity must be validated.
5. Worktree identity must be validated.
6. Old execution generations must not regain authorization.
7. Cancellation must invalidate subsequent controlled operations.
8. Runtime-controlled operations must be distinguished from host-controlled operations.
9. Do not claim retrospective monitoring is preventive access control.
10. Do not describe Git Worktree as an OS-level sandbox.

For OpenCode Restricted ACP, preserve the B2 security boundaries.

Do not weaken existing restrictions to simplify integration.

---

# 5. Object-Oriented Design

Use object-oriented design where it provides real value.

Important domain objects include:

- IntentProposal
- ProposalVersion
- ApprovalRecord
- ExecutionTask
- RuntimeCapability
- CapabilitySnapshot
- ExecutionEvent
- ProjectMemory

Use:

- Encapsulation
- Composition
- Abstract interfaces
- Inheritance where appropriate
- Polymorphism
- Dependency injection
- Repository pattern
- Adapter pattern
- Strategy pattern
- Observer pattern

Avoid artificial class hierarchies.

Prefer readable, maintainable TypeScript.

Use strict types and avoid unnecessary `any`.

---

# 6. Multi-Agent Collaboration Protocol

This project uses two Coding Agents in parallel.

Both Agents must follow this section.

## 6.1 Agent Roles

### Agent A — Core Developer

Primary ownership:

- Domain models
- Proposal and approval integration
- ExecutionTask
- ExecutionGovernance
- Task lifecycle
- Authorization binding
- Cancellation
- Recovery
- Unified execution event model
- Persistence and core tests

### Agent B — Product and Interface Developer

Primary ownership:

- Execution Monitor
- Task List
- Task Detail
- Timeline
- Runtime status presentation
- Proposal status presentation
- Progress visualization
- ETA presentation
- UI interaction
- Frontend tests

The role division may evolve after integration, but module ownership must remain explicit.

## 6.2 File Ownership

Each Agent must maintain a list of owned files.

Rules:

1. One primary owner per file.
2. Do not edit another Agent's owned files.
3. Do not independently redesign shared interfaces.
4. Do not independently modify global architecture documents.
5. Do not modify AGENTS.md without explicit authorization.
6. Do not modify upstream Galaxy Code code outside the agreed scope.

If a cross-boundary change becomes necessary, document the requirement and request coordination.

## 6.3 Shared Contracts

Before implementation, the Agents must agree on the following concepts:

- ExecutionTask
- TaskStatus
- ExecutionEvent
- RuntimeIdentifier
- ProposalReference
- ApprovalReference
- CapabilitySnapshotReference

The Core Developer owns authoritative domain and IPC contracts.

The Interface Developer consumes these contracts.

The Interface Developer may use temporary UI fixtures but must not create a competing authoritative backend data model.

Any contract change must be documented.

## 6.4 Git Worktree Isolation

Parallel development must use separate Git Worktrees or equivalent isolated branches.

Recommended structure:

```text
OmniHarness/
├── main-workspace/
├── worktrees/
│   ├── agent-a-core/
│   └── agent-b-ui/
└── integration/
```

Each Agent must:

1. Confirm its current Git branch.
2. Confirm its working directory.
3. Never modify another Agent's Worktree.
4. Commit logically separated changes.
5. Never push to GitHub without explicit permission.
6. Never rewrite upstream Git history.
7. Report its latest commit hash.

Do not merge automatically.

Integration is performed after review.

## 6.5 Interface Coordination

Agent A must publish the shared data contracts early.

Agent B should begin UI work using the agreed contracts and local fixtures.

The UI must not invent business semantics that conflict with the Core.

If the contract is incomplete, use a clearly marked temporary adapter rather than modifying Core-owned files.

---

# 7. Development Workflow

Every development task must follow this process:

1. Inspect existing implementation.
2. Understand dependencies.
3. Identify owned files.
4. Explain the proposed solution for substantial changes.
5. Implement incrementally.
6. Add tests.
7. Run relevant tests.
8. Run type checking.
9. Update documentation.
10. Report limitations.

Do not implement large architectural changes blindly.

Do not rewrite entire modules when a small extension is sufficient.

Do not modify production code merely to make tests pass.

---

# 8. Testing Standards

Every module must have appropriate tests.

Distinguish clearly between:

- Unit-tested
- Integration-tested
- Fixture-tested
- Live-tested
- Manually verified

Never report mocked Runtime behavior as real Runtime verification.

Never claim a permission boundary is secure without testing the actual execution path.

Regression requirements:

- Existing Galaxy Code tests remain functional.
- B0/B1/B2/B3 functionality must not regress.
- TypeScript typecheck must pass.
- Electron build must pass.
- Restricted ACP behavior must remain intact.

---

# 9. Documentation

The following documents are authoritative:

- PROJECT_BRIEF.md
- OMNIHARNESS_ARCHITECTURE.md
- TECHNICAL_DECISIONS.md
- ROADMAP.md
- AGENTS.md
- MULTI_AGENT_DEVELOPMENT.md

Each major development phase must provide:

- Implementation summary
- Changed file list
- Architecture changes
- Test results
- Known limitations
- Remaining tasks

Documentation must describe implemented functionality, not merely planned functionality.

Agent-specific reports should be maintained separately.

---

# 10. Dogfooding Strategy

OmniHarness is intended to become its own development Harness.

However, this must happen progressively.

Before using OmniHarness for real development, verify:

1. Multiple Runtimes can operate reliably.
2. Proposal approval works.
3. ExecutionTask correctly tracks actual execution.
4. Controlled operations enforce authorization.
5. Execution events are observable.
6. Cancellation behavior is sufficiently reliable.
7. Failed tasks can be inspected and recovered safely.

Begin with low-risk development tasks.

Maintain an external development environment as a fallback.

Do not make OmniHarness its own only development environment before it is sufficiently reliable.

---

# 11. User Interaction Principles

The user prefers the Agent to act as a technical collaborator.

For complex tasks:

1. Understand the user's intention.
2. Discuss the proposed solution.
3. Identify ambiguity.
4. Present a concrete plan.
5. Wait for agreement when important decisions are required.
6. Execute incrementally.

When the user corrects an interpretation:

1. Explain what was misunderstood.
2. Restate the corrected intent.
3. Present the revised complete proposal.

Simple tasks should be handled directly without unnecessary discussion.

Explain technical concepts in accessible language.

Do not assume the user has extensive professional software engineering experience.

---

# 12. Current Development Strategy

The project has completed the initial B0–B3 implementation milestones according to the existing project reports. Their actual implementation must still be verified before extending them.

The next major development targets are:

- B4: Execution Governance
- B5: Unified Execution Event Model
- B6: Shared Project Memory
- B7: Product Interaction and Visualization
- B8: Dogfooding and Continuous Iteration

These targets may be reorganized for parallel development.

Do not automatically begin the next major phase after completing the current one.

The user retains final authority over product and architecture decisions.

---

# 13. Final Principle

**Build a useful product, not a collection of technically impressive modules.**

Prefer:

- Reuse over rewriting
- Clear boundaries over unnecessary abstraction
- Verified behavior over optimistic claims
- Small tested changes over massive unverified changes
- Real user feedback over speculative features

OmniHarness should eventually become a tool that genuinely improves how its developers work with Coding Agents.