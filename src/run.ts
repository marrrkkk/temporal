import { EventTracker } from './events.ts';
import { evaluateAdmission } from './policy.ts';
import {
  DEFAULT_CAPABILITIES,
  type Candidate,
  type Capabilities,
  type Decision,
  type DecisionOutcome,
  type OperationEstimate,
  type PolicyMode,
  type RunConfig,
  type RunHandle,
  type RunLimits,
  type RunStatus,
  type RunSummary,
  type TemporalEvent,
  type TemporalSnapshot,
} from './types.ts';
import type { Clock } from './clock.ts';

const RUN_STATUSES: readonly RunStatus[] = ['completed', 'incomplete', 'failed', 'cancelled'];
const MODES: readonly PolicyMode[] = ['observe', 'advise', 'enforce'];
const MAX_DECISION_RECORDS = 4096;

function requirePositiveInt(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return value;
}

interface DecisionRecord {
  action: Decision['action'];
  enforceable: boolean;
  reported: boolean;
}

/** One run's budget lifecycle: clock anchoring, snapshots, policy, finish. */
export class TemporalRun implements RunHandle {
  readonly runId: string;
  readonly #clock: Clock;
  readonly #monoStartMs: number;
  readonly #monoDeadlineMs: number;
  readonly #totalMs: number;
  readonly #reserveMs: number;
  readonly #deadlineUtcMs: number | null;
  readonly #mode: PolicyMode;
  readonly #minSamples: number;
  readonly #totalMilestones: number | null;
  readonly #stuckNoProgressMs: number | null;
  readonly #tracker: EventTracker;

  #finished: RunSummary | null = null;
  #status: RunStatus | null = null;
  #prevWallMs: number;
  #prevMonoMs: number;
  #wallJumpCount = 0;

  readonly #decisions = new Map<string, DecisionRecord>();
  readonly #decisionOrder: string[] = [];
  #decisionSeq = 0;
  #proposed = 0;
  #appliedCount = 0;
  #enforceableCount = 0;

  /** Set by the registry so a finished run frees its slot exactly once. */
  onFinish: (() => void) | null = null;

