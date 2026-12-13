# Event protocol

Internal proposal, not an industry standard or finalized public wire protocol. Use existing host events and optional [OTel GenAI conventions](https://github.com/open-telemetry/semantic-conventions-genai) when a mapping exists. GenAI conventions are Development and version-sensitive. No required collector.

Envelope fields: `schema_version`, opaque `event_id`, `run_id`, optional `parent_run_id`, `operation_id`, `kind`, `source`, per-source `sequence`, optional `wall_time_utc`, monotonic `elapsed_ns` relative to the same clock origin, and a typed minimal `attributes` object. Do not compare monotonic values across machines/process origins. Opaque IDs should not embed user identifiers; exclude prompts, tool arguments and output by default.

Proposed kinds: `run.start/end`, `model.start/end`, `tool.start/end`, `handoff`, `child.start/end`, `progress`, `budget.changed`, `decision.proposed/applied`, `cancel.requested/acknowledged`. Start/end carry status, attempt and correlation identity when host supplies them; unavailable fields remain unknown. An `end` may arrive without `start` and a start without an end. Timestamps reflect observed receipt unless host explicitly supplies trustworthy source timestamps.

Contract: consumers tolerate unknown optional fields and unknown event kinds, deduplicate by source plus event ID, and never assume a total order across sources. Per-source sequence gaps, late events and loss are observable; no exactly-once delivery or durable order is promised. Untrusted input must be size-bounded and validated; reject unsupported major versions, permit additive minor changes. No content-derived fingerprint is exported without explicit consent.

Example (illustrative):
```json
{"schema_version":"0.1","event_id":"e2","run_id":"r1","operation_id":"o1","kind":"tool.end","source":"adapter","sequence":2,"elapsed_ns":1250000000,"attributes":{"status":"ok","attempt":1}}
```
Mapping is best effort: OTel trace/span IDs can be correlated, but local budget and decision fields remain project-specific and must not be represented as standardized attributes. Version fixtures and privacy tests before publishing any schema.
