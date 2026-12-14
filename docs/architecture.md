# Architecture

`temporal` is an in-process temporal-intelligence runtime for AI agents: deadline/reserve budgets, honest unknown-first estimates, explainable stuck signals, and opt-in admission gates. Zero runtime dependencies, no daemon, no network, no model calls. It is not an agent framework and cannot control agents that do not route calls through it. This document describes the implemented TypeScript library (`src/`, `adapters/wrap.ts`); every claim maps to a header comment, type, or constant in those files.

## 1. Layering and dependency direction

Dependencies point inward: adapters call the core; the core never imports adapters, provider SDKs, exporters, or persistence. Clocks are injected behind the narrow `Clock` interface. Host payloads are mapped to the normalized event at the adapter boundary.

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `src/types.ts` | Public contracts: `RunConfig`, `TemporalEvent`, `Coverage`, estimates, `Decision`, `RunHandle`, `DEFAULT_CAPABILITIES` (all `unknown`) | â€” |
| `src/clock.ts` | `Clock` interface (`nowWallMs`, `nowMonoMs`); `systemClock()` (`Date.now`/`performance.now`); deterministic `FakeClock` for tests | â€” |
| `src/policy.ts` | Pure `evaluateAdmission` rule (was mirrored by a benchmark-only Rust challenger, since removed) | `types` (type only) |
| `src/estimate.ts` | `DurationSamples` (bounded ring), `DurationEstimator` (per-class caps) | `types` (type only) |
| `src/events.ts` | `EventTracker`: bounded intake, dedupe, sequencing, open ops, samples, milestone state, coverage, stuck signals | `estimate`, `types` |
| `src/run.ts` | `TemporalRun`/`createRun`: clock anchoring, budget math, snapshots, `decide`, `finish` | `events`, `policy`, `clock`, `types` |
| `src/registry.ts` | `createRunRegistry`: process-wide bound on concurrently tracked runs | `run`, `clock`, `types` |
| `src/coordinator.ts` | `BudgetCoordinator`: parent/child deadlines, effort reservations, leases | `clock` (type only) |
| `src/index.ts` | Small public entry point; re-exports only | all of `src/` |
| `adapters/wrap.ts` | `withTemporalRun`, `wrapOperation`, `TemporalDeniedError` (published as `./wrapper`) | `src/index.ts` only |
| `examples/*.ts` | `fake-host.ts`, `wrapper-example.ts` demos; not runtime code | core / adapter |

Grep-verifiable: `src/` has no `node:` imports, no `setTimeout`/`setInterval`, no `fetch`, filesystem, HTTP, or `process.env` use. The wrapper gates only async operations routed through `wrapOperation`; removal is deleting those calls â€” nothing is installed globally.

## 2. Clock domains

- **Monotonic is the budget clock.** `elapsedMs`, `remainingMs`, operation durations, milestone intervals, leases, and stuck timing are all derived from `nowMonoMs()` only.
- **Wall (UTC) is presentation only, translated once.** A `deadlineUtcMs` config is converted at construction: `totalMs = max(0, deadlineUtcMs - wall0)`, then anchored as `monoDeadline = mono0 + totalMs`. Wall time is never consulted again for budget math. For a relative `totalBudgetMs`, `deadlineUtcMs = wall0 + totalMs` is stored purely for display.
- **Wall-jump detection:** each `observe`/`snapshot`/`decide`/`finish` compares wall and monotonic deltas since the previous check; divergence `|wallDelta - monoDelta| > 1000 ms` increments `wallJumpCount` (exposed on snapshots). Budgets are unaffected â€” NTP corrections cannot extend or shrink a run.
- **Reboot/new process:** monotonic origins are per-process (`performance.now`) and no state is persisted, so a fresh process invalidates old mono values; callers create a new run/coordinator anchored at the new origin. Nothing attempts cross-restart budget continuity.

## 3. Budget math

Anchored once per run at `monoStartMs`; deadline = `monoStartMs + totalMs` (`totalBudgetMs`, or the once-translated UTC deadline). Exactly one of the two is required; `reserveMs` must be finite, `>= 0`, and `<= totalMs` (clamped to `totalMs` for an already-expired zero-length budget).

