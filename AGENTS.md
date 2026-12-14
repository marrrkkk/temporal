# Repository engineering rules

These rules apply repository-wide to people and coding agents. Read them before editing. Use the [master prompt](docs/MASTER_PROMPT.md) for phase-by-phase execution and the [documentation](docs/index.md) for product scope. This repository starts documentation-only: create source, tooling, and packages only when the authorized phase needs them.

## Structure and dependency boundaries

- Organize code by responsibility: core time/budget state and policy, prediction/detection, host adapters, and optional I/O integrations. Keep a small public entry point; do not expose internals just to make tests or adapters easier to write.
- Dependencies point inward: adapters call the core; the core never imports adapters, provider SDKs, exporters, or persistence. Keep clocks and other host effects behind narrow injected interfaces. Map host-specific payloads at the adapter boundary instead of letting them spread through the core.
- Keep tests discoverable by the module they cover. Use shared fixtures for cross-language contracts; keep benchmarks separate from correctness tests and out of runtime dependencies. Follow the selected language’s conventions and the existing layout rather than creating parallel folder patterns.

## Clean code and file size

- A file or module owns one cohesive responsibility. Aim for hand-written source files of 250 lines or fewer. Do not add or grow one beyond 400 lines (including comments and blank lines) without recording why a cohesive split is worse in the change notes or decision record. Generated files, fixtures, lockfiles, and documentation are exempt from the numeric limits; keep them navigable. Split by responsibility, not by arbitrary line count or into trivial wrapper files.
- Prefer small, named functions, explicit typed contracts, clear control flow, and predictable errors. Use consistent names for the same concept across code, tests, and docs. Make units visible (`deadlineUtc`, `elapsedNs`, `timeoutMs`); never mix clock domains or duration units implicitly. Comments explain intent, invariants, and trade-offs, not what the code already says.
- Reuse existing patterns and centralize genuinely shared logic or contracts. Avoid generic `utils` dumping grounds, speculative abstractions, unrelated refactors, and formatting churn. Use the repository’s chosen formatter, linter, and type checker; do not add competing tools or bypass checks to make a change pass.

## Configuration and performance

- Do not hardcode secrets, machine-specific paths, endpoints, provider/model selections, or workload-dependent thresholds. Pass policy and deployment choices through validated configuration at the boundary; use one source of truth for defaults and reject invalid values clearly. Keep secrets outside version control, fixtures, and logs.
- Hardcode a value only when it is genuinely fixed (such as a unit conversion, protocol invariant, or security ceiling) or an explicit, supported default. Name non-obvious constants, record their units and rationale, and test behavior if correctness depends on them. Do not make every literal a setting or read environment variables in the core.
- Keep the decision path bounded and free of I/O. Do not introduce background polling, unbounded caches, large dependencies, or per-event serialization by default. Measure whole-host cost before adding an optimization or changing performance-sensitive behavior; use the [benchmark plan](docs/plans/testing-and-benchmarking.md).

- Follow the [Codespaces free-tier workflow](docs/plans/codespaces-free-tier.md) for all build, test, benchmark and release-preparation work. Use one 2-core space by default, confirm free quota and overage controls before starting, and save then explicitly stop it when not in use. Do not increase spending limits or bypass idle timeouts.

## Git and pull requests

- Never commit or push directly to `main`. Create a short-lived branch from up-to-date `main` for each change and open a pull request targeting `main`. Apply this to code, docs, configuration, and tests. Do not bypass required reviews or checks.
- Commit each completed, coherent change as a small, reviewable unit; do not accumulate a phase or unrelated work into one large commit. Include the tests and docs needed for that change together. Review the staged diff and leave unrelated work out.
- Use scoped Conventional Commits for commit subjects and PR titles: `type(scope): summary`, with an imperative summary. For example: `feat(core): track deadline reserves`, `fix(adapter): handle missing end events`, `test(clock): cover wall-clock jumps`, or `docs(workflow): define squash merge rules`.
- Keep each PR focused on one independently reviewable outcome. Split large work into ordered PRs that each leave `main` healthy. Include what changed, why, and what checks ran. A phase may span multiple PRs; do not use one PR for the entire phase.
- Merge into `main` only through GitHub **Squash and merge**, after the required checks and reviews pass and merge authorization is given. Keep the final subject in the form `type(scope): summary (#123)`, with the actual PR number as the final suffix. Keep GitHub’s suffix if it is present; if you supply a custom squash title, include it exactly once. Never strip it. The squash makes one commit per small PR on `main`; the branch still uses small commits during development.
- Once the repository is hosted on GitHub, configure squash-only merges and a branch rule requiring PRs on `main` where the plan and permissions allow. If enforcement is unavailable, follow the workflow manually; do not treat the absence of a rule as permission to bypass it.

## Before handing off a change

- Check dependency direction, file size, configuration, and consistency with nearby code. Add or update tests with behavior changes, including relevant boundary and failure cases. Use fake clocks and deterministic fixtures where possible.
- Run the relevant formatter, lint, type, and test checks when those tools exist; use the current phase’s acceptance criteria. Report what ran and anything unverified. Keep docs and compatibility claims in sync; record changes to public contracts and lasting exceptions in the [decision record](docs/decisions/architecture-decisions.md).
