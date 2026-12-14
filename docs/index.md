# @mark1312/temporal

`@mark1312/temporal` is a temporal intelligence runtime for AI agents. It embeds in the host process - no daemon, network, or model calls - and tracks monotonic deadline budgets, a verification/finalization reserve, work allowance, unknown-first duration estimates, stuck signals, and honest terminal status, with opt-in admission gates at wired boundaries.

Maintained by Mark Louie Alvarez. MIT license. Documentation: [API](api.md) · [Architecture](architecture.md) · [Integrations](integrations.md)

## Install

```sh
npm install @mark1312/temporal
```

- Package: `@mark1312/temporal@0.1.2` on npm
- Runtime: Node >= 22.18, ESM, zero runtime dependencies
- Entry points: `@mark1312/temporal` (core) and `@mark1312/temporal/wrapper`

## Quick start

```ts
import { createRun, systemClock } from '@mark1312/temporal';

const run = createRun(
  { runId: 'run-1', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'advise' },
  systemClock(),
);

run.observe({
  schemaVersion: '0.1',
  eventId: 'evt-1',
  runId: 'run-1',
  kind: 'tool.start',
  source: 'host',
  operationId: 'op-1',
});

// remainingMs, workAllowanceMs, estimate, stuck, coverage
const snap = run.snapshot();

const capabilities = {
  gateNewWork: 'supported', // this host can actually block new work
  cancelRunning: 'unknown',
  injectContext: 'unknown',
  timeout: 'unknown',
};
const decision = run.decide(
  { operationId: 'op-2', classification: 'optional', expectedMs: 5_000 },
  capabilities,
);

run.reportOutcome(decision.decisionId, 'applied'); // record what the host actually did
run.finish('incomplete');
```

Runnable examples live in `examples/`: `fake-host.ts`, `wrapper-example.ts`,
`mcp-server.mjs`, `opencode-plugin/`, `opencode-live-test.mjs`, and
`opencode-plugin-live-test.mjs`. See [Integrations](integrations.md).

## Concepts

### Deadline, reserve, and allowance

A run has a total budget measured on a monotonic clock, so wall-clock jumps do
not extend or shrink it. Part of that budget is held back as a reserve for
verification and finalization. The work allowance is what remains for new work
once the reserve is subtracted; admission decisions use the allowance, not the
raw remaining time.

### Admission modes

Gates are opt-in and configurable per run:

- `observe` - record and report, never block.
- `advise` - surface a recommendation without preventing the work.
- `enforce` - block work the estimate or allowance says will not fit.

### Estimates

Duration estimates are unknown-first: an operation with no samples reports as
unknown rather than a guessed number. Estimates improve as observed samples
accumulate.

### Stuck signals

A run snapshot includes a stuck signal, so a host can detect work that is
running long past its estimate instead of discovering it at the deadline.

### Coverage

Coverage reports how much of the run has been observed. Gaps mean the picture
is partial; the runtime does not present unobserved work as known.

### Run lifecycle

A run (`TemporalRun`) owns its budget state in the host process: it
receives observed events, serves snapshots, answers admission queries
via `decide`, records outcomes via `reportOutcome`, and closes with an
honest terminal status via `finish` (for example `incomplete` rather
than a false success).

### Multi-agent coordinator

`BudgetCoordinator` bounds parent/child work: child deadlines never
exceed the parent's work deadline, parallel children share one
wall-clock horizon (durations are never summed as elapsed time), and
aggregate effort (agent-seconds) is a separate quota tracked with
idempotent reservations and expiring leases. See [API](api.md).

## Integrations summary

All integrations embed in the host process and gate only at wired boundaries:

| Entry point | Purpose |
| --- | --- |
| `@mark1312/temporal` | Core run, clock, snapshot, and admission API |
| `@mark1312/temporal/wrapper` | Wrapper for gating host/tool calls |
| MCP example (`examples/mcp-server.mjs`) | Reference MCP server integration |
| OpenCode plugin (`examples/opencode-plugin/`) | Plugin integration for OpenCode hosts |

Details: [Integrations](integrations.md) and [API](api.md).

## Evidence and status

| Item | Status |
| --- | --- |
| Core library | Implemented, published as `@mark1312/temporal@0.1.2` |
| Wrapper (`/wrapper` entry point) | Implemented and live-tested |
| MCP example server | Implemented and live-tested |
| OpenCode plugin | Implemented and live-tested |
| Tests (local) | 64 pass, 1 skip |
| Tests (Codespaces) | 49/49 pass, including Rust parity |
| Benchmarks (two Codespaces instances) | TS admission 0.019-0.031 µs/op, p99 ≤ 2.97 µs, idle ~0.008% core |

## Limits

- Estimates stay unknown until samples exist; there is no built-in prior.
- Gating applies only at wired boundaries (wrapper, plugin, MCP); unwired work
  is not controlled.
- Cancellation is advisory unless the host guarantees more.
- Monotonic-clock guarantees are per-process only.
- A Python port and a Claude Code hook adapter are deferred; a subprocess
  boundary measured 39.5 ms/event median in Codespaces.