- `remainingMs = max(0, monoDeadline - nowMono)`
- `workAllowanceMs = max(0, remainingMs - reserveMs)` â€” the reserve protects finalization; optional work is admitted against the allowance, not the raw remainder. Phase is `finalizing` when the allowance reaches 0.
- `reserveUsedMs` (at `finish`) `= min(reserveMs, max(0, elapsedMs - (totalMs - reserveMs)))` â€” time actually spent past the work deadline, hard-capped at the reserve.
- **Retries share the one deadline.** An `attempt` field is carried on events/candidates but never resets the anchor or grants a new budget; coordinator spawns are idempotent per `operationId` (below).
- **Parent/child (`BudgetCoordinator`):** a child's deadline (`now + durationMs`) must not exceed the parent *work* deadline (`monoStart + totalBudgetMs - reserveMs`); violations throw `RangeError`. Parallel children share one wall-clock horizon â€” durations are never summed as elapsed time. Aggregate effort (agent-seconds, `effortMs`) is a separate idempotent reservation quota: committed = active reservations + effort actually released; over-quota spawns are refused. Lease expiry (checked only when the host calls `expireLeases()` â€” no timers) orphans the child visibly and reclaims its reservation without claiming the child stopped. This is a local cooperating harness; no distributed hard quota is claimed.

## 4. Event protocol

`TemporalEvent` (`schemaVersion`, `eventId`, `runId`, `kind`, `source`, optional `sequence`, `operationId`, `operationClass`, `status`, `attempt`, `milestone`, `signature`, â€¦). Validation: `schemaVersion` must match `0.x` (`/^0\.\d+$/` â€” the 0.x schema family); `eventId`/`runId`/`kind`/`source` must be non-empty strings of at most 256 chars; `runId` must match the run. Known kinds: `run|model|tool|child` `.start`/`.end`, `progress`, `handoff`, `budget.changed`, `cancel.requested`, `cancel.acknowledged`.

- **Privacy:** extra fields are ignored and never stored â€” raw prompts, tool arguments/results, and secrets must not enter the core. `signature` is a host-supplied minimal local fingerprint (already normalized).
- **Dedupe:** key is `source + eventId` in a bounded FIFO window (`dedupeWindow`, default 4096); repeats count as `duplicateEvents`.
- **Per-source sequence:** `sequence > last + 1` adds the gap size to `sequenceGaps`; `sequence <= last` counts `lateEvents`. No reordering â€” counters only.
- **Unknown kinds are tolerated:** counted (`unknownKinds`), never throw, no state effect beyond dedupe/sequence accounting.
- **Lifecycle anomalies counted, not fatal:** end-without-start (`missingStarts`, no duration sample), duplicate start (`duplicateStarts`, original kept), invalid events (`invalidEvents`), events arriving after finish (`lateEvents`).
- Open operations are capped (`maxOpenOperations`, default 1024); starts past the cap count `overflowEvents` and are not tracked. All anomalies surface in the snapshot/summary `coverage` counters.

## 5. Policy and admission

Modes: `observe` (default), `advise`, `enforce`. Capabilities (`gateNewWork`, `cancelRunning`, `injectContext`, `timeout`) are declared per host as `supported|unsupported|unknown`; unknown is not supported.

- Enforcement requires **both** opt-in `enforce` mode **and** a supported gate: `enforceable = mode === 'enforce' && gateNewWork === 'supported'`. Everything else degrades to advice and says so (`enforceable: false`, reason `degraded_capability_missing` when enforce was requested without a gate, else `over_work_allowance_advisory`).
- Enforceable optional work: expired â†’ `deny`; expected > `remainingMs` â†’ `deny`; expected > `workAllowanceMs` â†’ `defer`; otherwise `allow`.
- **Required** verification/finalization work is always allowed (`required_operation`) and may spend the reserve; the reserve blocks optional admission only and never guarantees final output.
- **Unknown expectation never denies:** with no host `expectedMs` and no known empirical estimate, the decision is `advise` / `insufficient_evidence`, non-enforceable. When the host omits `expectedMs`, `decide` falls back to the class p90 if known.
- Decisions carry evidence (`remainingMs`, `workAllowanceMs`, `expectedMs`, `estimateState`) and a `decisionId`; the host reports the real outcome via `reportOutcome` (`applied|ignored|failed`). Decision records are bounded (4096, FIFO). Cancellation is only a snapshot recommendation (`cancelRecommended`) unless the host guarantees more; running side effects are never claimed rolled back.

## 6. Estimation (unknown-first)

