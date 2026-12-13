import type { OperationEstimate } from './types.ts';

/** Bounded ring buffer of completed-operation durations for one coarse class. */
export class DurationSamples {
  readonly #buf: Float64Array;
  #head = 0;
  #count = 0;

  constructor(capacity: number) {
    this.#buf = new Float64Array(capacity);
  }

  add(ms: number): void {
    this.#buf[this.#head] = ms;
    this.#head = (this.#head + 1) % this.#buf.length;
    if (this.#count < this.#buf.length) this.#count++;
  }

  get count(): number {
    return this.#count;
  }

  get capacity(): number {
    return this.#buf.length;
  }

  /** Linear-interpolated quantile, or null when empty. Snapshot-time only. */
  quantile(q: number): number | null {
    if (this.#count === 0) return null;
    const sorted = Array.from(this.#buf.subarray(0, this.#count)).sort((a, b) => a - b);
    const pos = q * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, sorted.length - 1);
    const frac = pos - lo;
    return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * frac;
  }
}

/** Per-class bounded samples; classes beyond the cap are refused, never unbounded. */
export class DurationEstimator {
  readonly #classes = new Map<string, DurationSamples>();
  readonly #capacityPerClass: number;
  readonly #maxClasses: number;
  readonly #minSamples: number;
  overflowAdds = 0;

  constructor(capacityPerClass: number, maxClasses: number, minSamples: number) {
    this.#capacityPerClass = capacityPerClass;
    this.#maxClasses = maxClasses;
    this.#minSamples = minSamples;
  }

  add(operationClass: string, ms: number): void {
    let samples = this.#classes.get(operationClass);
    if (!samples) {
      if (this.#classes.size >= this.#maxClasses) {
        this.overflowAdds++;
        return;
      }
      samples = new DurationSamples(this.#capacityPerClass);
      this.#classes.set(operationClass, samples);
    }
    samples.add(Math.max(0, ms));
  }

  samplesFor(operationClass: string): DurationSamples | undefined {
    return this.#classes.get(operationClass);
  }

  estimate(operationClass: string): OperationEstimate {
    const samples = this.#classes.get(operationClass);
    const count = samples?.count ?? 0;
    if (!samples || count < this.#minSamples) {
      return { state: 'unknown', reason: 'insufficient_samples', samples: count };
    }
    return {
      state: 'known',
      operationClass,
      samples: count,
      p50Ms: samples.quantile(0.5)!,
      p90Ms: samples.quantile(0.9)!,
    };
  }
}
