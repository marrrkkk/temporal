# temporal

Time awareness for AI agents.

AI agents have no sense of time. They do not know how long a task
took, how long the next one will take, or when to stop and wrap up.
A recent test: an agent estimated an 18 hour project that took it
about 10 minutes to build. It guessed in human hours, not real time.

temporal gives an agent a live sense of time:

- a clock it can check at any point (`snapshot()`)
- estimates learned from real measured work, `unknown` until then
- time held back so the agent can finish properly
- gates that stop optional work before the held-back time is spent

Deadlines and reserves are how it works. Awareness is the point.
When time runs out, the agent returns a partial result instead of
hanging, looping, or dying at a hard timeout.

```sh
npm install @mark1312/temporal
```

Node 22.18 or newer. No dependencies. No server. No network.

## Use it

```ts
import { createRun, systemClock } from '@mark1312/temporal';

const run = createRun(
  { runId: 'task-1', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'observe' },
  systemClock(),
);

run.observe({ schemaVersion: '0.1', eventId: 'e1', runId: 'task-1',
              kind: 'tool.start', source: 'my-host', operationId: 'op1' });

const snap = run.snapshot();
// snap.remainingMs       time left in total
// snap.workAllowanceMs   time left for new work (reserve not included)
// snap.estimate          unknown until enough samples exist
// snap.stuck             suspected loops, with the evidence

const decision = run.decide(
  { operationId: 'op2', classification: 'optional', expectedMs: 5_000 },
  { gateNewWork: 'supported', cancelRunning: 'unknown',
    injectContext: 'unknown', timeout: 'unknown' },
);

run.reportOutcome(decision.decisionId, 'applied');
run.finish('incomplete');
```

Modes:

- `observe` (default): record and report. Never blocks.
- `advise`: same, with a recommendation attached.
- `enforce`: blocks work that does not fit, but only where the host
  says it has a real gate. Otherwise it falls back to advice.

## Wrapper

The wrapper gates async functions you route through it.

```ts
import { withTemporalRun, wrapOperation } from '@mark1312/temporal/wrapper';

const { result, summary } = await withTemporalRun(
  { runId: 'batch', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'enforce' },
  systemClock(), caps,
  async (run) => wrapOperation(run, caps,
    { operationId: 'step-1', expectedMs: 2_000 }, async () => doWork()),
);
```

If a step is denied, it does not run. Remove the wrapper calls and
the library is gone. Nothing is installed globally.

## Inside OpenCode

Two ready-made ways to wire an agent:

- OpenCode plugin (`examples/opencode-plugin/`): gates every tool
  call. No prompt changes needed.
- MCP server (`examples/mcp-server.mjs`): gives the agent
  `temporal_snapshot`, `temporal_decide`, and `temporal_finish` tools.

## Limits

- Estimates start as `unknown`. They improve as real timings come in.
- Only work routed through the wrapper, plugin, or MCP tools is gated.
  Everything else is invisible.
- Cancelling running work is the host's job. This library can only
  stop new work from starting.
- Parallel tasks share one clock. Running three 20 second tasks at
  once takes about 20 seconds, not 60.

## Examples and tests

From a clone of this repo:

```sh
npm install
npm run build
node examples/fake-host.ts           # core demo, works offline
node examples/wrapper-example.ts     # batch job through the wrapper
npm test                             # full test suite
```

## Docs

- [Documentation home](docs/index.md): concepts, status, limits
- [API reference](docs/api.md)
- [Architecture and measurements](docs/architecture.md)
- [Integrations](docs/integrations.md)

MIT license. Maintainer: Mark Louie Alvarez. Security: [SECURITY.md](SECURITY.md).
