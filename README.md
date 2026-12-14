# temporal

**Time budgets for AI agents that actually hold.** A zero-dependency,
in-process runtime that gives your agent loop a monotonic deadline, a
protected verification reserve, estimates learned from measured work, and
opt-in gates that stop optional work before it eats the reserve — with
honest partial results instead of hangs or fake successes.

```sh
npm install @mark1312/temporal
```

Node ≥22.18 · ESM · MIT · 14 KiB tarball · no daemon, network, or model calls of its own.

## Why

LLMs have no wall-clock sense: measured live, a frontier agent
overestimated a 36-feature project by **108×** (1080min predicted vs
~10min extrapolated from measured samples) and underestimated
sleep-heavy work by 2.5×. Harnesses today offer step counters and blunt
timeouts. `temporal` adds the missing layer: a real clock, a reserve
for finishing properly, and admission decisions based on *measured*
durations — embedded in your host process, gating only the boundaries
you wire (wrapper, MCP tools, or the OpenCode plugin).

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

Modes: `observe` (default, advice only), `advise`, `enforce` (opt-in;
denies/defers only at a declared supported gate, otherwise degrades to
advice and says so). Estimates stay `unknown` until enough samples
exist — never fabricated. Stuck reports are `suspected` with evidence.

## Wrapper adapter

```ts
import { withTemporalRun, wrapOperation, TemporalDeniedError } from '@mark1312/temporal/wrapper';

const { result, summary } = await withTemporalRun(
  { runId: 'batch', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'enforce' },
  systemClock(), caps,
  async (run) => wrapOperation(run, caps, { operationId: 'step-1', expectedMs: 2_000 },
    async () => doWork()),
);
```

On deny/defer the wrapped function never runs (`TemporalDeniedError`).
Removal is deleting those calls; nothing is installed globally.

## Integrations

- **OpenCode plugin** (`examples/opencode-plugin/`): zero-wiring gating
  of every tool call inside OpenCode ≥2, with `temporal_snapshot` /
  `temporal_finish` tools for the agent. Live-verified: blocked the 3rd
  of four 25s sleeps at the allowance limit.
- **MCP example server** (`examples/mcp-server.mjs`): snapshot/decide/
  finish tools over stdio; verified with a nested OpenCode agent
  checking its budget before every task.
- **Multi-agent budgets:** `BudgetCoordinator` — child deadlines bounded
  by the parent work deadline, parallel wall time never summed, effort
  (agent-seconds) as a separate idempotent reservation quota.

Full matrix and honesty rules: [docs/integrations.md](docs/integrations.md).

## Examples (from source)

```sh
git clone https://github.com/marrrkkk/temporal.git
cd temporal && npm install && npm run build
node examples/fake-host.ts              # core demo, offline
node examples/wrapper-example.ts        # batch workflow through the wrapper
node examples/opencode-live-test.mjs    # nested agent + MCP awareness test
node examples/opencode-plugin-live-test.mjs  # nested agent + plugin gate test
```

## Guarantees and limits

- Monotonic budget math inside one process; UTC is presentation only.
- Enforcement exists only at wired boundaries (wrapper/plugin/MCP).
  Unwired work is invisible — by design, and stated in every snapshot.
- Cancellation is a recommendation unless your host guarantees more;
  external side effects are never claimed rolled back.
- Measured cost (two Codespaces instances): TS admission
  0.019–0.031 µs/op, p99 ≤2.97 µs, idle ≈0.008% of one core, zero
  timers/workers/I/O in the core. Details in
  [docs/architecture.md](docs/architecture.md).

## Documentation

- [Documentation home](docs/index.md) — concepts, status, limits
- [API reference](docs/api.md)
- [Architecture & benchmark evidence](docs/architecture.md)
- [Integrations](docs/integrations.md)

## Development

```sh
npm test            # 64 deterministic tests + 1 platform skip locally
npm run typecheck
npm run build
```

Security: see [SECURITY.md](SECURITY.md). License: MIT (see
[LICENSE](LICENSE)). Maintainer: Mark Louie Alvarez.
