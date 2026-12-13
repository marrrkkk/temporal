# temporal — blueprint

`temporal` is the project and intended repository name. It is an open-source temporal intelligence runtime for AI agents.

Research snapshot: 2026-12-13 (date inferred from workspace history and source timestamps; independent system clock unavailable). Living upstream documentation may change.

## Vision
A local-first, model- and framework-independent temporal layer helps an existing agent understand elapsed time, estimate remaining work, recognize unproductive cycles, and adapt before deadlines. It must preserve time for verification and an honest partial result. It is not a new agent framework, clock-only MCP tool, scheduler, trace dashboard, or a guarantee that arbitrary agents will obey instructions.

## Findings and proposal
Existing hooks and middleware expose very different control surfaces; observation is not enforcement. LangChain wrappers can short-circuit supported calls, Claude Code hooks can gate certain actions, and OpenAI Agents SDK lifecycle hooks are observational. MCP is an explicit tool interface, not universal interception; A2A cancellation is an attempt, not a guarantee. OTel GenAI conventions are evolving and useful for observation, not a complete deadline protocol. See [ecosystem](docs/research/ecosystem-landscape.md), [solutions](docs/research/existing-solutions.md), [integration research](docs/research/integration-ecosystem.md), [temporal research](docs/research/temporal-intelligence-research.md), and [gaps](docs/research/opportunities-and-gaps.md).

Proposed design: a deterministic framework-independent core, thin adapters, optional storage/OTel, and an explicit capability contract. Advisory context requires an integration; active control requires a documented, tested interception point. For minimum CPU/RAM, embed in the existing host with bounded state and no background polling. Phase 01 compares a TypeScript/Node reference with an in-process Rust challenger before locking the default; Python hosts get their own same-host comparison if selected. Daemons, MCP and public custom standards are deferred. Phase 01 core and its same-host benchmark are implemented (TypeScript selected, ADR-02); no production integration yet. See [performance tech-stack research](docs/research/performance-tech-stack.md), [architecture](docs/architecture/system-architecture.md), [runtime](docs/architecture/runtime-design.md), [events](docs/architecture/event-protocol.md), [time model](docs/architecture/time-and-budget-model.md), [prediction](docs/architecture/prediction-and-stuck-detection.md), [security](docs/architecture/security-and-privacy.md), and [decisions](docs/decisions/architecture-decisions.md).

## Navigation
- [Repository engineering rules](AGENTS.md): required conventions for structure, file size, configuration, and verification.
- [Master prompt](docs/MASTER_PROMPT.md): single kickoff prompt and phase-by-phase instructions for future agents.
- [Integration strategy](docs/integrations/integration-strategy.md) and [compatibility matrix](docs/integrations/compatibility-matrix.md).
- [Product requirements](docs/plans/product-requirements.md), [roadmap](docs/plans/roadmap.md), [testing](docs/plans/testing-and-benchmarking.md), and [distribution](docs/plans/distribution-and-packaging.md).
- Phases: [01 core](docs/phases/phase-01-core.md), [02 first integration](docs/phases/phase-02-first-integration.md), [03 adapters](docs/phases/phase-03-adapters.md), [04 multi-agent](docs/phases/phase-04-multi-agent.md), [05 ecosystem](docs/phases/phase-05-ecosystem.md). Each has a feasibility gate; phase numbers do not promise dates.

## Development environment
Build, test, benchmark and prepare releases for all five phases in [GitHub Codespaces on the personal Free tier](docs/plans/codespaces-free-tier.md). Use one 2-core space: 120 monthly core-hours means up to 60 active hours if the full quota is available; storage has a separate 15 GB-month limit. Set a 5-minute idle timeout as a fallback, explicitly stop the space between sessions, and stay within included usage. Codespaces is the development environment, not a runtime requirement.

## Risks and open questions
Hook coverage, cancellation of in-flight side effects, model compliance, prediction calibration on sparse data, concurrent accounting and clock skew are unresolved. A reserve prevents admission of optional work only when the adapter can enforce it; it cannot ensure final output. Validate target version/platform, overhead, privacy defaults, user demand, license choice and Python interoperability before committing to an API or deployment model. Use the [testing plan](docs/plans/testing-and-benchmarking.md) to decide whether the hypothesis merits further development.
