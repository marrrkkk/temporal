# Phase 02 spike — first-host selection

Accessed 2026-12-13. Sources are living upstream docs; re-verify before
relying on any item. No live model calls were made (cost/authorization).

## Candidates

### Claude Code hooks (command hooks)

- Docs: https://code.claude.com/docs/en/hooks — `PreToolUse`/`PostToolUse`
  JSON on stdin; `PreToolUse` can deny via `permissionDecision: "deny"`
  (or exit 2). Session/Subagent lifecycle events exist.
- Cost shape: one subprocess spawn per matched event (plus Node start if
  the hook is Node), JSON parse, and **file-based state handoff** between
  invocations — the Phase 01 in-process numbers do not transfer and must
  be re-measured including launch/parse/exit.
- Privacy: hook input includes raw `tool_input`; an adapter must read
  minimally and never persist it.
- Note: newer docs also describe in-process plugin JS hooks ("mods");
  promising but a second, churn-prone surface to pin later.
- Measured subprocess cost (`bench/hook-spike.mjs`, synthetic
  `PreToolUse` payloads to a minimal Node hook, Codespaces Node v24.22.2,
  n=25): **median 39.5 ms/event, p95 65.8 ms** for spawn + stdin parse +
  decision write alone — roughly four orders of magnitude above the
  in-process full path (3.2–3.8 µs). Any command-hook adapter pays this
  per event before core logic, plus file-based state handoff between
  invocations. This strengthens the Phase 03 sequencing: in-process
  seams first; subprocess only where no in-process seam exists.

### LangChain Python middleware

- Docs: https://docs.langchain.com/oss/python/langchain/middleware —
  middleware hooks run inside the compiled LangGraph agent, before/after
  model and tool steps; custom middleware can short-circuit.
- Cost: in-process Python, but requires a **pure-Python port of the core**
  (second implementation to keep at parity) or a subprocess bridge
  (measured separately). ADR-02 requires a CPython same-host benchmark
  before any native extension; no Python demand evidence yet.

### TypeScript caller-owned wrapper (selected)

- `adapters/wrap.ts`: wraps caller-owned async operations in-process.
- Coverage: only wrapper-owned calls (narrowest, but real).
- Controls: Level 1 observation/advice always; Level 2 admission gate
  only in opt-in `enforce` mode with declared `gateNewWork: 'supported'`
  — demonstrated deny/defer in `test/wrapper.test.ts` and
  `examples/wrapper-example.ts`.
- Overhead: Phase 01 full-path measurement 3.756 µs/(start+decide+end)
  in the same host; zero dependencies.
- Setup/removal: import + wrap; removal is deleting the wrapper calls.

## Decision

**Select the TypeScript wrapper** for Phase 02. It is the only candidate
whose controls we can prove end-to-end today without a second core
implementation or per-event subprocess costs. Claude Code hooks remain
the Phase 03 candidate, reopening when a live version-pinned host test
is authorized (model-call cost) and its subprocess path is measured.
LangChain/Python reopens only with demonstrated Python-host demand.

## Declared capabilities (tested scope)

| Capability | State | Scope |
|---|---|---|
| Observe lifecycle | supported | wrapped operations only |
| Inject guidance | unsupported in wrapper | caller reads snapshot/decide result |
| Gate new work | supported (opt-in enforce) | wrapped operations only |
| Stop running work | unsupported | cooperative only; never claimed |
| Timeout | unsupported | caller owns abort signals |
