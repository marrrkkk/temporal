# temporal documentation

`temporal` is a published, local-first temporal intelligence runtime for
AI agents (`@mark1312/temporal`, MIT). It gives an existing agent loop a
real monotonic deadline budget, a protected verification/finalization
reserve, evidence-based estimates, stuck signals, and opt-in admission
gates — embedded in the host process, zero dependencies, no daemon, no
network, no model calls of its own.

This page is the documentation home. The historical research snapshot
that used to live here as `blueprint.md` was removed once the system it
described was implemented; the research itself lives under
[research/](research/).

## Install

```sh
npm install @mark1312/temporal
```

Requires Node ≥22.18. Two entry points: `@mark1312/temporal` (core) and
`@mark1312/temporal/wrapper` (caller-owned async operation wrapper).

## Quick start

```ts
import { createRun, systemClock } from '@mark1312/temporal';

const run = createRun(
  { runId: 'task-1', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'observe' },
  systemClock(),
);
run.observe({ schemaVersion: '0.1', eventId: 'e1', runId: 'task-1',
              kind: 'tool.start', source: 'my-host', operationId: 'op1' });
const snap = run.snapshot(); // remainingMs, workAllowanceMs, estimate, stuck, coverage
const decision = run.decide(
  { operationId: 'op2', classification: 'optional', expectedMs: 5_000 },
  { gateNewWork: 'supported', cancelRunning: 'unknown', injectContext: 'unknown', timeout: 'unknown' },
);
run.reportOutcome(decision.decisionId, 'applied'); // record what the host actually did
const summary = run.finish('incomplete'); // partial is never upgraded to success
```

Runnable versions: `examples/fake-host.ts` (core, offline),
`examples/wrapper-example.ts` (batch workflow through the wrapper).

## Concepts

- **Deadline vs reserve.** Total budget (monotonic) minus a
  verification/finalization reserve = work allowance. Optional work is
  only admitted against the allowance; required verification may spend
  the reserve. A reserve prevents optional admission at a real gate —
  it never guarantees final output.
- **Modes.** `observe` (default, advice only), `advise`, `enforce`
  (opt-in; denies/defers only with a declared supported gate, otherwise
  degrades to advice and says so). Applied vs proposed decisions are
  recorded separately; nothing claims enforcement it cannot prove.
- **Unknown-first estimates.** Per-operation-class durations are learned
  from completed samples (bounded ring buffers). Below the evidence
  threshold the estimate is `unknown` with a reason — never fabricated.
- **Stuck signals.** Repeated errors, operations running past the
  empirical tail, and (only if configured) no milestone progress —
  always `suspected` with evidence, never a categorical failure.
- **Coverage.** Duplicate/late/out-of-order/missing events are counted,
  not hidden. Raw prompts, tool arguments/results, and secrets are
  never stored by the core.
- **Multi-agent budgets.** `BudgetCoordinator`: child deadlines bounded
  by the parent work deadline, parallel wall time never summed, and
  aggregate effort (agent-seconds) as a separate idempotent reservation
  quota with lease expiry.

Full contracts: [API reference](api.md) ·
[time and budget model](architecture/time-and-budget-model.md) ·
[event protocol](architecture/event-protocol.md) ·
[prediction and stuck detection](architecture/prediction-and-stuck-detection.md) ·
[runtime design](architecture/runtime-design.md) ·
[security and privacy](architecture/security-and-privacy.md).

## Integrations

- **TypeScript wrapper** (`@mark1312/temporal/wrapper`): gates caller-owned
  async operations; the tested Phase 02 seam. See
  [compatibility matrix](integrations/compatibility-matrix.md).
- **MCP example:** `examples/mcp-server.mjs` exposes
  `temporal_snapshot/decide/finish` tools; verified with a nested
  OpenCode agent in [integrations/mcp-example.md](integrations/mcp-example.md).
- **OpenCode plugin:** `examples/opencode-plugin/` gates every tool call
  in-process (zero prompt cooperation needed). Verified live: a 90s
  budget blocked the 3rd of four 25s sleeps at the allowance limit.
- Not yet: Python port, Claude Code hook adapter (subprocess cost
  measured at 39.5ms/event median — see
  [integrations/phase-02-spike.md](integrations/phase-02-spike.md)).

## Evidence and status

- [Progress and gate record](progress.md) — phase outcomes, deferrals.
- [Phase 01 benchmark report](benchmarks/phase-01.md) — same-host
  measurements (TS selected over Rust-through-binding, ADR-02) on two
  Codespaces instances.
- [Time-problem research](research/time-problem.md) — why agent time
  awareness matters and what harnesses do today.
- [Architecture decisions](decisions/architecture-decisions.md).

## Limits (read before relying on it)

- Monotonic guarantees are inside one process; cross-process clocks are
  not assumed synchronized.
- Gating works only at intercepted boundaries (wrapper/plugin/MCP call
  sites you wire). Unwired agent internals are invisible and ungated.
- Cancellation is a recommendation unless your host guarantees more;
  running side effects are never claimed rolled back.
- Estimates need samples; cold-start is honestly `unknown`.
