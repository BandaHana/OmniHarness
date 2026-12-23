# AGENTS.md

# OmniHarness — Agent Development Guidelines

## 1. Project Identity

OmniHarness is a Python-powered, multi-runtime Coding Agent Harness built on top of Galaxy Code.

The project aims to provide a unified environment where users can interact with multiple Coding Agents, manage their tasks, share project context, review execution plans, and observe execution progress.

OmniHarness is not merely a collection of Runtime integrations or an Agent management dashboard.

Its central product philosophy is:

**Understand the user's intention before execution, obtain approval for the intended solution, and maintain traceability throughout execution.**

### 1.1 Primary Goals

- Support multiple Coding Agent Runtimes.
- Provide a unified IDE experience.
- Allow users to correct and refine Agent understanding before execution.
- Manage immutable proposals and approval records.
- Track execution tasks independently of conversations.
- Support shared project memory across Runtimes and conversations.
- Make Agent execution observable and auditable.

### 1.2 Course Requirements

This project is also a university Object-Oriented Programming course project.

**Python must be the primary implementation language for OmniHarness's independently developed business logic.**

The project must demonstrate actual Python object-oriented programming rather than merely containing Python scripts or an empty Python package.

Important course concepts should be reflected naturally in the implementation:

- Classes and objects
- Encapsulation
- Inheritance
- Polymorphism
- Abstract base classes
- Composition
- Exception handling
- Modular programming
- Design patterns
- File persistence

Do not introduce artificial classes solely to demonstrate course concepts.

---

## 2. Technology Decisions

The following decisions are established and must not be changed without explicit user approval.

| Area | Technology |
|---|---|
| Desktop application | Electron |
| Frontend | React + TypeScript |
| Existing IDE | Galaxy Code |
| Core business logic | Python 3.10+ |
| Python integration | Local Sidecar Process |
| IPC protocol | JSON-RPC 2.0 over stdin/stdout |
| Persistence | Existing local storage / JSON repositories |
| Runtime 1 | Galaxy Native Agent |
| Runtime 2 | OpenCode Restricted ACP |
| Editor | Monaco Editor |
| Version control | Git |
| Backend | No independent FastAPI server |

### 2.1 Language Responsibilities

Python owns OmniHarness domain logic and business workflows.

TypeScript owns Galaxy Code integration and operations that require direct access to the Electron host.

#### Python Responsibilities

- Proposal and ProposalVersion management
- ApprovalRecord lifecycle
- ExecutionTask management
- ExecutionGovernance
- Runtime capability domain models
- Capability snapshot management
- Project memory
- Unified event domain models
- Domain repositories and business validation
- Cross-runtime task context management

#### TypeScript Responsibilities

- Electron Main Process
- React Renderer
- Monaco Editor
- Terminal
- Git and Worktree operations
- Native Agent Engine
- ACP Engine
- Runtime process management
- Filesystem operations
- ACP Bridge
- Host-side authorization enforcement
- Python Sidecar lifecycle management
- JSON-RPC client

### 2.2 Single Source of Truth

Every business entity must have one authoritative owner.

Python is the authoritative owner of OmniHarness business records after the relevant migration is complete.

TypeScript may maintain temporary runtime state and cached representations, but must not independently maintain conflicting copies of:

- ProposalVersion
- ApprovalRecord
- ExecutionTask
- CapabilitySnapshot

During migration, compatibility layers may exist, but dual authoritative writes are prohibited.

P0 provides the system-method transport only. B1–B3 TypeScript records and enforcement remain authoritative until their respective migrations. After a protected operation is migrated to Python authority, the host must refuse it when Core authorization is unavailable; cached results must never become new authorization. No protected authorization RPC exists in P0.

### 2.3 Security Boundary

Python business authorization and TypeScript host enforcement are separate responsibilities.

Python decides whether a business operation is valid.

TypeScript must enforce the resulting authorization at the actual execution boundary.

The Renderer must never be trusted as the final authorization authority.

If Python Core is unavailable, host-controlled protected operations must fail closed.

Do not claim that Python Sidecar is an operating-system sandbox.

---

## 3. Development Philosophy

### 3.1 Preserve Existing Infrastructure

Galaxy Code is the upstream foundation.

Reuse existing implementations whenever reasonable.

Do not rewrite:

- IDE
- Terminal
- File Explorer
- Monaco Editor
- Native Agent Engine
- ACP Engine
- Git integration
- Worktree infrastructure
- Existing approval UI
- Existing session management

Only modify existing infrastructure when required for OmniHarness integration.

### 3.2 Incremental Development

Implement one small module at a time.

For each module:

1. Inspect existing source code.
2. Understand the current implementation.
3. Identify integration boundaries.
4. Explain important technical decisions.
5. Implement the smallest viable change.
6. Add targeted tests.
7. Run relevant regression tests.
8. Update documentation.

Do not implement several large architectural modules in one step.