- `DurationSamples`: fixed-capacity ring buffer (`Float64Array`, `samplesPerClass` default 256); overwrite-oldest wraps the head.
- `DurationEstimator`: per-class rings capped at `maxClasses` (default 64); classes beyond the cap are refused and counted (`overflowAdds`, folded into `overflowEvents`). Operation class comes from `operationClass`, else the kind prefix before `.`; a sample is recorded only on a matched startâ†’end pair, clamped at `>= 0` ms.
- Quantiles are linear-interpolated over a sorted copy, computed at snapshot/estimate time only â€” never on the hot decision path beyond the p90 fallback read.
- **Unknown below threshold:** fewer than `minEstimateSamples` (default 5) completed samples â†’ `{state:'unknown', reason:'insufficient_samples'}`. Known estimates report `p50Ms`/`p90Ms` with the sample count.
- **Run ETA:** requires a trusted `totalMilestones` plan (else `unknown/no_plan`; zero completed â†’ `no_progress`; too few inter-milestone samples â†’ `insufficient_samples`). Inter-milestone durations are sampled from `progress` events with a new `milestone` (duplicates ignored); the known ETA is an interval: remaining milestones Ã- p50 (low) to Ã- p90 (high), with `basisSamples` disclosed.

## 7. Stuck signals

Reported as `suspected` with evidence, never categorical failures; at most 3 signals, evaluated at snapshot/finish time.

| Signal | Fires when |
| --- | --- |
| `repeated_error` | Same `operationClass\|signature` error-end count reaches `stuckRepeatThreshold` (default 5) |
| `long_running_operation` | An open operation's elapsed mono time exceeds `p90 * 3` for its (known) class |
| `no_progress` | Only if `stuckNoProgressMs` is configured, run not finished, and time since last milestone (run start if none) exceeds it |

## 8. Bounded state; no timers, no I/O on the decision path

Every retained structure has a hard cap (defaults): dedupe window 4096; open operations 1024; samples 256/class across 64 classes; decision records 4096; error-signature keys 4096; stuck signals 3; registry `maxActiveRuns` (caller-supplied, required). The decision path (`decide` â†’ clock reads + arithmetic + pure `evaluateAdmission`) does no I/O, starts no timers, and polls nothing; expiry (`expireLeases`) and stuck evaluation happen only when the host calls in. No persistence, serialization, or allocation-heavy work per event beyond the bounded bookkeeping above.

## 9. Performance evidence (summary)

Recorded 2026-12-13 on two GitHub Codespaces instances (2-core free tier). The benchmark harness and Rust Node-API challenger used for these measurements were dev-only artifacts (never shipped) and have been removed from the repo; the numbers below are the recorded results.

| Metric | Instance 1 | Instance 2 |
| --- | --- | --- |
| TS pure admission | 0.031 Âµs/op | 0.019 Âµs/op |
| Rust binding (full binding path) | 0.145 Âµs/op | 0.145 Âµs/op |
| Full path (start + decide + end) | 3.76 Âµs | 3.24 Âµs |
| p99 admission latency | â‰¤ 2.97 Âµs | â‰¤ 2.97 Âµs |
| Idle overhead per 3 s | +0.24 ms | +0.27 ms |
| Cold import | ~4.6â€“5.5 ms (both) | |
| Saturation retained RSS | â‰¤ 1.38 MB (both) | |

## 10. Failure semantics

- **Fail-open observation:** malformed/untrusted events never throw out of `observe`; they are counted (`invalidEvents`) and dropped. Programming errors at the API boundary (invalid config/candidate values) do throw `RangeError`/`TypeError` â€” validation is not silently swallowed there.
- **Idempotent finish:** `finish(status)` computes the summary once; repeat calls return the cached summary unchanged (so a workflow that finishes `incomplete` itself is never upgraded to `completed` by `withTemporalRun`). Finishing frees the registry slot exactly once.
- **Capacity refusal, never unbounded growth:** the registry throws `RangeError` at `maxActiveRuns`; estimator class caps and open-operation caps refuse and count; dedupe/decision windows evict FIFO-oldest.
- **Wrapper:** an enforceable `deny`/`defer` throws `TemporalDeniedError` before the wrapped function runs; a function error is observed as `tool.end` with `status:'error'` and rethrown, never swallowed. `withTemporalRun` finishes `completed` on return, `failed` on throw.
- **Coordinator:** over-deadline or over-effort spawns throw `RangeError`; `releaseChild` on unknown/released/orphaned children returns `false`; expired leases orphan visibly and reclaim effort.

## Limits

The reserve protects time; it does not guarantee final output. Estimates stay `unknown` until evidenced. Stuck signals are hypotheses with evidence. Nothing here stops, cancels, or rolls back host work that bypasses the wrapper â€” enforcement exists only where a host declares a supported gate and honors the decision.
