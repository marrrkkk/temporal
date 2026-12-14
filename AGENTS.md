# temporal — agent instructions

Read [docs/index.md](docs/index.md) first (product scope, quickstart, status). API: [docs/api.md](docs/api.md). Design/evidence: [docs/architecture.md](docs/architecture.md). Integrations: [docs/integrations.md](docs/integrations.md).

`temporal` (`@mark1312/temporal`, MIT) is a zero-dependency, in-process time-budget runtime for AI agents: monotonic deadlines, finalization reserves, unknown-first estimates, stuck signals, opt-in admission gates. It is not an agent framework and cannot gate work that is not routed through it.

## Hard rules

- **Small PRs only.** One feature or fix per PR, branched from up-to-date `main`, squash-merged. Never commit directly to `main`. Scoped Conventional Commits: `type(scope): summary` (squash subject keeps the `(#PR)` suffix).
- **Structure:** `src/` core (clock, types, estimate, policy, events, run, registry, coordinator), `adapters/` host adapters, `examples/`, `test/` by module. Dependencies point inward: adapters import core; core never imports adapters, SDKs, exporters, or persistence. Public surface is `src/index.ts` + `@mark1312/temporal/wrapper` — do not expose internals for tests' convenience.
- **Size:** hand-written files aim ≤250 lines, hard cap 400 without a recorded reason. Split by responsibility, not by line count.
- **Names carry units** (`remainingMs`, `expectedMs`, `deadlineUtcMs`). Never mix wall/monotonic clocks or duration units implicitly.
- **Bounded decision path:** synchronous, no I/O, no polling/timers/workers, capped state everywhere. At capacity, degrade estimates/coverage explicitly — never silently lose budget or terminal state.
- **Honesty:** estimates stay `unknown` without evidence; unsupported capabilities degrade to advice; partial work finishes `incomplete`, never upgraded. No raw prompts, tool args/results, or secrets in state, logs, or fixtures.
- **Config at the boundary**, validated, one source of truth for defaults; invalid values rejected clearly. No secrets or machine paths in code.
- **Zero runtime dependencies.** Dev-only tooling (typescript, @types/node) stays dev-only. New dependencies need a recorded reason.

## Verify before handoff

```sh
npm test            # node:test, fake clocks, deterministic fixtures
npm run typecheck
npm run build
```

Report exactly what ran and anything unverified. Benchmark evidence lives in [docs/architecture.md](docs/architecture.md); keep docs claims in sync with code when behavior changes.
