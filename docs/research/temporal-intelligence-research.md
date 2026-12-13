# Temporal intelligence research

Snapshot 2026-12-13. Papers are research evidence, not product benchmarks. Distinguish task-time forecasting from elapsed time and from progress: tool latency predicts only observed parts of work, while unknown future steps dominate many agent tasks.

- [On the Clock](https://arxiv.org/abs/2610.10833), submitted 2026-10-07: reported that harness timing feedback and enforcement improve deadline adherence in the studied settings; prompt-only budgets were unreliable. External validity to coding agents remains unproven.
- [AgentTime](https://arxiv.org/abs/2610.09944), submitted 2026-10-07, revised 2026-10-08: reports difficulties estimating/controling runtime across agent tasks. Model names and full methodology were not independently checked here; do not reuse its numerical results as our baseline.
- [BAGEN](https://arxiv.org/abs/2606.00198), submitted 2026-05-29: studies budget awareness and interval estimates; token/resource findings do not automatically transfer to wall-clock budgets.
- [AgentBoard](https://arxiv.org/abs/2401.13178), submitted 2024-01-24, revised 2024-12-23: fine-grained progress metric based on task environments. This supports using explicit verifiable milestones, not treating tool calls as progress.
- [MAST](https://arxiv.org/abs/2503.13657), submitted 2025-03-17, revised 2025-10-26: taxonomy of multi-agent failures includes coordination and verification; time is only one contributor.

## Candidate methods, not verified performance
Use exact monotonic elapsed time, recent per-operation duration quantiles and workload-specific empirical distributions with sample counts. Censor incomplete operations rather than record them as successes. Combine known remaining milestones with uncertainty ranges; if no credible task model exists, return unknown, not false precision. A baseline median and conservative percentile should precede advanced survival models or ML. Backtest with temporal train/test splits, report interval coverage, error and subgroup drift; do not train on future runs.

Stuck signals combine repeated normalized action fingerprints, unchanged explicit milestones, repeated failures and extreme operation duration compared with comparable data. Similar actions may be legitimate; output evidence and confidence, not diagnosis. Wall time in human approval or long builds must not imply failure. Compare alerts with labeled traces and measure false positives; reserve-aware escalation begins with advisory guidance, not automatic termination.
