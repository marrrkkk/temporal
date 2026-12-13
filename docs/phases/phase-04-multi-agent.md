# Phase 04 — multi-agent budgets

## Objective and scope
Prototype cooperative parent/child deadlines and shared effort reservations with an explicit authority; no claim to control arbitrary remote agents.

## Prerequisites and deliverables
Single-agent adapter correctness and concurrency evidence; defined wall-clock versus agent-seconds semantics; test harness with parallel children, trusted coordinator prototype only if necessary, and decision on local IPC threat model.

## Ordered tasks
1. Model parent deadline/reserve and child deadline bound; map supported handoff and completion events.
2. Add atomic, idempotent reservations for aggregate effort as a separate quota, with leases and explicit release.
3. Exercise parallel paths, late completions, cancellation, crashes and clock skew; validate recovery and report missing acknowledgments.
4. Evaluate optional protocol propagation only with cooperating peers; document unknown and partial guarantees.

## Acceptance and tests
Simulated interleavings prove no coordinator-side double allocation and no child deadline exceeds parent at issuance. Parallel wall time is not summed; unfinished work and orphaned reservations are visible. Partition tests show remote processes can continue and are never described as forcibly stopped. Compare timing and task quality against uncoordinated baseline.

## Risks and exit
No globally hard quota without authoritative admission, arbitrary process cancellation or synchronized clocks. Exit only with an understandable consistency model, security review and measured benefit; defer distributed operation if these fail.
