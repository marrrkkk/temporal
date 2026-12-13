# Phase 01 — core feasibility

## Objective and scope
Evaluate the smallest practical framework-independent in-process core against a fake host, not a production integration. Compare a TypeScript/Node reference and a Rust challenger through a benchmark-only Node-API binding; do not choose by language reputation. No daemon, MCP, shipping Python port or distributed coordinator.

## Prerequisites and deliverables
Agree license, exact toolchains, API boundaries and phase scope. Deliver a clock abstraction, deadline/reserve arithmetic, minimal normalized events, snapshots with unknown estimates, opt-in policy decisions, shared fixtures and a fake-host benchmark report. A simple duration baseline may use bounded in-memory samples; do not claim predictive value before validation.

## Ordered tasks
1. Freeze the replay fixture and build a matched host-only baseline. Establish how to measure cold start, incremental CPU/RSS, admission tails and idle wake-ups. Agree pilot and promotion criteria in the [performance gate](../plans/testing-and-benchmarking.md).
2. Build the TypeScript reference with an injected clock, immutable run config and fixed state limits. Implement run transitions, reserve arithmetic and explicit host-owned gates; keep the core synchronous and idle by default.
3. Build the narrow equivalent Rust challenger and minimal binding without expanding product scope. Check shared-fixture parity; isolate binding cost and compare real same-host paths, not just raw language loops.
4. Report raw measurements and confidence intervals, characterize overhead sources, and record the default stack decision in [ADR-02](../decisions/architecture-decisions.md). If neither passes, simplify and repeat; no fallback to a mandatory daemon.

## Acceptance and tests
Test clock jumps, suspension, expiry, reserve boundaries, missing/out-of-order events, cancellation and saturation. Assert budgets stay nonnegative, retries share a deadline, and snapshots distinguish unknown, advisory and applied decisions. Require parity, no default I/O, bounded state, no periodic wake-ups when unarmed, and published benchmark conditions and results. Apply the same-host performance gate instead of asserting near-zero overhead.

## Risks and exit
A fake host cannot establish real adapter coverage or cost; Phase 02 re-runs the relevant benchmarks with the selected host and boundary. Exit only when correctness/privacy pass and the performance gate produces a defensible stack decision; otherwise revise before Phase 02. See the [tech-stack research](../research/performance-tech-stack.md).
