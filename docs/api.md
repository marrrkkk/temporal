# `@mark1312/temporal` API reference

Entry points: `@mark1312/temporal` (core) and `@mark1312/temporal/wrapper` (§9).
All durations/deadlines are **milliseconds** (`*Ms`); monotonic drives budgets, wall is presentation only. Invalid config throws `RangeError` unless noted; invalid `decide()` candidate throws `TypeError`/`RangeError`.

## 1. Clock

```ts
interface Clock { nowWallMs(): number; nowMonoMs(): number }
systemClock(): Clock                      // Date.now() / performance.now()
class FakeClock implements Clock {
  constructor(wallMs = 0, monoMs = 0)      // RangeError if either non-finite
  nowWallMs(): number; nowMonoMs(): number
  advance(ms: number): void               // finite >= 0; moves both clocks
  jumpWall(deltaMs: number): void         // finite; wall only, budgets unaffected
}
```

## 2. Capabilities

```ts
type CapabilityState = 'supported' | 'unsupported' | 'unknown'
interface Capabilities {
  gateNewWork: CapabilityState; cancelRunning: CapabilityState
  injectContext: CapabilityState; timeout: CapabilityState
}
DEFAULT_CAPABILITIES: Capabilities        // every field 'unknown' (not supported)
```

A gate counts as supported only when `gateNewWork === 'supported'`.

## 3. `createRun` / `RunConfig`

```ts
createRun(config: RunConfig, clock: Clock): TemporalRun
new TemporalRun(config: RunConfig, clock: Clock)   // same validation
```

| Field | Required / default | Rule |
|---|---|---|
| `runId: string` | required | non-empty, ≤128 chars |
| `totalBudgetMs: number` | exactly one of itself / `deadlineUtcMs` | finite, > 0; monotonic duration |
| `deadlineUtcMs: number` | exactly one (see above) | finite; translated to a monotonic duration once at start |
| `reserveMs: number` | `0` | finite, ≥ 0, ≤ total budget (when total > 0) |
| `mode: PolicyMode` | `'observe'` | `'observe' \| 'advise' \| 'enforce'` |
| `limits: Partial<RunLimits>` | see below | each a positive integer |
| `minEstimateSamples: number` | `5` | positive integer |
| `totalMilestones: number` | unset | positive integer; required for a remaining-work ETA |
| `stuckNoProgressMs: number` | unset (signal off) | finite, > 0 when set |
| `stuckRepeatThreshold: number` | `5` | positive integer |
| `parentRunId: string` | unset | accepted on the config type |

`RunLimits` defaults: `maxOpenOperations: 1024`, `dedupeWindow: 4096`,
`samplesPerClass: 256`, `maxClasses: 64`.

## 4. `TemporalRun` (`RunHandle`)

Read-only `runId`. Methods:

| Method | Returns / behaviour |
|---|---|
| `observe(event: TemporalEvent): void` | records event; after `finish`, counts `lateEvents` only |
| `snapshot(): TemporalSnapshot` | §5 |
| `estimateFor(operationClass: string): OperationEstimate` | §8 shape |
| `decide(candidate: Candidate, capabilities?: Capabilities): Decision` | §6; default `DEFAULT_CAPABILITIES` |
| `reportOutcome(decisionId: string, outcome: DecisionOutcome): boolean` | `true` once per known decision; `false` if unknown/already reported |
| `finish(status: RunStatus): RunSummary` | **idempotent**: later calls return the first summary unchanged; invalid status → `RangeError` |

`RunStatus = 'completed' | 'incomplete' | 'failed' | 'cancelled'`,
`DecisionOutcome = 'applied' | 'ignored' | 'failed'` (only `'applied'` increments the applied count).

`TemporalEvent` fields: `schemaVersion`, `eventId`, `runId`, `kind`, `source`
(required by the type), plus optional `sequence`, `operationId`, `parentRunId`,
`operationClass`, `status` (`'ok'|'error'|'timeout'|'cancelled'`), `attempt`,
`milestone`, `signature`, `elapsedNs`, `wallTimeUtcMs`. Extra fields are ignored
and never stored.

### 5. Snapshot, summary, decision, candidate

