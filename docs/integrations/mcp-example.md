# MCP example — agent budget awareness

`examples/mcp-server.mjs` is a minimal stdio MCP server exposing three
tools backed by a real `TemporalRun`: `temporal_snapshot`,
`temporal_decide`, `temporal_finish`. Every call appends to a JSONL state
log so a host can verify awareness from the server side, not just from
the model's prose.

`examples/opencode-live-test.mjs` runs a nested OpenCode agent against
that server with real 20-second tasks and asserts: ≥3 snapshot calls,
monotonically decreasing `workAllowanceMs`, a `temporal_finish` call,
and budget numbers cited in the agent's final reply. Run it (needs
`npm run build` and provider auth; uses real model calls):

```sh
npm run build
node examples/opencode-live-test.mjs
```

Limits, stated plainly: awareness here is capability + prompt
instruction. The server runs in `observe` mode, so `temporal_decide`
returns advice only — enforcement inside a third-party agent loop
requires a supported gate in that host, which this example does not
claim. Verified 2026-12-13/14 in repeated nested OpenCode runs (allowance
143550→43213ms across six snapshots in the latest; agent cited the
server's exact remaining/allowance figures and finished truthfully).
Windows spawn quirk (verified the hard way): `cmd.exe`-string spawn
hangs the nested agent, non-detached hangs pre-start, and detached
loses stdout capture — hence the host kills by process tree after
`temporal_finish` appears in the state log, and treats that log (not the
event stream) as authoritative evidence.
