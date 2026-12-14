import { DurationEstimator, DurationSamples } from './estimate.ts';
import type {
  Coverage,
  OperationEstimate,
  RunEstimate,
  RunLimits,
  StuckSignal,
  TemporalEvent,
} from './types.ts';

const START_KINDS = new Set(['run.start', 'model.start', 'tool.start', 'child.start']);
const END_KINDS = new Set(['run.end', 'model.end', 'tool.end', 'child.end']);
const KNOWN_KINDS = new Set([
  ...START_KINDS,
  ...END_KINDS,
  'progress',
  'handoff',
  'budget.changed',
  'cancel.requested',
  'cancel.acknowledged',
]);
const MAX_ERROR_KEYS = 4096;
const MAX_SIGNALS = 3;

interface OpenOperation {
  startMonoMs: number;
  operationClass: string;
}

export interface TrackerOptions {
  runId: string;
  limits: RunLimits;
  minSamples: number;
  stuckRepeatThreshold: number;
  monoStartMs: number;
}

/**
 * Bounded event intake for one run: validation, dedupe, per-source sequence
 * tracking, open-operation and milestone state, duration samples, and
 * coverage counters. Untrusted input never throws and is never retained
 * beyond the bounded structures here.
 */
export class EventTracker {
  readonly coverage: Coverage = {
    eventsAccepted: 0,
    duplicateEvents: 0,
    invalidEvents: 0,
    unknownKinds: 0,
    missingStarts: 0,
    duplicateStarts: 0,
    sequenceGaps: 0,
    lateEvents: 0,
    openOperations: 0,
    overflowEvents: 0,
  };

  readonly #runId: string;
  readonly #limits: RunLimits;
  readonly #stuckRepeatThreshold: number;
  readonly #openOps = new Map<string, OpenOperation>();
  readonly #dedupe = new Set<string>();
  readonly #dedupeOrder: string[] = [];
  readonly #lastSeqBySource = new Map<string, number>();
  readonly #estimator: DurationEstimator;
  readonly #milestoneSamples: DurationSamples;
  readonly #completedMilestones = new Set<string>();
  readonly #errorsByKey = new Map<string, number>();
  #lastMilestoneMonoMs: number;