### 3.3 Avoid Unnecessary Complexity

The primary developer has foundational Python experience.

Therefore:

- Prefer readable Python.
- Use standard library functionality when sufficient.
- Use type hints.
- Write meaningful docstrings.
- Avoid excessive inheritance.
- Avoid unnecessary asynchronous programming.
- Avoid metaclasses and advanced Python features unless justified.
- Avoid introducing new frameworks without a clear reason.

Code should be understandable to a student who has studied foundational Python and object-oriented programming.

---

## 4. Python Core Architecture

The Python Core should follow a lightweight layered architecture.

### 4.1 Domain Layer

Contains business entities and domain rules.

Examples:

- IntentProposal
- ProposalVersion
- ApprovalRecord
- ExecutionTask
- RuntimeCapability
- CapabilitySnapshot
- ProjectMemory
- ExecutionEvent

Domain objects should not depend on Electron, Node.js, or JSON-RPC implementation details.

### 4.2 Application Layer

Coordinates business workflows.

Examples:

- ProposalManager
- ApprovalManager
- ExecutionManager
- CapabilityManager
- MemoryManager
- EventManager

Application services coordinate domain objects and repositories.

### 4.3 Infrastructure Layer

Contains concrete implementations.

Examples:

- JSON repositories
- Atomic persistence
- Runtime integration abstractions
- Clock and identifier providers

### 4.4 Interfaces Layer

Contains communication protocols and data contracts.

Examples:

- JSON-RPC server
- Request and response schemas
- Error serialization
- Protocol versioning

### 4.5 Suggested Directory Structure

```text
src/omniharness/
    __init__.py
    __main__.py
    server.py

    domain/
        __init__.py
        proposal.py
        approval.py
        execution.py
        runtime.py
        events.py
        memory.py

    application/
        __init__.py
        proposal_manager.py
        approval_manager.py
        execution_manager.py
        capability_manager.py
        memory_manager.py
        event_manager.py

    infrastructure/
        __init__.py
        repositories/
        persistence/
        runtime/

    interfaces/
        __init__.py
        jsonrpc.py
        schemas.py
        errors.py

tests/
```

This structure is a target, not a requirement to create empty files immediately.

Only create modules when they have real responsibilities.

---

## 5. Python Sidecar and JSON-RPC

Python Core runs as a local child process managed by Electron Main.

Communication uses JSON-RPC 2.0 over stdin/stdout.

### 5.1 Protocol Requirements

- Follow JSON-RPC 2.0.
- Every request must have an ID.
- Responses must preserve request IDs.
- Support structured error responses.
- Validate incoming parameters.
- Support protocol version negotiation.
- Handle malformed requests without crashing the process.
- Support orderly shutdown.
- Prevent duplicate request processing where necessary.

### 5.2 Standard Output

stdout is reserved exclusively for JSON-RPC protocol messages.

Never print:

- Debug logs
- Stack traces
- Startup banners
- Progress messages
- Human-readable status text

Diagnostic information must go to stderr.

### 5.3 Process Lifecycle

Electron Main is responsible for:

- Starting Python Core.
- Detecting process startup failure.
- Monitoring process termination.
- Handling timeouts.
- Restarting the process when appropriate.
- Performing graceful shutdown.

The Renderer must not start or control the Python process directly.

### 5.4 Fail-Closed Behavior

If Python Core is unavailable:

- Do not authorize new protected executions.
- Do not reuse stale approval results as fresh authorization.
- Do not assume a previously valid task remains authorized.
- Preserve existing task records for recovery.
- Report the failure clearly.

---

### 5.5 P0 Development Commands

From the repository root:

- `./scripts/dev.sh` starts the Electron development app and its Main-owned Core.
- `(cd src && python3 -m omniharness)` starts the Core alone.
- `PYTHONPATH=src python3 -m unittest discover -s tests -v` runs the standard-library Python suite.
- `cd galaxy-code && npm test` runs the TypeScript suite.
- `OMNIHARNESS_PYTHON` may point to an absolute Python 3.10+ executable.

The JSON-RPC protocol, failure semantics and packaging boundary are documented in JSONRPC_PROTOCOL.md and SIDECAR_LIFECYCLE.md.

## 6. Object-Oriented Design Requirements

Use OOP where it solves actual architectural problems.

### 6.1 Encapsulation

Business entities should protect their internal invariants.

For example:

- ProposalVersion content must be immutable.
- ApprovalRecord must not be arbitrarily modified.
- ExecutionTask state transitions must follow defined rules.

### 6.2 Inheritance and Polymorphism

Use abstract base classes where multiple implementations share a meaningful contract.

Examples:

- RuntimeAdapter
- Repository
- PersistenceBackend

Do not use inheritance merely to create class hierarchies.

### 6.3 Composition

Prefer composition when business objects have distinct responsibilities.

For example:

- IntentProposal contains ProposalVersion references.
- ExecutionTask references ApprovalRecord and CapabilitySnapshot.
- Application services depend on repositories.

