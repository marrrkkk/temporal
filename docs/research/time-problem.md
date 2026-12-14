# The time problem for LLM agents — research note

Accessed 2026-12-14 via browser (Bing search results, OpenAI and OpenCode
official docs). Secondary-only claims are marked as reported, not verified.

## Failure modes in the wild (reported)

- Runaway multi-agent loops with no termination predicate have been
  reported running for **hundreds of hours** (one widely-cited case: a
  four-agent LangChain loop at 264h / ~$47,000 in API calls; another:
  47 retries on one research task at ~$340). Sources are secondary
  write-ups (decryptiondigest.com, aicost.ai via search) — treat figures
  as reported anecdotes, not audited data. The *pattern* is consistent
  across sources: no finish line, silent retries of the same failing
  step, recursive delegation without depth limits, context bloat.
- Timeouts alone fail when set only at the top level, too high, or
  unpaired with budget/iteration caps; observability records loops
  without terminating them.

## What harnesses enforce today

- **LangGraph:** `recursion_limit` (step counter; `GraphRecursionError`
  when hit), plus configurable `max_steps`, token/$ budgets, and
  per-tool/overall timeouts in some wrappers — stops are logged with a
  reason and a partial result returned (LangChain docs/reference).
- **OpenCode:** plugin hooks `tool.execute.before/after` (V1) /
  `ctx.tool.hook("execute.before"|"execute.after")` (V2 server plugins,
  opencode.ai/docs/build/plugins/server) can inspect/replace tool input
  before execution — a real admission seam, currently unexploited for
  time budgets.
- **Frontier models (GPT-6.3 Astra, Dec 2026):** official announcement
  (openai.com/index/introducing-gpt-6-3-astra) claims faster serving
  (+25%), native audio/video perception, and "persistent mode" (work for
  hours/up to 24h on one request). Full-text search of the announcement
  and Learn pages finds **no** claim of wall-clock deadline awareness,
  duration estimation, or pacing against a user deadline; "fast mode" is
  a throughput tier. Secondary "temporal awareness" framing refers to
  media timing (lip-sync, motion, pacing in generated video).

## What LLMs do unaided (measured here, 2026-12-13/14)

- Code-legible durations (explicit `setTimeout(k)`, loop counts): good
  estimates (ratios 0.91–1.07×).
- Opaque costs: systematic misses — sleep-heavy work underestimated
  (1650ms predicted vs 4224ms actual; per-timer overshoot invisible),
  `npm install` underestimated ~2×, CPU-loop cost off by 2.4×.
- Project-scale planning is anchored to **human** timescales: a
  36-feature project was estimated at 1080min (control) and 360min
  (treatment) vs ~10min extrapolated from measured sample
  implementations — **108× and 36× overestimates**. This is the
  "weeks vs hours" failure in miniature.
- Merely installing a time library changed nothing (agents didn't use
  it); wired-in tools (MCP snapshot before each task) produced exact
  budget-aware behavior (allowance tracked 143550→43213ms, correct
  finish status, figures cited back verbatim).

## Gap and implication for temporal

Current harness limits are counters and blunt timeouts. Missing
everywhere: monotonic deadline + finalization reserve, per-operation
allowance admission from *measured* durations, and honest partial
results when the allowance ends. That is precisely this project's
scoped claim — and the delivery problem is wiring: an unwired library
is invisible to the agent. Highest-leverage integrations are therefore
host-native seams that need no prompt cooperation: OpenCode plugins
(`execute.before` gate), MCP tools, and framework middleware.

## Sources

- OpenAI: https://openai.com/index/introducing-gpt-6-3-astra/
- OpenCode plugins (V2): https://opencode.ai/docs/build/plugins/server/
  (V1 hooks: https://opencode.ai/v1/docs/plugins/)
- LangGraph recursion limits: https://docs.langchain.com/oss/python/langgraph/errors/GRAPH_RECURSION_LIMIT
- Incident write-ups (secondary, hedged above): decryptiondigest.com,
  aicost.ai via Bing search, 2026-12-14
- Own measurements: docs/benchmarks/phase-01.md; live-agent and
  planning experiments summarized above (scripts in examples/)