  constructor(options: TrackerOptions) {
    this.#runId = options.runId;
    this.#limits = options.limits;
    this.#stuckRepeatThreshold = options.stuckRepeatThreshold;
    this.#estimator = new DurationEstimator(
      options.limits.samplesPerClass,
      options.limits.maxClasses,
      options.minSamples,
    );
    this.#milestoneSamples = new DurationSamples(options.limits.samplesPerClass);
    this.#lastMilestoneMonoMs = options.monoStartMs;
  }

  observe(event: TemporalEvent, nowMonoMs: number): void {
    const cov = this.coverage;
    try {
      if (!this.#isValidEvent(event)) {
        cov.invalidEvents++;
        return;
      }
      const key = `${event.source}\u0000${event.eventId}`;
      if (this.#dedupe.has(key)) {
        cov.duplicateEvents++;
        return;
      }
      this.#rememberDedupe(key);
      this.#trackSequence(event);
      cov.eventsAccepted++;

      if (!KNOWN_KINDS.has(event.kind)) {
        cov.unknownKinds++;
        return;
      }
      if (START_KINDS.has(event.kind)) this.#onStart(event, nowMonoMs);
      else if (END_KINDS.has(event.kind)) this.#onEnd(event, nowMonoMs);
      else if (event.kind === 'progress') this.#onProgress(event, nowMonoMs);
    } catch {
      cov.invalidEvents++;
    }
  }

  openOperationCount(): number {
    return this.#openOps.size;
  }

  /** Coverage copy with estimator class-cap overflow folded into overflowEvents. */
  coverageSnapshot(): Coverage {
    return {
      ...this.coverage,
      openOperations: this.#openOps.size,
      overflowEvents: this.coverage.overflowEvents + this.#estimator.overflowAdds,
    };
  }

  clearOpenOperations(): void {
    this.#openOps.clear();
  }

  estimateFor(operationClass: string): OperationEstimate {
    if (typeof operationClass !== 'string' || operationClass.length === 0) {
      return { state: 'unknown', reason: 'insufficient_samples', samples: 0 };
    }
    return this.#estimator.estimate(operationClass);
  }

  runEstimate(totalMilestones: number | null, minSamples: number): RunEstimate {
    if (totalMilestones === null) return { state: 'unknown', reason: 'no_plan' };
    const completed = this.#completedMilestones.size;
    if (completed === 0) return { state: 'unknown', reason: 'no_progress' };
    if (this.#milestoneSamples.count < minSamples) {
      return { state: 'unknown', reason: 'insufficient_samples' };
    }
    const remainingMilestones = Math.max(0, totalMilestones - completed);
    return {
      state: 'known',
      remainingMsLow: remainingMilestones * this.#milestoneSamples.quantile(0.5)!,
      remainingMsHigh: remainingMilestones * this.#milestoneSamples.quantile(0.9)!,
      basisSamples: this.#milestoneSamples.count,
      completedMilestones: completed,
      totalMilestones,
    };
  }

  stuckSignals(
    nowMonoMs: number,
    stuckNoProgressMs: number | null,
    finished: boolean,
  ): StuckSignal[] {
    const signals: StuckSignal[] = [];
    for (const [key, count] of this.#errorsByKey) {
      if (count >= this.#stuckRepeatThreshold && signals.length < MAX_SIGNALS) {
        signals.push({
          kind: 'repeated_error',
          evidence: { key, count, threshold: this.#stuckRepeatThreshold },
        });
      }
    }
    if (signals.length < MAX_SIGNALS) {
      for (const [opId, open] of this.#openOps) {
        const est = this.#estimator.estimate(open.operationClass);
        if (est.state !== 'known') continue;
        const elapsed = nowMonoMs - open.startMonoMs;
        if (elapsed > est.p90Ms * 3) {
          signals.push({
            kind: 'long_running_operation',
            evidence: {
              operationId: opId,
              operationClass: open.operationClass,
              elapsedMs: elapsed,
              p90Ms: est.p90Ms,
            },
          });
          if (signals.length >= MAX_SIGNALS) break;
        }
      }
    }
    if (
      signals.length < MAX_SIGNALS &&
      stuckNoProgressMs !== null &&
      !finished &&
      nowMonoMs - this.#lastMilestoneMonoMs > stuckNoProgressMs
    ) {
      signals.push({
        kind: 'no_progress',
        evidence: {
          sinceLastProgressMs: nowMonoMs - this.#lastMilestoneMonoMs,
          thresholdMs: stuckNoProgressMs,
        },
      });
    }
    return signals;
  }

  #isValidEvent(event: TemporalEvent): boolean {
    if (!event || typeof event !== 'object') return false;
    if (typeof event.schemaVersion !== 'string' || !/^0\.\d+$/.test(event.schemaVersion)) return false;
    for (const field of ['eventId', 'runId', 'kind', 'source'] as const) {
      const v = event[field];
      if (typeof v !== 'string' || v.length === 0 || v.length > 256) return false;
    }
    return event.runId === this.#runId;
  }

  #rememberDedupe(key: string): void {
    this.#dedupe.add(key);
    this.#dedupeOrder.push(key);
    if (this.#dedupeOrder.length > this.#limits.dedupeWindow) {
      const oldest = this.#dedupeOrder.shift()!;
      this.#dedupe.delete(oldest);
    }
  }

  #trackSequence(event: TemporalEvent): void {
    if (typeof event.sequence !== 'number' || !Number.isFinite(event.sequence)) return;
    const last = this.#lastSeqBySource.get(event.source);
    if (last !== undefined) {
      if (event.sequence > last + 1) this.coverage.sequenceGaps += event.sequence - last - 1;
      if (event.sequence <= last) this.coverage.lateEvents++;
    }
    if (last === undefined || event.sequence > last) {
      this.#lastSeqBySource.set(event.source, event.sequence);
    }
  }

  #operationClass(event: TemporalEvent): string {
    if (typeof event.operationClass === 'string' && event.operationClass.length > 0) {
      return event.operationClass;
    }
    return event.kind.split('.')[0]!;
  }

  #onStart(event: TemporalEvent, nowMonoMs: number): void {
    const opId = event.operationId ?? event.eventId;
    if (this.#openOps.has(opId)) {
      this.coverage.duplicateStarts++;
      return;
    }
    if (this.#openOps.size >= this.#limits.maxOpenOperations) {
      this.coverage.overflowEvents++;
      return;
    }
    this.#openOps.set(opId, { startMonoMs: nowMonoMs, operationClass: this.#operationClass(event) });
  }

  #onEnd(event: TemporalEvent, nowMonoMs: number): void {
    const opId = event.operationId ?? event.eventId;
    const open = this.#openOps.get(opId);
    const cls = open?.operationClass ?? this.#operationClass(event);
    if (open) {
      this.#estimator.add(cls, nowMonoMs - open.startMonoMs);
      this.#openOps.delete(opId);
    } else {
      this.coverage.missingStarts++;
    }
    if (event.status === 'error') {
      const key = `${cls}|${typeof event.signature === 'string' ? event.signature : ''}`;
      if (this.#errorsByKey.has(key) || this.#errorsByKey.size < MAX_ERROR_KEYS) {
        this.#errorsByKey.set(key, (this.#errorsByKey.get(key) ?? 0) + 1);
      }
    }
  }

  #onProgress(event: TemporalEvent, nowMonoMs: number): void {
    if (typeof event.milestone !== 'string' || event.milestone.length === 0) return;
    if (this.#completedMilestones.has(event.milestone)) return;
    this.#completedMilestones.add(event.milestone);
    this.#milestoneSamples.add(nowMonoMs - this.#lastMilestoneMonoMs);
    this.#lastMilestoneMonoMs = nowMonoMs;
  }
}
