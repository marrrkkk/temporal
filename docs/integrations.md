# Integrations

How `temporal` connects to hosts. Nothing is intercepted globally:
only operations routed through an integration below are observed or
gated, and only powers an adapter has actually tested are claimed.

## Compatibility matrix

| Integration | Status | Gate | Cancel / timeout | Evidence |
|---|---|---|---|---|
| SDK / manual wiring | Implemented, tested | Opt-in `enforce` only, at a declared supported gate | Per declared capabilities (see below) | Deterministic tests (`npm test`) |
| TypeScript wrapper (`@mark1312/temporal/wrapper`) | Implemented, tested | Opt-in `enforce`; throws `TemporalDeniedError` on deny/defer | None - no cancel, no timeout | `adapters/wrap.ts`; `examples/wrapper-example.ts` |
| MCP example server | Example only, test-verified | None - `observe` mode, advice only | `cancelRunning`/`timeout`: `unsupported` | Nested OpenCode live test (below) |
| OpenCode plugin (example) | Example, live-verified | `enforce` via `execute.before` throwing | `cancelRunning`/`timeout`: `unsupported`; `injectContext`: `unknown` | Nested OpenCode live test (below) |

### SDK / manual wiring (explicit)

The base contract every adapter builds on, usable in any host whose
process you control:

```ts
import { createRun, systemClock } from '@mark1312/temporal';

const run = createRun(
  { runId: 'task-1', totalBudgetMs: 60_000, reserveMs: 10_000, mode: 'observe' },
  systemClock(),
);
run.observe({ schemaVersion: '0.1', eventId: 'e1', runId: 'task-1',
              kind: 'tool.start', source: 'my-host', operationId: 'op1' });
const snap = run.snapshot(); // remainingMs, workAllowanceMs, estimate, stuck signals
const decision = run.decide(
  { operationId: 'op2', classification: 'optional', expectedMs: 5_000 },
  { gateNewWork: 'supported', cancelRunning: 'unknown',
    injectContext: 'unknown', timeout: 'unknown' },
);
run.reportOutcome(decision.decisionId, 'applied'); // record what the host actually did
run.finish('incomplete');
```

You own the clock, the events, and acting (or not) on decisions.
`observe`/`advise` never block anything; `enforce` acts only at a gate
the host declares `supported`.

### TypeScript wrapper (`adapters/wrap.ts`)

`wrapOperation(run, capabilities, options, fn)` and
`withTemporalRun(config, clock, capabilities, fn)` from
`@mark1312/temporal/wrapper`:

- Observes wrapped calls only: `tool.start`/`tool.end` (ok/error), plus
  an optional `progress` milestone on success.
- Gate is opt-in `enforce`: on deny/defer the operation is not started
  and `TemporalDeniedError` (carrying the `Decision`) is thrown.
- No cancel and no timeout: once `fn` starts, the wrapper awaits it to
  completion or failure. Declare those capabilities truthfully; the
  wrapper itself provides neither.
- Removal is deleting those calls; nothing is installed globally.

### MCP example server (`examples/mcp-server.mjs`)

A minimal stdio (ndjson) MCP server, not part of the npm package.
Requires a prior `npm run build` (it imports `dist/`). Run:

```sh
node examples/mcp-server.mjs --total-ms 180000 --reserve-ms 30000 --log temporal-state.jsonl
```

Tools: `temporal_snapshot` (budget snapshot), `temporal_decide`
(operationId, expectedMs, classification → advice with evidence),
`temporal_finish` (completed/incomplete/failed/cancelled).

- Hardcoded `observe` mode: decisions are advice; the server cannot
  block, cancel, or time out the calling agent's work
  (`gateNewWork: 'supported'` is declared for the decision itself;
  `cancelRunning`/`timeout` are `unsupported`).
- Every tool call appends one JSON line (elapsed, remaining,
  workAllowance, expired, decision) to the state log, so a host can
  verify server-side that the agent actually checked its budget.
- Verified live (`examples/opencode-live-test.mjs`, nested OpenCode
  agent, 180s total / 30s reserve): 6 `temporal_snapshot` calls,
  work allowance falling 143550ms → 43213ms, finished via
  `temporal_finish`. The state log is the ground truth asserted by
  the test; the agent's final text is best-effort evidence only.

