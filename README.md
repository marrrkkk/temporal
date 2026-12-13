# temporal

A temporal intelligence runtime for AI agents: deadline and
verification-reserve budgets, honest unknown-first estimates, explainable
stuck signals, and opt-in admission gates — embedded in your existing
host process. Local-first, zero dependencies, no daemon, no network, no
model calls. It is not an agent framework and cannot control agents that
do not route calls through it.

Status: Phase 01–02 implemented (core + TypeScript wrapper adapter);
Phase 04 in-process multi-agent coordinator included. See
[docs/progress.md](docs/progress.md) for gate records and
[docs/integrations/compatibility-matrix.md](docs/integrations/compatibility-matrix.md)
for exactly what is and is not supported.

## Quick start (offline, from source)

Requires Node >= 22.18 (for native TypeScript execution in tests/examples)
or any supported Node LTS for the built package.

```sh
npm install        # dev-only: typescript + node types; runtime has zero deps
npm test           # 49 deterministic tests (fake clocks, shared fixtures)
npm run example    # fake-host demo: reserve-protected deferral, honest partial
node examples/wrapper-example.ts   # batch workflow through the wrapper adapter
```

## Core usage

```ts
import { createRun, systemClock } from '@mark1312/temporal';

const run = createRun(
  { runId: 'task-1', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'observe' },
  systemClock(),
);
run.observe({ schemaVersion: '0.1', eventId: 'e1', runId: 'task-1',
              kind: 'tool.start', source: 'my-host', operationId: 'op1' });
const snap = run.snapshot(); // remainingMs, workAllowanceMs, estimate (unknown until evidenced), stuck signals
const decision = run.decide(
  { operationId: 'op2', classification: 'optional', expectedMs: 5_000 },
  { gateNewWork: 'supported', cancelRunning: 'unknown', injectContext: 'unknown', timeout: 'unknown' },
);
run.reportOutcome(decision.decisionId, 'applied'); // record what the host actually did
const summary = run.finish('incomplete'); // partial is never upgraded to success
```

Modes: `observe` (default, advice only), `advise`, `enforce` (opt-in;
denies/defers only at a declared supported gate, otherwise degrades to
advice and says so). Required verification/finalization work may consume
the reserve; a reserve prevents optional admission only — it never
guarantees final output.

## Wrapper adapter (`@mark1312/temporal/wrapper`)

```ts
import { withTemporalRun, wrapOperation, TemporalDeniedError } from '@mark1312/temporal/wrapper';
```

Gates only the async operations you route through it. Removal is deleting
those calls; nothing is installed globally.

## Guarantees and limits

- Monotonic budget math inside one process; UTC is presentation only.
- Estimates stay `unknown` below an evidence threshold; stuck reports are
  `suspected` with evidence, never categorical failures.
- Cancellation is a recommendation (`cancelRecommended`) unless your host
  guarantees more; running side effects are never claimed rolled back.
- Parent/child coordination is a local cooperating harness: child
  deadlines never exceed the parent work deadline, aggregate effort
  (agent-seconds) is a separate idempotent reservation quota, expired
  leases orphan visibly. No distributed hard quota is claimed.

## Development

Build/test/benchmark work follows
[docs/plans/codespaces-free-tier.md](docs/plans/codespaces-free-tier.md)
(GitHub Codespaces free tier, 2-core, stopped between sessions). The
runtime itself needs no Codespaces, Docker, cloud, or paid service.

Security: see [SECURITY.md](SECURITY.md). License: MIT (see
[LICENSE](LICENSE)). Maintainer: Mark Louie Alvarez.