  constructor(config: RunConfig, clock: Clock) {
    if (typeof config?.runId !== 'string' || config.runId.length === 0 || config.runId.length > 128) {
      throw new RangeError('runId must be a non-empty string of at most 128 chars');
    }
    const hasTotal = config.totalBudgetMs !== undefined;
    const hasDeadline = config.deadlineUtcMs !== undefined;
    if (hasTotal === hasDeadline) {
      throw new RangeError('exactly one of totalBudgetMs or deadlineUtcMs is required');
    }

    const wall0 = clock.nowWallMs();
    const mono0 = clock.nowMonoMs();
    let totalMs: number;
    if (hasTotal) {
      totalMs = config.totalBudgetMs!;
      if (!Number.isFinite(totalMs) || totalMs <= 0) {
        throw new RangeError('totalBudgetMs must be finite and > 0');
      }
    } else {
      if (!Number.isFinite(config.deadlineUtcMs!)) {
        throw new RangeError('deadlineUtcMs must be finite');
      }
      totalMs = Math.max(0, config.deadlineUtcMs! - wall0);
    }

    const reserveMs = config.reserveMs ?? 0;
    if (!Number.isFinite(reserveMs) || reserveMs < 0) {
      throw new RangeError('reserveMs must be finite and >= 0');
    }
    if (reserveMs > totalMs && totalMs > 0) {
      throw new RangeError('reserveMs must not exceed the total budget');
    }

    const mode = config.mode ?? 'observe';
    if (!MODES.includes(mode)) throw new RangeError(`invalid mode: ${String(mode)}`);

    const limits: RunLimits = {
      maxOpenOperations: requirePositiveInt(config.limits?.maxOpenOperations ?? 1024, 'maxOpenOperations'),
      dedupeWindow: requirePositiveInt(config.limits?.dedupeWindow ?? 4096, 'dedupeWindow'),
      samplesPerClass: requirePositiveInt(config.limits?.samplesPerClass ?? 256, 'samplesPerClass'),
      maxClasses: requirePositiveInt(config.limits?.maxClasses ?? 64, 'maxClasses'),
    };
    const minSamples = requirePositiveInt(config.minEstimateSamples ?? 5, 'minEstimateSamples');
    const totalMilestones =
      config.totalMilestones === undefined ? null : requirePositiveInt(config.totalMilestones, 'totalMilestones');
    const stuckNoProgressMs =
      config.stuckNoProgressMs === undefined
        ? null
        : (() => {
            if (!Number.isFinite(config.stuckNoProgressMs) || config.stuckNoProgressMs <= 0) {
              throw new RangeError('stuckNoProgressMs must be finite and > 0');
            }
            return config.stuckNoProgressMs;
          })();
    const stuckRepeatThreshold = requirePositiveInt(
      config.stuckRepeatThreshold ?? 5,
      'stuckRepeatThreshold',
    );

    this.runId = config.runId;
    this.#clock = clock;
    this.#monoStartMs = mono0;
    this.#totalMs = totalMs;
    this.#monoDeadlineMs = mono0 + totalMs;
    // A zero-length (already expired) budget clamps the reserve; there is nothing to protect.
    this.#reserveMs = Math.min(reserveMs, totalMs);
    this.#deadlineUtcMs = hasDeadline ? config.deadlineUtcMs! : wall0 + totalMs;
    this.#mode = mode;
    this.#minSamples = minSamples;
    this.#totalMilestones = totalMilestones;
    this.#stuckNoProgressMs = stuckNoProgressMs;
    this.#prevWallMs = wall0;
    this.#prevMonoMs = mono0;
    this.#tracker = new EventTracker({
      runId: config.runId,
      limits,
      minSamples,
      stuckRepeatThreshold,
      monoStartMs: mono0,
    });
  }

  /** Detect wall-clock jumps by divergence from monotonic progress; budget unaffected. */
  #checkClock(): void {
    const wall = this.#clock.nowWallMs();
    const mono = this.#clock.nowMonoMs();
    const wallDelta = wall - this.#prevWallMs;
    const monoDelta = mono - this.#prevMonoMs;
    if (Math.abs(wallDelta - monoDelta) > 1_000) this.#wallJumpCount++;
    this.#prevWallMs = wall;
    this.#prevMonoMs = mono;
  }

  #remaining(nowMonoMs: number): number {
    return Math.max(0, this.#monoDeadlineMs - nowMonoMs);
  }

  observe(event: TemporalEvent): void {
    if (this.#finished) {
      this.#tracker.coverage.lateEvents++;
      return;
    }
    this.#checkClock();
    this.#tracker.observe(event, this.#clock.nowMonoMs());
  }

  estimateFor(operationClass: string): OperationEstimate {
    return this.#tracker.estimateFor(operationClass);
  }

  snapshot(): TemporalSnapshot {
    this.#checkClock();
    const now = this.#clock.nowMonoMs();
    const elapsedMs = Math.max(0, now - this.#monoStartMs);
    const remainingMs = this.#remaining(now);
    const workAllowanceMs = Math.max(0, remainingMs - this.#reserveMs);
    const signals = this.#tracker.stuckSignals(now, this.#stuckNoProgressMs, this.#finished !== null);
    return {
      runId: this.runId,
      phase: this.#finished ? 'finished' : workAllowanceMs <= 0 ? 'finalizing' : 'working',
      status: this.#status,
      elapsedMs,
      remainingMs,
      workAllowanceMs,
      reserveMs: this.#reserveMs,
      deadlineUtcMs: this.#deadlineUtcMs,
      expired: remainingMs <= 0,
      cancelRecommended: remainingMs <= 0 && !this.#finished,
      wallJumpCount: this.#wallJumpCount,
      estimate: this.#tracker.runEstimate(this.#totalMilestones, this.#minSamples),
      stuck: { suspected: signals.length > 0, signals },
      coverage: { ...this.#tracker.coverage, openOperations: this.#tracker.openOperationCount() },
    };
  }

  decide(candidate: Candidate, capabilities: Capabilities = DEFAULT_CAPABILITIES): Decision {
    if (!candidate || typeof candidate.operationId !== 'string' || candidate.operationId.length === 0) {
      throw new TypeError('candidate.operationId must be a non-empty string');
    }
    if (candidate.classification !== 'optional' && candidate.classification !== 'required') {
      throw new TypeError("candidate.classification must be 'optional' or 'required'");
    }
    if (
      candidate.expectedMs !== undefined &&
      (!Number.isFinite(candidate.expectedMs) || candidate.expectedMs < 0)
    ) {
      throw new RangeError('candidate.expectedMs must be finite and >= 0');
    }

    this.#checkClock();
    const now = this.#clock.nowMonoMs();
    const remainingMs = this.#remaining(now);
    const workAllowanceMs = Math.max(0, remainingMs - this.#reserveMs);

    let expectedMs = candidate.expectedMs ?? null;
    let estimateState: 'known' | 'unknown' = 'unknown';
    if (expectedMs === null && candidate.operationClass) {
      const est = this.#tracker.estimateFor(candidate.operationClass);
      if (est.state === 'known') {
        expectedMs = est.p90Ms;
        estimateState = 'known';
      }
    } else if (expectedMs !== null) {
      estimateState = 'known';
    }

    const id = `${this.runId}#${++this.#decisionSeq}`;
    let result: { action: Decision['action']; enforceable: boolean; reason: string };
    if (this.#finished) {
      result = { action: 'advise', enforceable: false, reason: 'run_finished' };
    } else {
      result = evaluateAdmission({
        remainingMs,
        workAllowanceMs,
        expired: remainingMs <= 0,
        classification: candidate.classification,
        expectedMs,
        mode: this.#mode,
        gateSupported: capabilities.gateNewWork === 'supported',
      });
    }

    this.#proposed++;
    if (result.enforceable) this.#enforceableCount++;
    this.#decisions.set(id, { action: result.action, enforceable: result.enforceable, reported: false });
    this.#decisionOrder.push(id);
    if (this.#decisionOrder.length > MAX_DECISION_RECORDS) {
      this.#decisions.delete(this.#decisionOrder.shift()!);
    }

    return {
      decisionId: id,
      action: result.action,
      enforceable: result.enforceable,
      applied: false,
      reason: result.reason,
      evidence: { remainingMs, workAllowanceMs, expectedMs, estimateState },
    };
  }

  reportOutcome(decisionId: string, outcome: DecisionOutcome): boolean {
    const record = this.#decisions.get(decisionId);
    if (!record || record.reported) return false;
    record.reported = true;
    if (outcome === 'applied') this.#appliedCount++;
    return true;
  }

  finish(status: RunStatus): RunSummary {
    if (this.#finished) return this.#finished;
    if (!RUN_STATUSES.includes(status)) {
      throw new RangeError(`invalid run status: ${String(status)}`);
    }
    this.#checkClock();
    const now = this.#clock.nowMonoMs();
    const elapsedMs = Math.max(0, now - this.#monoStartMs);
    const remainingMs = this.#remaining(now);
    const reserveUsedMs = Math.min(
      this.#reserveMs,
      Math.max(0, elapsedMs - (this.#totalMs - this.#reserveMs)),
    );
    const signals = this.#tracker.stuckSignals(now, this.#stuckNoProgressMs, false);
    this.#status = status;
    this.#finished = {
      runId: this.runId,
      status,
      elapsedMs,
      remainingMs,
      reserveUsedMs,
      deadlineUtcMs: this.#deadlineUtcMs,
      expiredAtFinish: remainingMs <= 0,
      coverage: { ...this.#tracker.coverage, openOperations: this.#tracker.openOperationCount() },
      decisions: {
        proposed: this.#proposed,
        applied: this.#appliedCount,
        enforceable: this.#enforceableCount,
      },
      stuckSuspected: signals.length > 0,
      estimateState: this.#tracker.runEstimate(this.#totalMilestones, this.#minSamples).state,
    };
    this.#tracker.clearOpenOperations();
    this.onFinish?.();
    return this.#finished;
  }
}

export function createRun(config: RunConfig, clock: Clock): TemporalRun {
  return new TemporalRun(config, clock);
}
