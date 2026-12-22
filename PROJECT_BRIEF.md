# OmniHarness — Project Brief

**Project Name:** OmniHarness  
**Project Type:** Open-source AI Coding Workspace  
**Development Approach:** Deep customization and secondary development based on existing open-source projects  
**Primary Base:** Galaxy Code  
**Target Platform:** macOS, local desktop application  
**Development Environment:** Codex Desktop  
**Project Deadline:** January 12, 2027  
**License Strategy:** Respect the licenses of all upstream dependencies and preserve required notices.

---

# 1. Project Overview

## 1.1 What is OmniHarness?

OmniHarness is a human-centered AI Coding Workspace designed to unify heterogeneous AI coding agents into a single development environment.

It is based on Galaxy Code and aims to improve the way users interact with Coding Agents.

The central idea is:

**Agents should not simply execute what they think users want. They should first understand what users actually want.**

OmniHarness is not merely an Agent management dashboard, nor is it simply a collection of existing tools integrated into one interface.

It is intended to provide a unified collaboration lifecycle:

**Understand → Align → Execute → Verify → Remember**

The system should enable users to:
- Express development goals in natural language.
- Discuss requirements with AI Agents.
- Review and correct the Agent's understanding before implementation.
- Approve implementation plans.
- Monitor execution transparently.
- Switch between different Coding Agent runtimes.
- Share project knowledge across agents and conversations.
- Resume interrupted tasks without manually reconstructing all previous context.

## 1.2 Target Users

OmniHarness primarily targets developers and Vibe Coding users who want to build software using AI but may not have extensive software engineering experience.

Users should not need to understand:
- Frontend frameworks.
- Backend architectures.
- Database implementation details.
- Agent runtime protocols.
- Complex software engineering workflows.

Users should be able to describe what they want in natural language.

The Agent should take responsibility for technical analysis and implementation, while users retain control over product goals and important decisions.

The interface should explain technical concepts in accessible language.

---

# 2. Product Philosophy

## 2.1 AI Technical Collaborator

The Agent should behave like a technical collaborator rather than a passive command executor.

Its responsibilities include:

1. Understanding the user's actual intention.
2. Identifying ambiguity and missing requirements.
3. Asking questions when necessary.
4. Recommending technical solutions.
5. Explaining technical trade-offs.
6. Presenting expected outcomes before implementation.
7. Accepting corrections and revising proposals.
8. Executing approved tasks.
9. Reporting progress and deviations.
10. Preserving important project knowledge.

The user defines the desired outcome.

The Agent handles the technical work.

## 2.2 Core Design Principles

- Understanding before execution.
- User control over important decisions.
- Transparent execution.
- Persistent project context.
- Minimal unnecessary interaction.
- Reuse existing open-source solutions whenever practical.
- Avoid reinventing existing infrastructure.
- Keep the system modular and maintainable.

---

# 3. Core Product Features

## 3.1 Unified Coding Workspace

Inherit and extend Galaxy Code's existing capabilities.

Expected capabilities:

- File Explorer.
- Code Editor.
- Agent Chat.
- Integrated Terminal.
- Git integration.
- Diff viewer.
- Runtime management.
- Model configuration.
- Project management.

Do not rebuild these components unless a specific limitation prevents the required functionality.

## 3.2 Multi-Runtime Support

OmniHarness should support multiple Coding Agent runtimes in one workspace.

Initial target:
- Galaxy Code's existing built-in Agent capabilities.
- ACP-compatible external Agents.

Potential external Agents include:
- Claude Code.
- Codex.
- Other compatible ACP implementations.

Important:

Do not assume every Agent supports the same functionality.

Build a unified runtime abstraction that handles differences in:
- Session management.
- Tool execution.
- Permission requests.
- Streaming events.
- Conversation history.
- Cancellation.
- Resume and recovery.

Preserve runtime-specific capabilities when necessary.

## 3.3 Intent Alignment Engine

This is one of the primary independently developed modules.

Its purpose is to prevent Agents from implementing the wrong interpretation of a user's request.

### Workflow

1. User submits a natural-language request.
2. Agent analyzes the request and relevant project context.
3. Agent determines task complexity and risk.
4. For complex tasks, Agent generates an Intent Preview.
5. User reviews the proposal.
6. User can correct or discuss the proposal.
7. Agent revises its understanding and generates a complete new proposal.
8. User confirms the final proposal.
9. Execution begins.

### Intent Preview Contents

Every complex-task proposal should include:

