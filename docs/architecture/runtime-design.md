# Runtime design

Status: proposed interfaces, not actual SDK APIs.

`createRun(config, clock) -> RunHandle`; `observe(event) -> void`; `snapshot() -> TemporalSnapshot`; `decide(candidate, capabilities) -> Decision`; `reportOutcome(decisionId, outcome) -> void`; `finish(status) -> Summary`. A candidate includes type, optional/required classification supplied by trusted host, estimated duration range and operation identity. The core cannot infer that deleting data or retrying a payment is safe. Decisions include `allow`, `advise`, `defer`, `deny`, `request_cancel`, and evidence/reason; unsupported outcomes degrade to advice, never silently claim enforcement.

Lifecycle: initialize deadline and reserve; normalize start/end/failure/progress events; update distributions; before a supported boundary snapshot and propose policy; adapter enforces only configured actions; record actual outcome; transition to finalizing when work budget exhausted; report finished, incomplete, failed or canceled without invented success. Finalization must have a bounded mechanism offered by the host; if unavailable, state that reserve is advisory.

Policy modes: observe-only default, advisory, explicit opt-in enforce. Per-operation deadline is bounded by parent remaining time, reserve and host limits; do not assume a timeout cancels underlying work. Fail-open for instrumentation errors by default, emit local diagnostic; explicitly configured fail-closed only for a real synchronous gate, never override existing security controls. Define race ordering and idempotency for multiple callbacks.

Keep the decision path synchronous, bounded and free of I/O, serialization and exporter waits. Allocate run state on demand, limit active runs and outstanding operations, and use capped windows for optional diagnosis. At overflow, retain authoritative budget and lifecycle status, degrade prediction coverage explicitly, and refuse new run tracking if capacity is exhausted. Default to evaluating deadlines on incoming events; only an opt-in, supported host adapter should schedule a one-shot wake-up for proactive cancellation. See [resource design](../research/performance-tech-stack.md).

Capabilities: lifecycle coverage, pre-tool gate, pre-model gate, context injection, timeout, cancellation, subagent identity and completion, each `supported`, `unsupported` or `unknown`, with scope and version. Tests must prove claims. Detailed data contracts: [events](event-protocol.md), [time](time-and-budget-model.md), [prediction](prediction-and-stuck-detection.md).
