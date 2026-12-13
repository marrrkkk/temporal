import type { Clock } from './clock.ts';

/**
 * Local cooperating-harness coordinator for parent/child budgets.
 *
 * Semantics (see docs/architecture/time-and-budget-model.md):
 * - A child deadline must not exceed the parent *work* deadline
 *   (parent deadline minus its finalization reserve).
 * - Parallel children share one wall-clock horizon; their durations are
 *   never summed as elapsed time.
 * - Aggregate effort (agent-seconds) is a separate quota tracked here with
 *   atomic reservations and idempotent operation IDs.
 * - Lease expiry orphans a child visibly and reclaims its reservation; the
 *   child process may still be running elsewhere — expiry never claims it
 *   was stopped. There is no distributed-hard-quota claim.
 */
export interface CoordinatorConfig {
  parentRunId: string;
  totalBudgetMs: number;
  reserveMs?: number;
  /** Aggregate agent-seconds quota; omit for wall-clock-only coordination. */
  effortBudgetMs?: number;
  /** Reservation lease; defaults to each child's allocated duration. */
  leaseMs?: number;
  clock: Clock;
}

export interface SpawnChildRequest {
  childRunId: string;
  /** Idempotency key: retries with the same ID return the original allocation. */
  operationId: string;
  durationMs: number;
  /** Agent-seconds to reserve; required when an effort budget is configured. */
  effortMs?: number;
}

export interface ChildAllocation {
  childRunId: string;
  operationId: string;
  /** Absolute monotonic deadline for the child run's own clock origin translation. */
  deadlineMonoMs: number;
  durationMs: number;
  effortReservationMs: number;
  leaseExpiresMonoMs: number;
  idempotentReplay: boolean;
}

export interface CoordinatorSnapshot {
  parentRunId: string;
  elapsedMs: number;
  remainingMs: number;
  workAllowanceMs: number;
  children: { active: number; completed: number; orphaned: number };
  effort: {
    budgetMs: number | null;
    reservedMs: number;
    usedMs: number;
    availableMs: number | null;
  };
}

type ChildState = 'active' | 'completed' | 'orphaned';

interface ChildRecord extends Omit<ChildAllocation, 'idempotentReplay'> {
  state: ChildState;
}

export class BudgetCoordinator {
  readonly #parentRunId: string;
  readonly #clock: Clock;
  readonly #monoStartMs: number;
  readonly #workDeadlineMonoMs: number;
  readonly #totalMs: number;
  readonly #reserveMs: number;
  readonly #effortBudgetMs: number | null;
  readonly #leaseMs: number | null;
  readonly #byOperation = new Map<string, ChildRecord>();
  readonly #byChild = new Map<string, ChildRecord>();
  #usedEffortMs = 0;

  constructor(config: CoordinatorConfig) {
    if (typeof config?.parentRunId !== 'string' || config.parentRunId.length === 0) {
      throw new RangeError('parentRunId must be a non-empty string');
    }
    if (!Number.isFinite(config.totalBudgetMs) || config.totalBudgetMs <= 0) {
      throw new RangeError('totalBudgetMs must be finite and > 0');
    }
    const reserveMs = config.reserveMs ?? 0;
    if (!Number.isFinite(reserveMs) || reserveMs < 0 || reserveMs > config.totalBudgetMs) {
      throw new RangeError('reserveMs must be within [0, totalBudgetMs]');
    }
    if (
      config.effortBudgetMs !== undefined &&
      (!Number.isFinite(config.effortBudgetMs) || config.effortBudgetMs <= 0)
    ) {
      throw new RangeError('effortBudgetMs must be finite and > 0');
    }
    if (config.leaseMs !== undefined && (!Number.isFinite(config.leaseMs) || config.leaseMs <= 0)) {
      throw new RangeError('leaseMs must be finite and > 0');
    }
    if (!config.clock) throw new RangeError('clock is required');

    this.#parentRunId = config.parentRunId;
    this.#clock = config.clock;
    this.#monoStartMs = config.clock.nowMonoMs();
    this.#totalMs = config.totalBudgetMs;
    this.#reserveMs = reserveMs;
    this.#workDeadlineMonoMs = this.#monoStartMs + config.totalBudgetMs - reserveMs;
    this.#effortBudgetMs = config.effortBudgetMs ?? null;
    this.#leaseMs = config.leaseMs ?? null;
  }