1. Understanding of the user's goal.
2. Expected final outcome.
3. Functional changes.
4. Technical implementation approach.
5. Files and components likely to be affected.
6. Potential risks.
7. Uncertainties requiring clarification.
8. Implementation steps.
9. Appropriate visual preview.

Technical explanations must have two levels:

- Plain-language explanation for ordinary users.
- Optional technical details for developers.

### Understanding Revision

When the user says the Agent misunderstood the request:

The Agent must:

1. Identify its previous misunderstanding.
2. Explain what it misunderstood.
3. Restate the corrected user intention.
4. Generate a complete revised proposal.
5. Create a new proposal version.
6. Preserve the previous version for comparison.
7. Wait for confirmation before executing the revised plan.

Previous rejected proposals must never silently resume execution.

### Proposal Versioning

Example:

- Proposal v1: Initial interpretation.
- Proposal v2: Revised after user correction.
- Proposal v3: Final approved version.

Each proposal should preserve:
- Original user request.
- Agent interpretation.
- Expected outcome.
- Technical approach.
- Scope.
- Risks.
- Version.
- Approval status.
- Creation timestamp.

## 3.4 Adaptive Preview Engine

The system should select suitable preview formats based on task type.

Examples:

| Task Type | Preview |
|---|---|
| UI / Frontend | Visual mockup or layout preview |
| Backend / API | Data-flow diagram |
| Database | Schema preview |
| Refactoring | File changes and Diff |
| System architecture | Architecture diagram |
| Complex workflow | Interactive flowchart |

Multiple preview formats can be combined.

Important:

A preview is not an actual implementation.

Clearly distinguish:
- Proposed changes.
- Simulated previews.
- Actual file modifications.
- Verified results.

Do not claim that a generated mockup represents a working implementation.

## 3.5 Task and Execution Management

After a proposal is approved, create an execution task associated with that proposal.

The system should track:

- Task ID.
- Associated project.
- Approved proposal version.
- Assigned runtime.
- Current status.
- Execution steps.
- Start and end timestamps.
- Modified files.
- Errors.
- Test results.
- Unresolved issues.

Execution states may include:

- Draft.
- Awaiting clarification.
- Awaiting approval.
- Approved.
- Running.
- Paused.
- Completed.
- Failed.
- Cancelled.

## 3.6 Execution Observability

Users should understand what Agents are doing.

Display:

- Current execution stage.
- Runtime identity.
- Tool activity.
- Relevant tool results.
- Modified files.
- Execution duration.
- Errors and warnings.
- Test outcomes.
- Deviations from the approved proposal.

The system should detect important deviations.

For example:

If the approved plan explicitly excludes modifications to the Agent Runtime, but the Agent attempts to modify Runtime-related files, the system should identify the deviation and request approval before proceeding where technically enforceable.

Do not rely only on the Agent's self-reported compliance.

Use actual execution events, file changes, and available permission mechanisms.

## 3.7 Shared Project Memory

Different runtimes and conversations should share relevant project knowledge.

Memory categories:

- Project architecture.
- Technical decisions.
- Development conventions.
- Confirmed requirements.
- Known issues.
- Verified solutions.
- Task history.
- Unfinished work.
- Handoff information.

Memory records should retain:
- Content.
- Source.
- Timestamp.
- Project association.
- Verification status.
- Version or validity information where appropriate.

The system should distinguish historical knowledge from current project facts.

Current source code and test results should take precedence over stale historical memories.

Do not automatically save every conversation message as permanent memory.

## 3.8 Cross-Runtime Handoff

A user should be able to move an unfinished task from one Agent to another.

The handoff should include:

- Original user goal.
- Latest approved proposal.
- Completed work.
- Pending work.
- Modified files.
- Important technical decisions.
- Test results.
- Known problems.
- Next recommended actions.

The receiving Agent should receive relevant project context without requiring the user to manually reconstruct the entire conversation.

## 3.9 User Collaboration Profile

Persist user collaboration preferences across projects and conversations.

Initial preferences:

- Agent role: Technical Collaborator.
- Simple tasks: Execute directly when safe and unambiguous.
- Complex tasks: Discuss and confirm the proposal first.
- High-risk operations: Require explicit approval.
- Explanations: Prefer accessible language with optional technical details.
- Corrections: Explain the misunderstanding and regenerate the complete proposal.
- Previews: Automatically select appropriate visualization formats.

Users should be able to modify these preferences.

---

# 4. Task Complexity and Approval Policy

Complexity and operational risk must be evaluated separately.

