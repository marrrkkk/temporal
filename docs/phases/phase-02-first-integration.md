# Phase 02 — first real integration

## Objectives and scope
Demonstrate real low-friction awareness and only the controls a single selected host actually supports. First compare Claude Code hooks, LangChain Python middleware and a TypeScript wrapper; choose one based on version-pinned experiments rather than presupposing cross-language compatibility.

## Prerequisites and deliverables
Phase 01 gate passed; host access and version available; adapter capability matrix, installation/removal guide, representative example and evidence of actual callbacks/controls. If the chosen host is Python, benchmark pure Python in-process and profile before considering a native extension; do not require Node. If the host requires a command hook, include process launch, parsing and state transfer in the [performance gate](../plans/testing-and-benchmarking.md).

## Ordered tasks
1. Spike at least two candidates for lifecycle coverage, pre-action gates, context injection, cancellations, subprocess persistence and failure behavior.
2. Document findings and select one; implement minimal event and snapshot mapping.
3. Demonstrate advisory guidance, and only if supported and explicitly enabled, a pre-action gate plus applied-outcome reporting.
4. Run real host integration tests and evaluate against timeout-only/no-runtime baselines.

## Acceptance and tests
Document exact host version, setup steps and capability limitations. Test successful, failed, timed-out and repeated operations; hook failure and race cases; expiration/reserve; no default sensitive content. Demonstrate at least one useful real agent workflow, with partial result reported honestly. Compare overhead and task outcomes, not just deadline adherence.

## Risks and exit
Host hook semantics may change; a denied new action does not stop in-flight work. Exit only after real-world seam and privacy tests pass and measured setup burden is acceptable; otherwise replace candidate or remain advisory.
