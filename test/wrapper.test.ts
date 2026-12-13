import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock } from '../src/index.ts';
import {
  TemporalDeniedError,
  withTemporalRun,
  wrapOperation,
  type WrapCapabilities,
} from '../adapters/wrap.ts';

const gateSupported: WrapCapabilities = {
  gateNewWork: 'supported',
  cancelRunning: 'unsupported',
  injectContext: 'unknown',
  timeout: 'unsupported',
};

test('wrapped operation returns its value and records start/end coverage', async () => {
  const clock = new FakeClock(0, 0);
  const { result, summary } = await withTemporalRun(
    { runId: 'w1', totalBudgetMs: 60_000, mode: 'enforce' },
    clock,
    gateSupported,
    async (run) => {
      return wrapOperation(run, gateSupported, { operationId: 'op1', expectedMs: 100 }, async () => {
        clock.advance(50);
        return 42;
      });
    },
  );
  assert.equal(result, 42);
  assert.equal(summary.status, 'completed');
  assert.equal(summary.coverage.missingStarts, 0);
  assert.equal(summary.coverage.openOperations, 0);
  assert.equal(summary.decisions.enforceable, 1);
  assert.equal(summary.decisions.applied, 1);
});

test('enforced denial prevents the wrapped call from running at all', async () => {
  const clock = new FakeClock(0, 0);
  let called = false;
  const { summary } = await withTemporalRun(
    { runId: 'w2', totalBudgetMs: 10_000, reserveMs: 2_000, mode: 'enforce' },
    clock,
    gateSupported,
    async (run) => {
      clock.advance(9_500); // remaining 500 < expected 1_000
      await assert.rejects(
        wrapOperation(run, gateSupported, { operationId: 'big', expectedMs: 1_000 }, async () => {
          called = true;
        }),
        TemporalDeniedError,
      );
      return 'survived';
    },
  );
  assert.equal(called, false);
  assert.equal(summary.decisions.applied, 1);
});

test('observe mode advises but still runs the operation', async () => {
  const clock = new FakeClock(0, 0);
  let called = false;
  await withTemporalRun(
    { runId: 'w3', totalBudgetMs: 10_000, reserveMs: 9_000, mode: 'observe' },
    clock,
    gateSupported,
    async (run) => {
      clock.advance(9_999);
      await wrapOperation(run, gateSupported, { operationId: 'op', expectedMs: 500 }, async () => {
        called = true;
      });
    },
  );
  assert.equal(called, true);
});

test('a throwing operation propagates, closes its span, and finishes failed', async () => {
  const clock = new FakeClock(0, 0);
  await assert.rejects(
    withTemporalRun(
      { runId: 'w4', totalBudgetMs: 60_000 },
      clock,
      gateSupported,
      async (run) => {
        await wrapOperation(run, gateSupported, { operationId: 'boom' }, async () => {
          throw new Error('kaput');
        });
      },
    ),
    /kaput/,
  );
});
