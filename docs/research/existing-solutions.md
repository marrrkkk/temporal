# Existing solutions and comparison

Snapshot 2026-12-13; documentation is undated unless stated. This is a scoped comparison of documented features, not a claim that an entire product lacks them.

| Category and source | Verified capability | Difference / implication |
|---|---|---|
| [Temporal workflow timeouts](https://docs.temporal.io/encyclopedia/detecting-workflow-failures) | Execution, run and workflow-task timeouts and durable orchestration; page updated 2026-07-07, not feature introduction date. | Durable workflow substrate with operational infrastructure; timeouts alone do not create agent remaining-work estimates or finalization reserves. |
| [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence) | Checkpointed graph execution and resumption. | A checkpoint is not semantic progress; repeated side effects need idempotency. |
| [LangChain built-in middleware](https://docs.langchain.com/oss/python/langchain/middleware/built-in) | Model/tool limits, retry and routing middleware. | Counters and retries are helpful baselines; deadline-aware prediction must be separately tested. |
| [OpenAI agent running](https://openai.github.io/openai-agents-python/running_agents/) | Turn limits and error handling, plus documented durable execution integrations. | A turn limit is not elapsed time; a graceful result path can help but cannot undo completed tool effects. |
| [Langfuse](https://github.com/langfuse/langfuse) | Open-source observability, tracing and self-hosting; repository README describes default telemetry and opt-out. | Retrospective traces can supply measurements; a separate collector is not required by this proposal. License and deployment options need rechecking before reuse. |
| [OpenTelemetry GenAI](https://github.com/open-telemetry/semantic-conventions-genai) | Developing conventions for agent/model/tool traces and duration measurements; v0.1.0 reported 2026-11-21. | Interoperable observations, but evolving conventions are not a deadline policy or a control plane. |

The differentiated hypothesis is a closed loop: calibrated remaining-work estimates plus reserve-aware decisions through adapters that declare enforceable capabilities. The research does not establish novelty against every product or superiority in practice. Compare against no integration, timeout, turn cap and observability-only baselines before claiming value. OpenHands stuck detection was not verified and should not be characterized as absent.
