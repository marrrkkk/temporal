# Security policy

`temporal` runs in-process with local-only defaults: no network, no
telemetry, no persistence, and no exporter in the default path. Raw
prompts, tool arguments/results, code, and secrets are never stored by
the core (see `docs/architecture/security-and-privacy.md`); host events
are validated and bounded, and temporal decisions are **not** a security
boundary — host authorization remains authoritative.

## Reporting

Report vulnerabilities privately via GitHub Security Advisories on this
repository (preferred) rather than public issues. Include affected
version/commit, reproduction steps, and impact. There is no paid bug
bounty; maintainers will acknowledge and coordinate disclosure.
