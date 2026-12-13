# Ecosystem landscape

Snapshot 2026-12-13 (workspace/source-derived date; clock unavailable). Undated documentation means publication and last update were not established. Interfaces are version-sensitive; verify against a pinned release before coding.

| Surface | What it exposes | Implication |
|---|---|---|
| [OpenAI Agents SDK Python lifecycle](https://openai.github.io/openai-agents-python/ref/lifecycle/) | Run/agent callbacks for model, tool, agent and handoff; callbacks return no control decision. Documentation observed v0.27.0, release reported 2026-12-09; feature introduction not established. | Observe in-process; require separate supported runner/input-filter/guardrail seam for control. JS parity unverified. |
| [Claude Code hooks](https://code.claude.com/docs/en/hooks) and [Agent SDK hooks](https://code.claude.com/docs/en/agent-sdk/hooks) | Session, tool and subagent lifecycle; some pre-tool hooks can deny or rewrite. Hooks may not fire at max turns; support differs between SDK languages. | Strong coding-agent candidate, but subprocess state, coverage and version-specific failure behavior need tests. Docs undated; experimental agent hook is labeled experimental. |
| [LangChain middleware](https://docs.langchain.com/oss/python/langchain/middleware/custom) | Before/after hooks and model/tool wrappers control whether a handler is invoked. Python docs show shipped middleware; individual version support must be pinned. | Good middleware adapter, not universal access to arbitrary LangGraph code. |
| [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence) | Checkpoints, state and recovery. | Useful workflow substrate, not proof of real-time adaptive budgeting; resume and repeated side effects require care. |
| [ACP](https://agentclientprotocol.com/protocol/v1/overview) | JSON-RPC client-agent sessions, updates and cancellation. | Potential editor-side observational bridge; cancellation and event detail depend on implementations. |
| [A2A](https://a2a-protocol.org/latest/specification/) | Agent-to-agent tasks, statuses and cancellation request. Site displayed 1.0.0; release 1.0.1 reported 2026-05-28. | A transport for cooperating agents, not enforcement of remote budgets. |
| [MCP](https://modelcontextprotocol.io/specification/2026-07-28) | Tools/resources for participating hosts; dated specification revision 2026-07-28. | Opt-in awareness, not transparent interception of unrelated tools. |

Coding agents and ADEs combine editor, harness, model and execution environment; their brand name alone does not imply the same hooks in CLI, IDE, SDK and hosted versions. Codex, OpenHands, Cursor, Google ADK, CrewAI and AutoGen are relevant candidates, but their exact control surfaces and versions have not been verified in this pass and must not be marketed as supported. Research priorities are actual lifecycle coverage, context injection, abort semantics and process boundaries, not product counts.
