# Architecture decision record

Research snapshot 2026-12-13. These are provisional recommendations, not implemented or irrevocable decisions. Review after the indicated gate.

| ID | Proposal and alternatives | Rationale / consequence | Revisit |
|---|---|---|---|
| ADR-01 | Framework-independent core + adapters, rather than a new agent framework | Leverages existing hosts but exposes only their actual boundaries. | Phase 02 integration spike |
| ADR-02 | Embed in existing host. Compare TypeScript/Node reference with Rust through Node-API before selecting the Node default. Benchmark pure Python first for Python hosts. | Eliminates a required service and second interpreter. Compare actual host overhead including bindings, not language-only speed; native shipping requires material benefit and a tested binary matrix. See [stack research](../research/performance-tech-stack.md). | Phase 01 stack gate; Python on host selection |
| ADR-03 | Monotonic elapsed time plus UTC presentation, separate parallel effort quota | Resists wall jumps; process/reboot and distributed clock limits must be explicit. | Phase 01 clock tests and 04 concurrency tests |
| ADR-04 | Observe/advice default; enforcement opt-in at real supported gates | Avoids inventing power of telemetry, MCP or prompts; host permissions remain authoritative. | Every adapter release |
| ADR-05 | Finalization reserve is a policy constraint, not a guarantee | Prevents optional admission only where controllable; host must provide final output pathway. | Phase 02 experiments |
| ADR-06 | Optional OTel mapping and small internal event model, not a new public protocol | Reuses conventions while tolerating GenAI schema churn; custom budget semantics remain private. | Phase 05 standards review |
| ADR-07 | No mandatory cloud, daemon, Docker, data export or native extensions | Local-first and deployable; cross-process coordination remains unsolved. | Demonstrated multi-process demand |
| ADR-08 | Unknown-first calibrated estimates and explainable suspected-stuck signals | Avoids false certainty; sparse data may make predictions unhelpful. | Benchmark gate |

Open decisions: license, package names, target runtime versions, first adapter, Python architecture, persistence retention, default reserve and benchmark thresholds. Decisions must cite experiments and record change history when resolved.
