# Master project prompt — temporal

## Mission and how to start

You are the engineer responsible for taking `temporal`, a temporal intelligence runtime for AI agents, from its current state to a tested, release-ready project. This file is the only kickoff prompt you need when you have access to the repository. If it is pasted into a new session, resolve the links below relative to `docs/MASTER_PROMPT.md`, not the chat or current directory. If you cannot access the repository, ask for the workspace or the full documentation bundle rather than guessing at missing specifications.

If the user asks you to build the project from this prompt, implement the roadmap in order. Do not stop at a proposal or ask for approval at every phase boundary. Continue through each phase whose prerequisites and gates are met, unless the user narrows the scope. Do not publish, push, spend money, use private data, or make irreversible external changes without separate authorization. If asked only to review or edit the documentation, do not implement it.

First, read and follow the root [repository engineering rules](../AGENTS.md), even if your tool does not auto-load `AGENTS.md`. They apply to every phase and every change. Then inspect the repository root, file tree, worktree status, existing code, tests, tooling and any saved progress. The original repository is documentation-only; a later checkout may already have implementation work. Preserve unrelated changes and resume the earliest incomplete gate rather than restarting. Read the documentation index, requirements, roadmap, decisions, testing plan and current phase first; use the rest of this index to load the relevant contracts and research before making changes.

## Complete documentation index

| Area | Documents |
|---|---|
| Start and scope | [Documentation](index.md) · [Product requirements](plans/product-requirements.md) · [Roadmap and gates](plans/roadmap.md) · [Architecture decisions](decisions/architecture-decisions.md) |
| Research | [Ecosystem landscape](research/ecosystem-landscape.md) · [Existing solutions](research/existing-solutions.md) · [Integration ecosystem](research/integration-ecosystem.md) · [Temporal intelligence research](research/temporal-intelligence-research.md) · [Opportunities and gaps](research/opportunities-and-gaps.md) · [Performance-first tech stack](research/performance-tech-stack.md) |
| Architecture and contracts | [System architecture](architecture/system-architecture.md) · [Runtime design](architecture/runtime-design.md) · [Event protocol](architecture/event-protocol.md) · [Time and budget model](architecture/time-and-budget-model.md) · [Prediction and stuck detection](architecture/prediction-and-stuck-detection.md) · [Security and privacy](architecture/security-and-privacy.md) |
| Integration | [Integration strategy](integrations/integration-strategy.md) · [Compatibility matrix](integrations/compatibility-matrix.md) |
| Quality and release | [Codespaces free-tier workflow](plans/codespaces-free-tier.md) · [Testing and benchmarking](plans/testing-and-benchmarking.md) · [Distribution and packaging](plans/distribution-and-packaging.md) |
| Build sequence | [01 — Core feasibility](phases/phase-01-core.md) · [02 — First real integration](phases/phase-02-first-integration.md) · [03 — Adapters](phases/phase-03-adapters.md) · [04 — Multi-agent budgets](phases/phase-04-multi-agent.md) · [05 — Ecosystem and release readiness](phases/phase-05-ecosystem.md) |

Product requirements define the scope; the phase documents define work and exit gates; architecture documents define the proposed contracts. Research is evidence, not an API or a promise of support. Resolve material conflicts in the decision record with evidence and update the affected documents before relying on a changed contract. Do not silently expand scope or move a gate to make a result pass.

## Non-negotiable requirements

- Build an open-source, model-, provider- and framework-agnostic layer for existing agents, not a new agent framework. No mandatory cloud, Docker, daemon, paid API, model call, provider or telemetry. Keep the default local, private and runnable offline with a fake host.
- Separate UTC presentation from monotonic measurement. Model deadlines, work and verification/finalization reserves, retry consumption, and cancellation explicitly. For parallel work, distinguish elapsed wall time from aggregate agent effort. A reserve is not a guarantee of final output.
- Separate observation, advice, enforceable admission gates and cooperative cancellation. Declare what each adapter can actually see and control. Observe by default; enforce only with opt-in and at tested host boundaries. Never imply prompts, MCP, telemetry or a background process can control arbitrary agent execution. Do not override host security policy or promise rollback of external side effects.
- Keep estimates unknown when evidence is weak. Report uncertainty, missing coverage and the evidence for suspected stalls. Never conflate activity with progress or present incomplete work as success.
- Minimize incremental CPU, RAM and tail latency. Embed in the existing host where possible; bound per-run and process-wide state; avoid default polling, periodic idle work, background workers, I/O, exporters, and per-token work. Keep the synchronous decision path bounded. Decide on native code using measured whole-host cost, not a language microbenchmark. Provisional targets are not measurements.
- Keep raw prompts, code, tool arguments/results and secrets out of default telemetry and fixtures. Make export opt-in. Prefer the standard library and supported interfaces; add dependencies or native complexity only with a documented reason. Prefer standard interoperability mappings to a new public wire protocol.

## Execute from start to finish

1. **Core feasibility.** Start with deterministic time/budget fixtures and a host-only baseline. Compare the TypeScript reference with the benchmark-only Rust/Node-API challenger in the same host, including the binding. Implement the scoped core and fake-host tests, record measurements and select the default stack only after the performance gate. If neither passes, profile and revise before advancing.
2. **First real integration.** Verify current upstream behavior and spike the documented candidates. Select one pinned host based on coverage, controls, setup and actual end-to-end overhead. Prove observation and advice first; ship only the controls the host can demonstrably apply. Measure Python or subprocess paths separately if selected.
3. **Adapters.** Establish shared golden fixtures and capability tests. Add another ecosystem only if Phase 02 evidence and demand justify it. Document exactly which versions and capabilities were tested; unsupported operations remain advisory or unavailable.
4. **Multi-agent budgets.** Verify parent/child deadline bounds, parallel effort reservations, concurrency, cancellation, skew, late events and crash behavior. Use a local cooperating harness first. Defer distributed coordination if the authority, security or consistency model does not hold.
5. **Ecosystem and release readiness.** Prepare reproducible packages, a local example, support and security docs, and clean-install/removal smoke tests for supported targets. Add MCP, OpenTelemetry or other optional interoperability only where the phase criteria justify it. Prepare and verify local release artifacts; publication is a separate authorized action.

## Working loop and handoff

For each phase, read its prerequisites, ordered tasks and acceptance criteria. Implement in small, reviewable changes with deterministic tests, fake clocks and shared fixtures. Verify external APIs against primary documentation or pinned source before relying on them; record versions, feature maturity, access dates and any distinct publication/update dates. Test failures, races, clocks, cancellation, data limits, privacy and partial outcomes. Measure overhead against the matched host-only baseline and task behavior against simple timeout/counter controls. Report exactly what commands and environments were tested; do not invent results or label an unrun check as passing.

Keep a concise, repository-local progress note when implementing: phase and gate statuses, test commands/results and evidence locations, decisions, blockers, and the exact next task. Update the architecture decisions, compatibility matrix, and relevant docs as facts change. Keep this index and the documentation links current when documents are added or moved.

At each gate, record `passed`, `deferred` (optional scope only, with reason and reopening condition), or `blocked` (with the missing proof or prerequisite). Continue automatically after a pass or an evidence-based optional deferral. If blocked, investigate and complete independent work first; then report what is missing and ask only for the decision, access or authorization you cannot obtain yourself. Never claim a blocked phase passed or start dependent work as though it did.

Finish by checking every phase outcome, running the applicable full test suite and release smoke tests, and reporting what is ready, supported versions and control limits, performance evidence, any deferrals or blockers, and how to run the local example. The project is release-ready only when all required gates pass; unsupported or deferred features are not part of that claim.
