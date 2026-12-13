# Phase 03 — adapters

## Objectives and scope
Expand to one additional host ecosystem only if phase 02 demonstrates value and users need it. Establish a shared capability/contract suite, not a promise of universal compatibility.

## Prerequisites and deliverables
Phase 02 integration data; decision on the new host’s in-process implementation (pure Python or measured native extension for CPython); versioned fixtures, second adapter and accurate compatibility matrix. No automatic daemon or protocol standard.

## Ordered tasks
1. Select the next host using demand, supported hooks, maintenance and privacy evidence.
2. Reuse or port the core only after running shared fixtures and comparing same-host overhead. Consider an out-of-process bridge only for hosts with no practical in-process seam.
3. Map lifecycle, guidance and supported enforcement; implement precise degradation for missing features.
4. Run shared contract fixtures and actual-host tests; publish install/uninstall instructions.

## Acceptance and tests
Identical budget fixtures produce consistent decisions across implementations; unsupported actions remain advisory. Test upgrades, callback loss, malformed events, cancellation, concurrent runs, secrets and no-network mode. Measure onboarding steps and overhead against the first adapter and host baseline.

## Risks and exit
Cross-language drift, breaking upstream releases and false support claims. Exit with tested version ranges, clear maintenance ownership and evidence that second-host support is worth its cost; otherwise defer.