`TemporalSnapshot`: `runId`, `phase` (`'working'|'finalizing'|'finished'`; `finalizing` when `workAllowanceMs <= 0` and unfinished), `status` (`RunStatus | null`), `elapsedMs`, `remainingMs`, `workAllowanceMs` (= `max(0, remainingMs - reserveMs)`), `reserveMs`, `deadlineUtcMs: number | null` (original, or projected `wall0 + total` for relative budgets), `expired` (`remainingMs <= 0`), `cancelRecommended` (expired and unfinished), `wallJumpCount` (wall/mono divergence > 1000 ms), `estimate`, `stuck: {suspected, signals}`, `coverage`.

- `RunEstimate`: `{state:'unknown', reason:'no_plan'|'insufficient_samples'|'no_progress'}` or `{state:'known', remainingMsLow, remainingMsHigh, basisSamples, completedMilestones, totalMilestones}`.
- `StuckSignal`: `{kind:'repeated_error'|'long_running_operation'|'no_progress', evidence}`.
- `Coverage`: `eventsAccepted`, `duplicateEvents`, `invalidEvents`, `unknownKinds`, `missingStarts`, `duplicateStarts`, `sequenceGaps`, `lateEvents`, `openOperations`, `overflowEvents`.

`RunSummary`: `runId`, `status`, `elapsedMs`, `remainingMs`, `reserveUsedMs`, `deadlineUtcMs: number | null`, `expiredAtFinish`, `coverage`, `decisions: {proposed, applied, enforceable}`, `stuckSuspected`, `estimateState: 'known' | 'unknown'`.

### 6. `decide()` — candidate and decision

