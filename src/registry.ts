import type { Clock } from './clock.ts';
import { TemporalRun } from './run.ts';
import type { RunConfig, RunHandle } from './types.ts';

export interface RunRegistry {
  create(config: RunConfig): RunHandle;
  activeCount(): number;
}

/** Process-wide bound on tracked runs. Refuses new tracking at capacity. */
export function createRunRegistry(clock: Clock, maxActiveRuns: number): RunRegistry {
  if (!Number.isInteger(maxActiveRuns) || maxActiveRuns <= 0) {
    throw new RangeError('maxActiveRuns must be a positive integer');
  }
  let active = 0;
  return {
    create(config: RunConfig): RunHandle {
      if (active >= maxActiveRuns) {
        throw new RangeError(`run capacity exhausted (maxActiveRuns=${maxActiveRuns})`);
      }
      const run = new TemporalRun(config, clock);
      active++;
      let freed = false;
      run.onFinish = () => {
        if (!freed) {
          freed = true;
          active--;
        }
      };
      return run;
    },
    activeCount(): number {
      return active;
    },
  };
}