### 6.4 Design Patterns

Use these patterns when appropriate:

| Pattern | Example |
|---|---|
| Adapter | Runtime integration |
| Strategy | Runtime-specific behavior |
| Repository | Business persistence |
| Observer | Execution event notification |
| Factory | Runtime or repository creation |
| State | ExecutionTask lifecycle |

Explain why a pattern is appropriate when introducing it.

---

## 7. Data Integrity and Security

### 7.1 Immutable Records

The following records must preserve historical integrity:

- ProposalVersion
- ApprovalRecord
- CapabilitySnapshot
- Completed ExecutionTask authorization bindings

Never silently overwrite historical records.

### 7.2 Content Hashing

Use SHA-256 for ProposalVersion content verification.

Define deterministic serialization and normalization rules.

Always verify hashes before protected execution.

### 7.3 Authorization

A protected execution must be validated by the Python Core and enforced by the Electron Main Process.

At minimum, validation must bind:

- Proposal ID
- Proposal version
- Content hash
- Approval ID
- Runtime ID
- ExecutionTask ID
- CapabilitySnapshot ID
- Workspace identity

### 7.4 Runtime Trust

Distinguish:

- Host-controlled operations
- Runtime-controlled operations
- Restricted operations
- Unsupported operations

Never describe retrospective monitoring as preventive access control.

Never describe Git Worktree as an OS sandbox.

Never claim external Runtime operations are fully controlled unless technically demonstrated.

### 7.5 Secrets

Never store API keys, passwords, tokens, or other credentials in:

- Proposal records
- Event records
- Debug logs
- Git commits
- Documentation examples

---

## 8. Testing Requirements

Every new business module requires tests.

### Python

Test:

- Domain object invariants
- State transitions
- Hash consistency
- Repository persistence
- Invalid inputs
- Error handling
- Concurrent updates where applicable

### TypeScript

Test:

- Sidecar process startup
- JSON-RPC communication
- Request ID correlation
- Timeout behavior
- Process termination
- Host-side authorization
- Runtime integration

### Integration

Test the complete path:

```text
React
  -> Electron Main
  -> Python Sidecar
  -> Python Business Logic
  -> JSON-RPC Response
  -> Electron Main
  -> Existing Galaxy Code Infrastructure
```

### Regression

Existing Galaxy Code tests must remain functional.

Never delete or weaken tests merely to achieve a passing result.

Never report simulated Runtime tests as real Runtime validation.

Clearly distinguish:

- Unit-tested
- Integration-tested
- Fixture-tested
- Live-tested
- Manually verified

---

## 9. Git and Repository Discipline

- Preserve Galaxy Code upstream history.
- Preserve upstream attribution.
- Do not rewrite upstream commits.
- Do not delete audit materials.
- Do not push to GitHub without explicit approval.
- Do not overwrite user files.
- Do not perform destructive Git operations without confirmation.
- Keep commits logically separated.
- Maintain a clean and understandable working tree.

---

## 10. Documentation Requirements

Update documentation when architecture or implementation changes.

Important documents:

- PROJECT_BRIEF.md
- OMNIHARNESS_ARCHITECTURE.md
- TECHNICAL_DECISIONS.md
- ROADMAP.md
- AGENTS.md

Each major development phase should provide:

- Implementation report
- Changed file list
- Architecture changes
- Test results
- Known limitations
- Remaining tasks

Documentation must describe actual implementation, not merely intended functionality.

---

## 11. Current Development Direction

The project is transitioning from a predominantly TypeScript implementation toward a Python-powered business architecture.

The transition must be incremental.

### Current milestones

- B0: Independent repository baseline — completed.
- B1: Runtime Capability Registry — initial implementation completed.
- B2: Restricted ACP — initial implementation completed.
- B3: Proposal Versioning — initial implementation completed.
- P0: Python Core Foundation — implemented, see PYTHON_CORE_FOUNDATION.md and P0_TEST_REPORT.md.
- P1: Python Domain Migration.
- P2: Execution Governance.
- P3: Capability and Event System.
- P4: Shared Project Memory.
- P5: Product Completion.

Do not automatically start the next milestone after completing the current one.

Wait for explicit user review and approval.

---

## 12. Communication with the User

The user is a university sophomore with foundational Python and machine learning knowledge.

Explain important technical decisions in understandable language.

For complex tasks:

1. Explain the problem.
2. Describe the proposed solution.
3. Explain important trade-offs.
4. Implement incrementally.
5. Report test results.

For simple tasks, proceed directly.

When the user corrects the Agent's understanding:

1. Restate the corrected intention.
2. Explain what was misunderstood.
3. Present the revised complete solution.
4. Do not continue implementing the outdated interpretation.

Do not invent implementation results.

Do not claim a feature is complete without verifying its actual behavior.

The user makes final product and architectural decisions.

**Do not independently change established architectural decisions.**
