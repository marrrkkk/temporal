# Compatibility matrix

Research snapshot 2026-12-13. No adapter exists yet. Rows describe documented host seams, not project compatibility; all entries require version-pinned contract tests. Sources and date caveats: [ecosystem](../research/ecosystem-landscape.md).

| Host / surface | Observation | Inject guidance | Gate new work | Stop running work | Planned status |
|---|---|---|---|---|---|
| Explicit caller-owned SDK wrapper | Instrumented calls only | Caller-provided context | Wrapper-owned calls only | Host-specific cooperative cancellation | Phase 01 fake host; real host unselected |
| Claude Code hooks | Supported lifecycle events; coverage varies | Supported hook contexts only | PreToolUse for supported tools | Not generally guaranteed | Candidate; subprocess and timeout tests needed |
| LangChain Python middleware | Middleware-managed calls | Before-model / dynamic prompt | Wrap handlers can short-circuit | Handler and underlying operation dependent | Candidate; Python interoperability unproven |
| OpenAI Agents Python lifecycle | Model/tool/agent/handoff callbacks | Separate input-filter seam, not hooks | Not via lifecycle callbacks alone | Separate runner/tool capabilities, verify version | Research only |
| MCP server | Calls made to this server | Returned tool content if host invokes | Only its own tools | Cooperative for supported task | Optional future awareness only |
| ACP | Session updates where implemented | Client/agent-dependent | Not established | Session cancel request, implementation-dependent | Research only |
| A2A | Participating task status | Message/extension cooperation | No arbitrary remote gate | Cancellation is an attempt | Multi-agent research |
| OTel | Instrumented/exported spans only | No | No | No | Optional future observation/export |

A hook for a start/end does not establish complete coverage, order, or a reliable deadline. A running operation may survive timeout/cancel and have external side effects. Features and statuses must be tested per host version, platform and deployment mode.
