# System architecture

Status: core implemented (Phase 01, TypeScript default per ADR-02); adapters in progress. [Evidence and alternatives](../research/integration-ecosystem.md); [decisions](../decisions/architecture-decisions.md).

```text
host agent -> native hooks / middleware / caller-owned wrappers
                       | capability declaration + normalized observations
                       v
       core: clock -> budget state -> predictor -> detector -> policy
                       |                               |
                       +-> snapshot/advice             +-> proposed action
                                                        |
                          adapter applies only supported gate/cancel
```

Core knows nothing about provider SDKs. It accepts events and explicit progress, calculates time/budget snapshots, predicts only when evidence exists, flags likely stalls, and produces explainable recommendations. Adapter maps native lifecycle, provides capabilities, applies an approved policy at supported boundaries and returns actual outcome. A control result records requested versus applied action. A host may explicitly request a snapshot or guidance; MCP/skills can expose that lower-fidelity mode later. An optional local store, OTel exporter or coordinator is replaceable and not on the mandatory path.

Embed the core in the existing host whenever supported. Phase 01 compares a TypeScript/Node reference and a standard-library Rust challenger through Node-API on the same workload and host; build no production binding until the [performance gate](../plans/testing-and-benchmarking.md) justifies it. For Python, compare in-process pure Python with a native extension if needed, using shared fixtures; do not require a second interpreter. No daemon, exporter, background scheduler or custom public protocol in the default core. See [tech-stack research](../research/performance-tech-stack.md) for alternatives and evidence.

Guarantees are scoped: monotonic budget calculation inside one process; admission decisions only at intercepted boundaries; cancellation requests are best effort unless a host documents stronger guarantees. Neither final output nor stopping a remote side effect is guaranteed.
