# Product requirements

## Problem and users
Developers operating existing agent loops need deadline-aware guidance and safe, transparent controls without adopting a new framework. Users want timely partial results, not arbitrary termination. No assumption is made that all agents expose internals.

## Requirements
- Define explicit run deadline, monotonic elapsed time and verification/finalization reserve; expose remaining work budget and unknown values honestly.
- Ingest available model, tool, retry, progress and child events via adapter contract. Flag missing coverage.
- Produce interval estimates only with supporting evidence and explain suspected stuck signals. Support cold start.
- Supply compact advisory guidance; optionally gate supported nonessential operations, bound timeouts and request cancellation, all opt-in and capability-scoped.
- Return truthful terminal status and record actual applied decisions; a partial run never becomes success by implication.
- Local-only defaults; no mandatory daemon, paid service, network, cloud, Docker, data export or provider. Require no periodic runtime work while idle, cap per-run and process-wide state, and benchmark incremental CPU, resident memory and tail latency against the same uninstrumented host. No raw content by default. See the [performance gate](testing-and-benchmarking.md).
- Parent/child deadlines and parallel effort accounting are later requirements, contingent on consistency design.

## Non-goals and acceptance
Not an agent framework, durable workflow engine, generic OS tracer, guaranteed deadline or safety/security enforcement mechanism. Core passes deterministic tests; first adapter demonstrates measured overhead and meaningful supported boundaries on a real pinned host. Benchmark reserve adherence, task outcomes, prediction calibration and false alerts against baselines. Numeric performance targets must be chosen after measurement; do not fabricate them. Stakeholders choose open-source license, maintenance and target hosts before publishing.