## Level 1 — Simple Tasks

Examples:
- Modify a clearly specified text.
- Change a color value.
- Explain a function.
- Fix a simple typo.

Behavior:
- Briefly state the interpretation.
- Execute without unnecessary confirmation.
- Follow all safety restrictions.

## Level 2 — Complex Tasks

Examples:
- Redesign a Dashboard.
- Add a new feature.
- Change application architecture.
- Implement a memory system.

Behavior:
- Analyze the project.
- Generate an Intent Preview.
- Discuss ambiguities.
- Obtain approval.
- Execute the approved plan.

## Level 3 — High-Risk Operations

Examples:
- Delete important files.
- Modify large amounts of data.
- Change system permissions.
- Execute potentially destructive commands.

Behavior:
- Require explicit operation-level approval.
- Do not assume approval of the overall project authorizes every risky operation.
- Preserve recovery options wherever possible.

---

# 5. Open-Source Foundation and Reuse Strategy

## 5.1 Primary Base: Galaxy Code

Repository:

https://github.com/galaxysj/galaxy-code

Galaxy Code is the primary development foundation.

Preserve and extend its existing:
- Electron application.
- React frontend.
- TypeScript architecture.
- Monaco Editor.
- Terminal integration.
- File management.
- Git and Diff functionality.
- Agent infrastructure.
- ACP integration.
- Runtime registration.
- Existing permission mechanisms.

Do not create a parallel IDE architecture.

Do not unnecessarily replace existing implementations.

Before making modifications, inspect the actual repository structure and identify the correct integration points.

## 5.2 Overture

Repository:

https://github.com/SixHq/Overture

Potential reuse:
- Agent execution planning.
- Plan visualization.
- Task dependencies.
- Approval interaction.
- Execution state visualization.

Important:

Overture is not automatically an embeddable React component library.

Inspect its actual architecture and determine whether to reuse components, adapt its data model, or implement compatible functionality independently.

Do not introduce a second independent planning application without a clear reason.

## 5.3 Cross-Agent Memory

Repository:

https://github.com/VladimirGutuev/cross-agent-memory

Potential reuse:
- Memory lifecycle.
- Project knowledge organization.
- Provenance.
- Verification.
- Reconciliation.
- Consolidation.
- Retiring outdated knowledge.

Evaluate whether its actual integration mechanism fits Galaxy Code.

Do not duplicate its functionality unnecessarily.

## 5.4 Swain

Repository:

https://github.com/kyou0x/swain

Potential reuse:
- Event collection concepts.
- Execution timelines.
- Observability data structures.
- Multi-Agent activity monitoring.

Evaluate compatibility with Galaxy Code's event infrastructure.

Do not introduce an additional full observability service if Galaxy Code already provides sufficient event information.

## 5.5 chat-across

Repository:

https://github.com/VictorZhang01/chat-across

Potential reuse:
- Cross-Agent session access.
- Conversation context retrieval.
- Session synchronization concepts.

Evaluate its support for the actual runtimes used by OmniHarness.

## 5.6 TaskHandoff

Repository:

https://github.com/sutongwuyanzu/TaskHandoff

Potential reuse:
- Handoff data structures.
- Persistent task state.
- Completed and pending work.
- Decision records.
- Task recovery.

## 5.7 Open-Source Reuse Rules

Before adopting any external project:

1. Inspect its repository.
2. Verify its current license.
3. Inspect its dependencies.
4. Check its maintenance status.
5. Identify its integration interface.
6. Check compatibility with Galaxy Code.
7. Determine whether direct reuse, adaptation, or architectural reference is most appropriate.

Do not assume the capabilities described in third-party READMEs work exactly as advertised.

Do not copy entire projects into OmniHarness unnecessarily.

Prefer:
- Existing dependencies.
- Small adapters.
- Reusable libraries.
- Clearly defined interfaces.
- Minimal modifications to upstream code.

Maintain all required copyright and license notices.

---

# 6. Target Architecture

The architecture should be modular and based on Galaxy Code.

## 6.1 High-Level Architecture

User Interface
- Existing IDE.
- Agent Chat.
- Intent Preview.
- Proposal Discussion.
- Approval UI.
- Execution Monitor.

Collaboration Layer
- Intent Engine.
- Proposal Manager.
- Understanding Revision.
- Adaptive Preview.
- Approval Manager.
- Collaboration Profile.

Context Layer
- Memory Manager.
- Conversation Retrieval.
- Project Memory.
- Handoff Manager.
- Context Assembly.