  spawnChild(request: SpawnChildRequest): ChildAllocation {
    if (typeof request.childRunId !== 'string' || request.childRunId.length === 0) {
      throw new RangeError('childRunId must be a non-empty string');
    }
    if (typeof request.operationId !== 'string' || request.operationId.length === 0) {
      throw new RangeError('operationId must be a non-empty string');
    }
    const existing = this.#byOperation.get(request.operationId);
    if (existing) return { ...existing, idempotentReplay: true };

    if (!Number.isFinite(request.durationMs) || request.durationMs <= 0) {
      throw new RangeError('durationMs must be finite and > 0');
    }
    const now = this.#clock.nowMonoMs();
    const deadlineMonoMs = now + request.durationMs;
    if (deadlineMonoMs > this.#workDeadlineMonoMs) {
      throw new RangeError(
        `child deadline ${deadlineMonoMs} exceeds parent work deadline ${this.#workDeadlineMonoMs}`,
      );
    }
    if (this.#byChild.has(request.childRunId)) {
      throw new RangeError(`childRunId already allocated: ${request.childRunId}`);
    }

    let effortReservationMs = 0;
    if (this.#effortBudgetMs !== null) {
      effortReservationMs = request.effortMs ?? 0;
      if (!Number.isFinite(effortReservationMs) || effortReservationMs < 0) {
        throw new RangeError('effortMs must be finite and >= 0');
      }
      if (this.#committedEffortMs() + effortReservationMs > this.#effortBudgetMs) {
        throw new RangeError(
          `effort budget exhausted: committed ${this.#committedEffortMs()} + ${effortReservationMs} > ${this.#effortBudgetMs}`,
        );
      }
    }

    const record: ChildRecord = {
      childRunId: request.childRunId,
      operationId: request.operationId,
      deadlineMonoMs,
      durationMs: request.durationMs,
      effortReservationMs,
      leaseExpiresMonoMs: now + (this.#leaseMs ?? request.durationMs),
      state: 'active',
    };
    this.#byOperation.set(request.operationId, record);
    this.#byChild.set(request.childRunId, record);
    return { ...record, idempotentReplay: false };
  }

  /**
   * Release a child's reservation. `actualEffortMs` defaults to the reserved
   * amount. Returns false for unknown, already-released, or orphaned children.
   */
  releaseChild(childRunId: string, actualEffortMs?: number): boolean {
    const record = this.#byChild.get(childRunId);
    if (!record || record.state !== 'active') return false;
    const actual = actualEffortMs ?? record.effortReservationMs;
    if (!Number.isFinite(actual) || actual < 0) {
      throw new RangeError('actualEffortMs must be finite and >= 0');
    }
    record.state = 'completed';
    this.#usedEffortMs += actual;
    return true;
  }

  /** Orphan children whose leases passed; returns their IDs. Effort is reclaimed. */
  expireLeases(): string[] {
    const now = this.#clock.nowMonoMs();
    const expired: string[] = [];
    for (const record of this.#byChild.values()) {
      if (record.state === 'active' && now > record.leaseExpiresMonoMs) {
        record.state = 'orphaned';
        expired.push(record.childRunId);
      }
    }
    return expired;
  }

  #committedEffortMs(): number {
    let reserved = 0;
    for (const record of this.#byChild.values()) {
      if (record.state === 'active') reserved += record.effortReservationMs;
    }
    return reserved + this.#usedEffortMs;
  }

  snapshot(): CoordinatorSnapshot {
    const now = this.#clock.nowMonoMs();
    let active = 0;
    let completed = 0;
    let orphaned = 0;
    let reservedMs = 0;
    for (const record of this.#byChild.values()) {
      if (record.state === 'active') {
        active++;
        reservedMs += record.effortReservationMs;
      } else if (record.state === 'completed') completed++;
      else orphaned++;
    }
    const remainingMs = Math.max(0, this.#monoStartMs + this.#totalMs - now);
    return {
      parentRunId: this.#parentRunId,
      elapsedMs: Math.max(0, now - this.#monoStartMs),
      remainingMs,
      workAllowanceMs: Math.max(0, remainingMs - this.#reserveMs),
      children: { active, completed, orphaned },
      effort: {
        budgetMs: this.#effortBudgetMs,
        reservedMs,
        usedMs: this.#usedEffortMs,
        availableMs:
          this.#effortBudgetMs === null
            ? null
            : Math.max(0, this.#effortBudgetMs - reservedMs - this.#usedEffortMs),
      },
    };
  }
}
