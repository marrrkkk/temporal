// Real local workflow through the TypeScript wrapper adapter: batch-hash
// records under a time budget. No network, no model. Records that no longer
// fit the work allowance are skipped (reported), never silently dropped.
import { createHash } from 'node:crypto';
import { FakeClock } from '../src/index.ts';
import { TemporalDeniedError, withTemporalRun, wrapOperation } from '../adapters/wrap.ts';

const clock = new FakeClock(0, 0);
const caps = {
  gateNewWork: 'supported' as const,
  cancelRunning: 'unsupported' as const,
  injectContext: 'unknown' as const,
  timeout: 'unsupported' as const,
};

// Deterministic stand-in workload: 12 records of increasing size.
const records = Array.from({ length: 12 }, (_, i) => ({
  id: `rec-${i}`,
  payload: 'x'.repeat(10_000 * (i + 1)),
  simulatedMs: 4_000 * (i + 1),
}));

const { result, summary } = await withTemporalRun(
  { runId: 'batch-1', totalBudgetMs: 60_000, reserveMs: 15_000, mode: 'enforce' },
  clock,
  caps,
  async (run) => {
    const done: string[] = [];
    const skipped: string[] = [];
    for (const rec of records) {
      try {
        const digest = await wrapOperation(
          run,
          caps,
          { operationId: rec.id, expectedMs: rec.simulatedMs },
          async () => {
            clock.advance(rec.simulatedMs);
            return createHash('sha256').update(rec.payload).digest('hex').slice(0, 12);
          },
        );
        done.push(`${rec.id}=${digest}`);
      } catch (err) {
        if (err instanceof TemporalDeniedError) {
          skipped.push(`${rec.id} (${err.decision.action}: ${err.decision.reason})`);
          continue;
        }
        throw err;
      }
    }
    if (skipped.length > 0) run.finish('incomplete'); // honest partial; wrapper keeps it
    return { done, skipped };
  },
);

console.log('processed:', result.done);
console.log('skipped:', result.skipped);
console.log('summary:', JSON.stringify(summary, null, 1));
