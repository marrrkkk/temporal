# Integration ecosystem

Snapshot 2026-12-13; dates below are document/release dates where known, not inferred introduction dates. Validate implementation versions before use.

| Delivery | Mechanism and strengths | Limits |
|---|---|---|
| In-process SDK | Explicit calls, injectable clock, minimal latency and dependencies. | Application must instrument; cannot see other processes. |
| Framework plugin / middleware | Native lifecycle and around-call APIs, familiar setup. [LangChain](https://docs.langchain.com/oss/python/langchain/middleware/custom) can wrap model/tool handlers; [Claude hooks](https://code.claude.com/docs/en/hooks) can deny some calls. | Framework/version dependent; hooks may omit calls or fail; only gate documented actions. |
| Wrapper | Controls a run or tool callable owned by caller. | Cannot safely force cancellation of arbitrary subprocesses or remote side effects. |
| MCP | [Dated 2026-07-28 spec](https://modelcontextprotocol.io/specification/2026-07-28) offers explicit client/server tool access. | Agent must invoke it; no automatic global visibility or authority. Task support is optional; cancellation is cooperative. |
| CLI | User selects budget/config and starts an instrumented program. | Launching a process does not give internal lifecycle events; OS termination is coarse and unsafe for cleanup. |
| Daemon | Optional shared coordinator for explicitly registered processes. | Authentication, lifecycle, local IPC and consistency cost; no magic interception. Defer until needed. |
| OTel | Standard spans and metrics can correlate durations; [GenAI conventions](https://github.com/open-telemetry/semantic-conventions-genai) are Development, v0.1.0 reported 2026-11-21. | Observability only; not guaranteed timely, complete, lossless or permitted to contain content. |
| ACP / A2A | [ACP](https://agentclientprotocol.com/protocol/v1/overview) relates client and agent; [A2A](https://a2a-protocol.org/latest/specification/) relates cooperating agents. | Different boundaries; negotiation and propagation are explicit, cancellation may not stop remote work. |
| Skill/instruction file | Human-readable guidance to call an available tool or prioritize. | Advisory and injection-sensitive; no reliable observation or enforcement. |
| Private normalized events | Small contract between adapters and core. | Not a public standard; map to OTel where appropriate, do not claim wire compatibility. |

No background process, MCP server, or prompt can automatically monitor or control arbitrary model calls. Active control requires a native supported hook, a caller-owned wrapper, or cooperation at a runtime boundary. Security policies take precedence over temporal optimization.
