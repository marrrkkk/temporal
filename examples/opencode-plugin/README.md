# temporal OpenCode plugin (example)

Zero-wiring time budgets inside OpenCode: every tool call passes an
admission gate (`execute.before`) against a monotonic budget with a
finalization reserve, and the agent gets `temporal_snapshot` /
`temporal_finish` tools to check and close out its budget mid-run.
Decisions are appended to `temporal-plugin.log` in the project directory.

## Install

```sh
npm i @mark1312/temporal
mkdir -p .opencode/plugins
cp -r examples/opencode-plugin/temporal .opencode/plugins/temporal
npm i --prefix .opencode/plugins/temporal   # installs @opencode/plugin for the loader
```

For OpenCode ≥2 (V2 plugin API: `Plugin.setup` + `ctx.tool.hook`).
OpenCode 1.x users: port the `before`/`after` functions to the V1
`server()` hook shape (`tool.execute.before` throws to block).

## Configure

Plugin options in `opencode.json` (preferred - a long-lived shared
OpenCode server may not inherit your shell env):

```jsonc
{
  "plugins": [
    { "package": "./.opencode/plugins/temporal", "options": { "totalMs": 90000, "reserveMs": 20000 } }
  ]
}
```

Env vars are also read as fallback: `TEMPORAL_TOTAL_MS` (default
300000), `TEMPORAL_RESERVE_MS` (default 60000), `TEMPORAL_LOG`
(default `<project>/temporal-plugin.log`).

Per-tool expected durations start from conservative priors
(`bash: 30s`, `task: 60s`, …) and switch to measured p90s from
`estimateFor` once samples accumulate.

## Behavior

- Within allowance: tool runs, start/end observed, estimate samples grow.
- Over allowance: the tool call is **blocked** with an error carrying the
  numbers (`remainingMs`, `workAllowanceMs`, expected) and an instruction
  to finish partial and call `temporal_finish`.
- Mode is `enforce`: this plugin *is* a supported gate, so denials are
  real. The reserve is never spent on optional tools.

## Try it

```sh
node examples/opencode-plugin-live-test.mjs
```

Spawns a nested OpenCode agent in a temp project with a 90s budget and
four 25s sleep tasks; asserts from `temporal-plugin.log` that at least
one task was blocked by the gate. Uses real model calls.
