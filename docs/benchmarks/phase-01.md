# Phase 01 benchmark report

Raw measurements for the stack decision in
[ADR-02](../decisions/architecture-decisions.md). Environment: GitHub
Codespaces, 2-core Linux (`basicLinux32gb`, SouthEast Asia), Node v24.22.2,
Rust 1.100.1 (challenger build only), sequential runs in one process unless
noted. Harness: `bench/bench.mjs` (7 paired rounds per batch mode,
200,000-operation candidate stream, mulberry32 seed 42). A result below
measurement noise is reported as such, not as zero.

## Batch throughput (median µs/op over 7 rounds)

| Mode | µs/op | Note |
|---|---|---|
| A host-only arithmetic | 0.019 | No library involvement (baseline loop) |
| B disabled guard | 0.009 | Early-exit a disabled library would take |
| C TS `evaluateAdmission` | 0.031 | Pure rule, identical inputs as D |
| D Rust via Node-API | 0.145 | Same inputs; binding marshalling included |

Parity spot-check on the shared stream: **0 mismatches** (full 144-vector
parity also covered by `test/challenger.test.ts`).

## Full TypeScript run path

`createRun` + `observe(start)` + `decide` + `observe(end)` per operation:
**3.756 µs per triple** (≈1.25 µs/event), fake clock advancing 1 ms/op.

## Admission latency (per-call, includes timer overhead)

| Path | p50 | p95 | p99 |
|---|---|---|---|
| C TS pure | 0.14 µs | 0.25 µs | 0.32 µs |
| D Rust binding | 0.33 µs | 0.60 µs | 0.98 µs |

## Cold import (fresh processes, median of 9)

Library 4.6 ms / 45.9 MB RSS vs bare Node 0.5 ms / 42.7 MB (≈+4.1 ms,
≈+3.2 MB including module compile; not a steady-state measure).

## Idle (10 armed runs, no events, 3 s window)

0 library timer handles before/after (the core creates no timers, workers,
or I/O — `src/` contains no `setTimeout`/`setInterval`); process CPU
user 12.3 ms / system 3.1 ms over the window is same-process background
noise (GC/event loop from earlier modes), not attributable to the library
by construction. A paired idle A/B in fresh processes is the follow-up if
this ever becomes contested.

## Saturation and cleanup

Registry at cap 100: 101st `create` refused ✓; all slots freed on finish ✓;
RSS delta at cap 0.00 MB and retained after finish 0.00 MB at process-RSS
granularity (allocator already warm — below noise, reported as such).

## Gate assessment (provisional pilot targets from the testing plan)

- ≤5 µs CPU/event at 1,000 events/s: **met** (≈1.25 µs/event full path)
- ≤25 µs p99 added admission latency: **met** (0.32 µs TS)
- ≤2 MiB steady incremental RSS at 100 runs: **no measurable growth**
  (0.00 MB delta; below same-process noise floor — not proof of exact 0)
- No periodic wake-ups/workers/subprocesses/network in default path:
  **met by construction** (verified in source; 0 timer handles observed)
- Idle CPU indistinguishable: consistent with construction proof; paired
  fresh-process A/B deferred as follow-up (see limitations)

## Second-instance reproduction (2026-12-13)

Repeated on a second Codespaces instance of the same class
(`basicLinux32gb`, SouthEast Asia; host `codespaces-fac41a` vs
`codespaces-91205b`), sequentially, identical harness and fixture:

| Mode | Instance 1 | Instance 2 |
|---|---|---|
| A host-only | 0.019 µs/op | 0.021 µs/op |
| B disabled guard | 0.009 µs/op | 0.010 µs/op |
| C TS `evaluateAdmission` | 0.031 µs/op | 0.019 µs/op |
| D Rust binding | 0.145 µs/op | 0.145 µs/op |
| C full triple | 3.756 µs | 3.239 µs |
| TS admission p99 | 0.32 µs | 2.97 µs (single tail outlier, still ≪25 µs) |
| Rust admission p99 | 0.98 µs | 0.86 µs |
| Cold import (lib) | 4.6 ms | 5.5 ms |
| Saturation RSS delta at cap | 0.00 MB | 1.00 MB (retained 1.38 MB) |

Parity mismatches: 0 on both. The decision is unchanged: the Rust
binding's marshalling cost is stable across hosts and the TS path meets
every provisional target on both instances (saturation RSS now measured
at 1.00–1.38 MB on instance 2 vs 0.00 MB on instance 1 — same-process
noise around the ≤2 MiB target, reported as such).

Paired fresh-process idle A/B (`bench/idle-ab.mjs`, 5 alternating samples
per side, 3 s windows, 10 armed runs): incremental CPU +0.24 ms
(instance 1) and +0.27 ms (instance 2) per window ≈ 0.008% of one core —
indistinguishable from noise, consistent with zero library timers.

## Limitations

Single Codespaces VM class (two instances/hosts); sequential
same-process RSS/idle measures are noise-limited; non-Codespaces
platforms (macOS/Windows) not yet measured.

## Decision

The language-native TypeScript path meets the gates. The Rust challenger
is ≈5× slower per admission through the binding (0.145 vs 0.031 µs/op) —
marshalling dominates the trivial arithmetic — and shows no material
whole-host improvement. Per the selection rule, **TypeScript is the
default stack**; the Rust binding remains a benchmark artifact only.