### OpenCode plugin (example, `examples/opencode-plugin/`)

Zero-wiring gating inside OpenCode ≥2 (V2 plugin API, `Plugin.define`).
OpenCode 1.x would need the `before`/`after` logic ported to the V1
`server()` hook shape - not shipped.

Install:

```sh
npm i @mark1312/temporal
mkdir -p .opencode/plugins
cp -r examples/opencode-plugin/temporal .opencode/plugins/temporal
npm i --prefix .opencode/plugins/temporal   # @opencode/plugin for the V2 loader
```

Configure with plugin options in `opencode.json` (preferred):

```jsonc
{ "plugins": [{ "package": "./.opencode/plugins/temporal",
                "options": { "totalMs": 90000, "reserveMs": 20000 } }] }
```

`ctx.options` is authoritative; `TEMPORAL_TOTAL_MS` (default 300000)
and `TEMPORAL_RESERVE_MS` (default 60000) are fallbacks only - env is
unreliable with a long-lived shared OpenCode server started without
them (verified 2026-12-14).

Behavior:

- `ctx.tool.hook('execute.before' | 'execute.after', …)` on every tool
  call, mode `enforce`, capabilities `gateNewWork: supported`,
  `cancelRunning`/`timeout: unsupported`, `injectContext: unknown`.
- Admission uses per-tool `expectedMs`: conservative priors first
  (e.g. `bash`/`shell` 30s, `task` 60s, fallback 10s), switching to
  the measured p90 from `estimateFor` once samples accumulate.
- On deny/defer the hook throws, blocking the tool call with the
  numbers (remaining, allowance, expected) and an instruction to
  finish partial. Optional work never spends the reserve.
- Decisions are appended to `temporal-plugin.log` in the project
  directory (`ctx.location.directory`; `TEMPORAL_LOG` overrides).
- `temporal_snapshot`/`temporal_finish` tools are added via
  `ctx.tool.transform`, best-effort: a transform failure is logged and
  never takes down the hooks.
- Verified live (`examples/opencode-plugin-live-test.mjs`): 90s budget,
  20s reserve, four 25s sleeps - the 3rd was blocked at the gate,
  2 of 4 completed. No prompt cooperation was required.

## Deferred integrations

Not shipped, with the reason each is waiting:

- **Claude Code command hooks.** Each hook invocation is a fresh
  subprocess (measured median 39.5ms/event on Codespaces, ~100ms on
  Windows), so run state would have to be handed off through files
  between invocations. Needs a live, authorized test before any claim.
- **LangChain / Python.** Needs a pure-Python port plus a CPython
  benchmark to prove the decision path stays cheap; no demand yet.
- **Distributed coordination.** No authority or security model exists
  for cross-process/machine quotas. Only the local in-process
  coordinator is claimed: child deadlines never exceed the parent work
  deadline, and expired leases orphan visibly.
- **MCP server in the npm package.** The stdio server above stays an
  example; packaging it would add a host surface without a proven need.
- **OpenTelemetry export.** Optional and not shipped; nothing in the
  decision path emits telemetry today.

## Capability honesty rules

Every adapter must follow these, and reviewers should reject changes
that do not:

1. Declare each capability per adapter - `supported`, `unsupported`,
   or `unknown` - for at least `gateNewWork`, `cancelRunning`,
   `injectContext`, and `timeout`. See the declarations in
   `adapters/wrap.ts` callers, `examples/mcp-server.mjs`, and the
   OpenCode plugin.
2. `unsupported` (and non-`enforce` modes) degrade to advice: the
   decision says so, with evidence. Advice must never be reported as
   a block, cancel, or timeout that did not happen.
3. Never claim gate, cancel, or timeout powers that have not been
   tested live for that adapter. A passed unit test proves budget
   math, not host enforcement.
4. Call `reportOutcome` only for what the host actually did; partial
   work finishes `incomplete`, never upgraded to `completed`.
5. Only operations routed through the integration are observed or
   gated. Temporal cannot control hosts or agents that do not call it.
