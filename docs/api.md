# API reference — @mark1312/temporal

Entry points: `@mark1312/temporal` (core) and
`@mark1312/temporal/wrapper`. All durations are milliseconds unless
suffixed otherwise. Types below mirror `src/types.ts`; see it for the
authoritative contracts.

## Clock

```ts
interface Clock { nowWallMs(): number; nowMonoMs(): number }
systemClock(): Clock                     // Date.now + performance.now
class FakeClock implements Clock         // deterministic tests/replay
  constructor(wallMs = 0, monoMs = 0)
  advance(ms: number): void              // both clocks; throws if < 0 or non-finite
  jumpWall(deltaMs: number): void        // wall only
```

Wall time is presentation-only (deadline translation/display);
monotonic time drives all budget math. Wall jumps are detected by
divergence from monotonic progress and counted (`wallJumpCount`) —
they never extend a budget.

## Runs

```ts
createRun(config: RunConfig, clock: Clock): TemporalRun
interface RunConfig {
  runId: string;                       // required, ≤128 chars
  totalBudgetMs?: number;              // exactly one of …
  deadlineUtcMs?: number;              // … these two (absolute UTC, translated once)
  reserveMs?: number;                  // default 0; must be ≤ total
  mode?: 'observe' | 'advise' | 'enforce'; // default 'observe'
  limits?: Partial<RunLimits>;         // maxOpenOperations 1024, dedupeWindow 4096,
                                       // samplesPerClass 256, maxClasses 64
  minEstimateSamples?: number;         // default 5
  totalMilestones?: number;            // enables ETA + milestone tracking
  stuckNoProgressMs?: number;          // arms the no-progress signal only if set
  stuckRepeatThreshold?: number;       // default 5
  parentRunId?: string;
}
```

`TemporalRun` (aka `RunHandle`):

- `observe(event)` — ingest a normalized event (schema `0.x` only;
  unknown kinds tolerated+counted; duplicates deduped by
  source+eventId; never throws on malformed input). Extra fields are
  ignored and never stored.
- `snapshot(): TemporalSnapshot` — `elapsedMs`, `remainingMs`,
  `workAllowanceMs` (both never negative), `reserveMs`,
  `deadlineUtcMs`, `expired`, `cancelRecommended`, `phase`
  (`working|finalizing|finished`), `estimate`, `stuck {suspected,
  signals}`, `coverage` counters, `wallJumpCount`.
- `estimateFor(operationClass): OperationEstimate` — `unknown` +
  reason below `minEstimateSamples`, else p50/p90 from samples.
- `decide(candidate, capabilities?): Decision` — candidate:
  `{ operationId, operationClass?, classification: 'optional'|'required',
  expectedMs?, attempt? }`. Expected duration falls back to the class
  p90; unknown evidence can downgrade to advice but never justify denial.
- `reportOutcome(decisionId, 'applied'|'ignored'|'failed'): boolean`
  — false for unknown/duplicate reports (idempotent).
- `finish(status): RunSummary` — `completed|incomplete|failed|
  cancelled`, idempotent; a second call cannot rewrite the first.
  Summary carries `reserveUsedMs`, coverage, decision counts
  (proposed/applied/enforceable), `stuckSuspected`, `estimateState`.

Registry (process-wide bound):

```ts
createRunRegistry(clock, maxActiveRuns): RunRegistry  // create() throws RangeError at capacity
```

## Pure policy (shared with the Rust challenger / benchmarks)

```ts
evaluateAdmission(input: {
  remainingMs, workAllowanceMs, expired,
  classification, expectedMs: number | null, mode, gateSupported,
}): { action: 'allow'|'advise'|'defer'|'deny', enforceable: boolean, reason: string }
```

Rules: required ⇒ allow; unknown expectation ⇒ advise; non-enforce or
no gate ⇒ allow/advise (never claimed enforcement); enforce+gate ⇒
deny when expired or over remaining, defer when over work allowance.

## Estimation primitives

```ts
class DurationSamples { constructor(capacity); add(ms); count; quantile(q) }
class DurationEstimator {
  constructor(capacityPerClass, maxClasses, minSamples);
  add(operationClass, ms); estimate(operationClass): OperationEstimate;
  overflowAdds: number; // classes refused at cap (also folded into run coverage)
}
```

## Multi-agent coordinator

```ts
new BudgetCoordinator({ parentRunId, totalBudgetMs, reserveMs?, effortBudgetMs?, leaseMs?, clock })
spawnChild({ childRunId, operationId, durationMs, effortMs? }): ChildAllocation
  // throws if child deadline exceeds parent work deadline, or effort quota would double-spend;
  // idempotent by operationId (replay returns original allocation, idempotentReplay: true)
releaseChild(childRunId, actualEffortMs?): boolean
expireLeases(): string[]        // orphans expired children, reclaims effort — never claims they stopped
snapshot(): CoordinatorSnapshot // remaining/allowance, children counts, effort reserved/used/available
```

## Wrapper (`@mark1312/temporal/wrapper`)

```ts
withTemporalRun(config, clock, capabilities, fn): Promise<{ result, summary }>
  // finish('completed') on return, finish('failed') + rethrow on throw;
  // a run finished inside fn keeps its recorded status (idempotent finish)
wrapOperation(run, capabilities, options, fn): Promise<T>
  // decide → (deny/defer: report applied, throw TemporalDeniedError, fn never runs)
  //        → observe start → fn → observe end (ok/error) → optional milestone
class TemporalDeniedError extends Error { decision: Decision }
```

## Capabilities

Adapters declare what they can actually do —
`{ gateNewWork, cancelRunning, injectContext, timeout }`, each
`'supported' | 'unsupported' | 'unknown'`. Unknown is never treated as
supported. Enforcement requires `mode: 'enforce'` **and**
`gateNewWork: 'supported'`; anything else degrades to advice with the
reason recorded.
