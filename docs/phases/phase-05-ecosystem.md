# Phase 05 — ecosystem

## Objective and scope
Make proven integrations maintainable and discoverable; optional interoperability features are evidence-driven, not prerequisites for basic runtime use.

## Prerequisites and deliverables
Earlier gates and actual user demand; supported-version policy, open-source license and maintainers. Candidate deliverables: release packages, security documentation, optional OTel mapping, optional explicit MCP snapshot tool, and contribution/adapter guide. Decide each separately.

## Ordered tasks
1. Validate package naming, licenses, version support and reproducible release process.
2. Test clean offline installation and removal across supported platforms.
3. Prototype opt-in standards mapping against pinned versions and ensure no sensitive default exports.
4. Add protocol conformance and compatibility tests only for features actually shipped.

## Acceptance and tests
Fresh users run a documented local example without cloud, Docker, daemon or paid key; adapter compatibility and limitations are explicit. Security review and dependency/license audit pass; export is disabled by default. Release smoke tests and offline/privacy checks pass.

## Risks and exit
Maintenance and standards churn may overwhelm a small project; MCP cannot intercept other tools and telemetry is not enforcement. Exit when a named maintainer, tested release procedure, user-facing docs and sustainable support policy exist; otherwise delay publication.
