# Progress and gate record

Repository-local status (per master prompt). All build/test/benchmark work
runs in the GitHub Codespaces free-tier space `temporal-dev`
(`basicLinux32gb`, 2-core, SouthEast Asia; $0 Codespaces budget with
stop-usage on, 5-minute idle timeout; stopped between sessions). Work is
on branch `feat/phase-01-core` inside the codespace, synced back locally
as backup; it is **not pushed** — push/publication requires separate
authorization.

## Phase 01 — Core feasibility: passed (2026-12-13)

TypeScript core, 38 tests incl. Rust parity, fake-host example, same-host
benchmark (TS 0.031 µs/op pure, 3.756 µs/full triple, p99 0.32 µs; Rust
binding 0.145 µs/op — slower whole-host). ADR-02 resolved: TypeScript
default. Evidence: [benchmarks/phase-01.md](benchmarks/phase-01.md).
Follow-ups completed 2026-12-13: second-instance reproduction (identical
conclusion, Rust binding 0.145 µs/op on both hosts) and paired
fresh-process idle A/B (+0.24/+0.27 ms CPU per 3 s window ≈ noise).

## Phase 02 — First real integration: passed for wrapper scope (2026-12-13)

Spike of Claude Code hooks / LangChain middleware / TS wrapper in
[integrations/phase-02-spike.md](integrations/phase-02-spike.md).
Selected the TypeScript caller-owned wrapper (`adapters/wrap.ts`):
observation + advice always, opt-in enforceable gate on wrapper-owned
calls only, applied outcomes recorded, 42→49 tests green,
`examples/wrapper-example.ts` shows an honest partial. Claude Code hooks
and LangChain deferred (reopening conditions in the spike doc).

## Phase 03 — Adapters: deferred (optional scope)

No second-ecosystem demand evidence yet, and the Claude Code reopening
condition (authorized live pinned-version test with model calls) is not
met. Reopen when either condition is met; shared golden fixtures already
exist for core parity (admission vectors, challenger parity test).

## Phase 04 — Multi-agent budgets: passed as in-process prototype (2026-12-13)

`src/multi.ts` BudgetCoordinator: child deadlines bounded by parent work
deadline, parallel wall time never summed, idempotent effort reservations
(agent-seconds) with double-spend rejection, lease expiry orphans visibly
and reclaims effort, late releases cannot rewrite state. 49/49 tests.
Distributed coordination **deferred**: no authority/security model for
remote agents is claimed; reopen only with demonstrated cross-process
need plus an authenticated-transport design review.

## Phase 05 — Ecosystem/release readiness: artifacts prepared; publication blocked

- `README.md`, `SECURITY.md`, zero-runtime-dependency package
  (`temporal` + `temporal/wrapper` exports, 14 KiB tarball).
- Clean offline install + import smoke + removal verified in the
  codespace (`npm pack`, `--offline` install, both entry points,
  delete-to-remove).
- Resolved 2026-12-13 by maintainer decision: **license MIT**
  (Copyright 2026 Mark Louie Alvarez), **maintainer Mark Louie Alvarez**,
  push/PR/merge authorized and executed. History was rebuilt 2026-12-13
  as small single-feature PRs on a fresh public repo (old repo and the
  first npm publish deleted by maintainer instruction; implementation
  re-landed unchanged in behavior, with `estimate.ts`/`coordinator.ts`
  naming). Package is scoped `@mark1312/temporal` (maintainer's npm
  username; unscoped `temporal` is taken on npm); republication follows
  this docs PR.
  MCP/OTel interoperability deferred as optional (no measured need;
  telemetry is not enforcement).

## Verification summary (2026-12-13, Codespaces 2-core Linux, Node v24.22.2)

- `npm test`: 49/49 pass (core, events/privacy, policy, registry,
  challenger parity, wrapper, multi-agent coordinator)
- `npm run typecheck`: clean; `npm run build`: clean
- `node bench/bench.mjs`: see benchmarks/phase-01.md
- `node examples/fake-host.ts`, `node examples/wrapper-example.ts`: run

## Next task

Published `@mark1312/temporal@0.1.1` on 2026-12-13 (0.1.0 was published,
unpublished by maintainer instruction, and cannot be reused within
npm's 24-hour window); superseded same-day by 0.1.2 carrying the
estimator-overflow coverage fix (#16) and the MCP live-agent example
(#17). Clean registry install verified (core + wrapper entry points);
one-time publish tokens revoked after each use. Deferred scope reopens
per the conditions recorded per phase above.