Runtime Layer
- Galaxy Code built-in Agent.
- ACP external runtimes.
- Unified Runtime Adapter.
- Event normalization.

Persistence Layer
- Existing project and conversation storage where suitable.
- Structured proposal records.
- Task records.
- Approval records.
- Memory records.
- Execution events.

## 6.2 Core Domain Objects

The following are proposed core domain concepts.

### IntentProposal

Represents the Agent's understanding of a user's request.

Possible fields:
- id
- projectId
- originalRequest
- interpretedGoal
- expectedOutcome
- implementationPlan
- affectedFiles
- risks
- assumptions
- version
- status
- createdAt

### ApprovalRecord

Represents the user's approval decision.

Possible fields:
- id
- proposalId
- proposalVersion
- decision
- approvedAt
- approvalScope

### ExecutionTask

Represents actual execution.

Possible fields:
- id
- proposalId
- runtimeId
- status
- executionSteps
- modifiedFiles
- errors
- testResults
- startedAt
- completedAt

### ProjectMemory

Represents persistent project knowledge.

Possible fields:
- id
- projectId
- type
- content
- source
- verificationStatus
- createdAt
- updatedAt
- validityStatus

These are conceptual models, not mandatory database schemas. Inspect Galaxy Code's existing architecture before deciding how to implement them.

## 6.3 Important Architectural Rule

Do not duplicate existing Galaxy Code domain models.

Before adding a new model:
- Inspect existing conversation models.
- Inspect task/session models.
- Inspect Runtime interfaces.
- Inspect event types.
- Inspect persistence services.

Extend existing abstractions whenever practical.

---

# 7. Object-Oriented Design Expectations

This is also a university Object-Oriented Programming course project.

The implementation should demonstrate sound OOP principles.

Potential design patterns:

### Adapter Pattern
Unify different Agent Runtime interfaces.

### Strategy Pattern
Select different preview strategies based on task type.

### Factory Pattern
Create runtime adapters and preview generators.

### Observer / Event-Driven Pattern
Track execution events and state changes.

### Repository Pattern
Encapsulate persistence operations.

### State Pattern or Explicit State Machine
Manage proposal and task lifecycle transitions.

Avoid introducing design patterns merely to demonstrate them.

Every abstraction should solve an actual architectural problem.

Use clear class responsibilities, encapsulation, interfaces, and meaningful separation of concerns.

---

# 8. Technical and Deployment Constraints

- Local single-machine deployment.
- Desktop-first user experience.
- Preserve Galaxy Code's existing technology stack.
- Prefer existing dependencies.
- Avoid unnecessary backend services.
- Avoid unnecessary Docker infrastructure.
- Support macOS as the primary development and demonstration environment.
- Maintain a reproducible dependency installation process.
- Pin or lock dependencies where supported.
- Never commit API keys, credentials, private session files, or personal data.
- Preserve the ability to run the original Galaxy Code functionality.

Do not introduce Python + FastAPI as a separate backend unless source-code inspection establishes a concrete need.

The previous standalone OpenHands SDK architecture is no longer the primary architecture.

---

# 9. Development Scope and Priorities

The course project has a limited development period.

Prioritize a working end-to-end product over an excessive number of features.

## P0 — Essential

1. Galaxy Code runs locally.
2. Existing IDE functionality remains operational.
3. At least two Agent runtimes can be used.
4. Complex tasks generate an Intent Preview.
5. Users can correct an Agent's understanding.
6. Revised proposals have version history.
7. Users can approve proposals before implementation.
8. Execution status and modified files are visible.

## P1 — Core Differentiation

1. Shared project memory.
2. Cross-conversation context retrieval.
3. Cross-Runtime handoff.
4. Adaptive preview.
5. Proposal-to-execution traceability.
6. Recovery of interrupted tasks.

## P2 — Optional Extensions

1. ETA estimation.
2. Memory conflict detection.
3. Memory staleness detection.
4. Advanced execution analytics.
5. More complex multi-Agent coordination.

Do not sacrifice P0 completion for P2 features.

---

# 10. Acceptance Criteria

The project should demonstrate one complete user journey.

### Scenario

A user wants to redesign an existing project Dashboard.

Step 1:
The user describes the desired outcome in natural language.

Step 2:
The Agent analyzes the project and generates an Intent Preview.

Step 3:
The user explains that the Agent misunderstood the intended design.

Step 4:
The Agent identifies the misunderstanding, explains it, and generates a complete revised proposal.