```ts
interface Candidate {
  operationId: string                 // non-empty, else TypeError
  operationClass?: string
  classification: 'optional' | 'required'   // else TypeError
  expectedMs?: number                 // finite >= 0, else RangeError
  attempt?: number
}
interface Decision {
  decisionId: string                  // `${runId}#<seq>`
  action: 'allow'|'advise'|'defer'|'deny'|'request_cancel'
  enforceable: boolean                // true only in opt-in enforce + supported gate
  applied: boolean                    // false at proposal time
  reason: string
  evidence: { remainingMs, workAllowanceMs, expectedMs: number | null,
              estimateState: 'known' | 'unknown' }
}
```

`expectedMs` falls back to the class empirical p90 when known; after `finish`, `decide` returns `{action:'advise', reason:'run_finished'}`.

## 7. `evaluateAdmission` (pure policy)

```ts
evaluateAdmission(input: AdmissionInput): AdmissionResult
// AdmissionInput: {remainingMs, workAllowanceMs, expired, classification,
//   expectedMs: number | null, mode: PolicyMode, gateSupported: boolean}
// AdmissionResult: {action: 'allow'|'advise'|'defer'|'deny', enforceable, reason}
```

Rules, in order (`enforceable = mode === 'enforce' && gateSupported`):

| Condition | `action` | `enforceable` | `reason` |
|---|---|---|---|
| `classification === 'required'` | `allow` | as computed | `required_operation` |
| `expectedMs === null` | `advise` | `false` | `insufficient_evidence` |
| not enforceable, `expectedMs <= workAllowanceMs && !expired` | `allow` | `false` | `within_work_allowance` |
| not enforceable, otherwise | `advise` | `false` | `degraded_capability_missing` (mode `enforce`) else `over_work_allowance_advisory` |
| enforceable, `expired` | `deny` | `true` | `expired` |
| enforceable, `expectedMs > remainingMs` | `deny` | `true` | `exceeds_remaining` |
| enforceable, `expectedMs > workAllowanceMs` | `defer` | `true` | `exceeds_work_allowance` |
| enforceable, otherwise | `allow` | `true` | `within_work_allowance` |

## 8. Registry, estimator, coordinator

**Registry**
```ts
createRunRegistry(clock: Clock, maxActiveRuns: number): RunRegistry  // positive int, else RangeError
interface RunRegistry {
  create(config: RunConfig): RunHandle   // RangeError 'run capacity exhausted' at capacity
  activeCount(): number                  // a finished run frees its slot exactly once
}
```

**`DurationSamples` / `DurationEstimator`**
```ts
class DurationSamples {
  constructor(capacity: number)
  add(ms: number): void                  // ring buffer, overwrites oldest
  readonly count: number; readonly capacity: number
  quantile(q: number): number | null     // linear-interpolated; null when empty
}
class DurationEstimator {
  constructor(capacityPerClass: number, maxClasses: number, minSamples: number)
  add(operationClass: string, ms: number): void   // ms clamped to >= 0; beyond maxClasses refused
  samplesFor(operationClass: string): DurationSamples | undefined
  estimate(operationClass: string):
    | {state:'unknown', reason:'insufficient_samples', samples: number}
    | {state:'known', operationClass: string, samples: number, p50Ms: number, p90Ms: number}
  overflowAdds: number  // refused-class adds, folded into coverage.overflowEvents in snapshot/summary
}
```

**`BudgetCoordinator`**
```ts
new BudgetCoordinator(config: CoordinatorConfig)
// {parentRunId (non-empty), totalBudgetMs (finite > 0), reserveMs? (default 0,
//  within [0, totalBudgetMs]), effortBudgetMs? (finite > 0), leaseMs? (finite > 0;
//  default: each child's duration), clock (required)} — invalid: RangeError
spawnChild(request: SpawnChildRequest): ChildAllocation
releaseChild(childRunId: string, actualEffortMs?: number): boolean
expireLeases(): string[]
snapshot(): CoordinatorSnapshot
```

- `SpawnChildRequest`: `{childRunId, operationId, durationMs (finite > 0), effortMs?}`.
  A repeated `operationId` returns the original allocation with
  `idempotentReplay: true` (checked after ID validation, before the rest).
- `ChildAllocation`: `{childRunId, operationId, deadlineMonoMs, durationMs,
  effortReservationMs, leaseExpiresMonoMs, idempotentReplay}`.
- `spawnChild` `RangeError`s: non-finite/≤0 `durationMs`; child deadline beyond
  the parent **work** deadline (`total - reserve`); duplicate `childRunId`;
  invalid `effortMs` or effort budget exhausted (only when `effortBudgetMs` set;
  `effortMs` defaults to 0). Parallel children share one wall-clock horizon.
- `releaseChild`: `false` for unknown/completed/orphaned; on an active child,
  marks it completed, adds `actualEffortMs` (default: the reservation) to used
  effort, returns `true`; invalid `actualEffortMs` → `RangeError`.
- `expireLeases`: active children past their lease become `orphaned`, their
  reservation is reclaimed, IDs returned. Expiry never claims the child stopped.
- `CoordinatorSnapshot`: `{parentRunId, elapsedMs, remainingMs, workAllowanceMs,
  children: {active, completed, orphaned}, effort: {budgetMs: number | null,
  reservedMs, usedMs, availableMs: number | null}}`.

## 9. Wrapper (`@mark1312/temporal/wrapper`)

```ts
type WrapCapabilities = Capabilities
class TemporalDeniedError extends Error { readonly decision: Decision } // thrown on deny/defer
withTemporalRun<T>(config: RunConfig, clock: Clock, capabilities: WrapCapabilities,
  fn: (run: RunHandle) => Promise<T>): Promise<{result: T; summary: RunSummary}>
wrapOperation<T>(run: RunHandle, capabilities: WrapCapabilities,
  options: WrapOperationOptions, fn: () => Promise<T>): Promise<T>
// WrapOperationOptions: {operationId, operationClass? (default 'tool'),
//   classification? (default 'optional'), expectedMs?, milestoneOnSuccess?}
```

- `withTemporalRun`: finishes `'completed'` on return, `'failed'` on throw (the
  error propagates). If `fn` finishes the run itself, that status is kept
  (`finish` is idempotent).
- `wrapOperation`: calls `decide` first; on `deny`/`defer` it reports the outcome
  `'applied'` and throws `TemporalDeniedError` without running `fn`. Otherwise it
  observes `tool.start`, then `tool.end` with `status:'ok'` (plus a `progress`
  event for `milestoneOnSuccess`) or `status:'error'` (original error rethrown);
  enforceable decisions are reported `'applied'` on either path.
