/** Injectable time source. Wall time is presentation-only; monotonic drives budgets. */
export interface Clock {
  nowWallMs(): number;
  nowMonoMs(): number;
}

export function systemClock(): Clock {
  return {
    nowWallMs: () => Date.now(),
    nowMonoMs: () => performance.now(),
  };
}

/** Deterministic clock for tests and replay. Monotonic time never goes backwards. */
export class FakeClock implements Clock {
  #wallMs: number;
  #monoMs: number;

  constructor(wallMs = 0, monoMs = 0) {
    if (!Number.isFinite(wallMs) || !Number.isFinite(monoMs)) {
      throw new RangeError('FakeClock requires finite wall and monotonic times');
    }
    this.#wallMs = wallMs;
    this.#monoMs = monoMs;
  }

  nowWallMs(): number {
    return this.#wallMs;
  }

  nowMonoMs(): number {
    return this.#monoMs;
  }

  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('advance requires a finite ms >= 0');
    this.#monoMs += ms;
    this.#wallMs += ms;
  }

  /** Move only the wall clock (e.g. NTP correction); budgets must not notice. */
  jumpWall(deltaMs: number): void {
    if (!Number.isFinite(deltaMs)) throw new RangeError('jumpWall requires a finite delta');
    this.#wallMs += deltaMs;
  }
}