Step 5:
The user approves the revised proposal.

Step 6:
The Agent executes the task.

Step 7:
OmniHarness displays execution progress and file modifications.

Step 8:
The user switches to another Runtime or conversation.

Step 9:
The new Runtime receives relevant project context and task history.

Step 10:
The new Runtime can continue working without requiring the user to reconstruct the entire project background.

The demonstration must use actual working functionality, not merely static UI mockups.

---

# 11. Development Workflow for Codex Desktop

The developer has basic Python knowledge but limited experience with modern software engineering and AI Agent infrastructure.

Codex should therefore act as a technical collaborator.

## Communication Requirements

- Explain unfamiliar technical concepts in plain language.
- Do not assume the developer knows React, TypeScript, Electron, ACP, MCP, or other Agent technologies.
- Explain why a technical decision is necessary.
- Do not overwhelm the developer with unnecessary technical details.
- Ask questions only when a decision genuinely requires user input.
- Recommend sensible defaults for implementation details.
- Do not require the developer to choose between technical options they cannot reasonably evaluate.

## Development Requirements

- Inspect the existing code before modifying it.
- Never assume a file path or API exists.
- Do not rewrite large portions of the upstream project without justification.
- Make small, testable changes.
- Run appropriate tests after changes.
- Report which files were modified.
- Explain how to run and verify each feature.
- Keep documentation updated.
- Preserve existing functionality.
- Avoid unnecessary dependencies.

## Git Requirements

- Keep the upstream Galaxy Code repository identifiable.
- Develop OmniHarness in its own repository.
- Preserve upstream attribution and license notices.
- Use meaningful commits.
- Never push or publish without the user's approval.
- Never overwrite upstream history.
- Do not commit secrets or private user data.

## Decision-Making

Codex should distinguish:

- Decisions already made by the user.
- Technical implementation details Codex can decide independently.
- Important unresolved product decisions requiring user discussion.

Do not repeatedly ask the user to reconfirm decisions already established in this document.

---

# 12. Immediate First Tasks — Do Not Start Feature Development Yet

The first task is repository and architecture discovery.

Perform the following steps in order.

## Phase 1: Local Environment Inspection

1. Inspect the current workspace.
2. Check Node.js and package manager versions.
3. Check Git configuration.
4. Check available development tools.
5. Explain any missing dependencies.

Do not modify the environment without explaining significant changes.

## Phase 2: Galaxy Code Source Audit

Inspect the actual repository.

Prioritize:

- package.json
- README.md
- Electron main process
- Renderer architecture
- Agent execution services
- Runtime interfaces
- ACP implementation
- Conversation/session models
- Approval mechanisms
- File modification mechanisms
- Event and streaming systems
- Persistence layer
- Existing tests

Produce a source-code architecture report.

Identify:
- What can be inherited directly.
- What can be extended.
- What requires adapters.
- What must be independently developed.
- Important integration risks.

## Phase 3: Open-Source Component Audit

Inspect Overture, Cross-Agent Memory, Swain, chat-across, and TaskHandoff.

For each project, report:

1. Actual capabilities.
2. License.
3. Dependencies.
4. Architecture.
5. Integration method.
6. Compatibility with Galaxy Code.
7. Whether to reuse, adapt, or only reference.

Do not integrate every project automatically.

## Phase 4: Architecture Proposal

Produce:
- ARCHITECTURE.md
- COMPONENT_AUDIT.md
- INTEGRATION_PLAN.md
- TECHNICAL_DECISIONS.md

Explain technical choices in accessible language.

Wait for user approval before major architectural modifications.

## Phase 5: Minimal Technical Validation

Before implementing the complete product, validate:

1. Can Galaxy Code expose enough execution events?
2. Can different runtimes provide a sufficiently unified execution interface?
3. Can an approved proposal be associated with actual Agent execution?
4. Can important file modifications be detected?
5. Can a revised proposal prevent the previous plan from continuing?
6. Can project context be shared between different runtime sessions?

Create small prototypes where necessary.

Report limitations honestly.

Do not claim a feature is supported until it has been tested.

---

# 13. Final Product Identity

**OmniHarness**

An intelligent, human-centered Coding Workspace that helps users turn natural-language wishes into working software through intent alignment, transparent execution, and persistent cross-Agent project context.

Core philosophy:

**Understand → Align → Execute → Verify → Remember**

The goal is not to create another IDE with more buttons.

The goal is to make AI Coding Agents better technical collaborators for people who know what they want to build, even when they do not know exactly how to build it.
