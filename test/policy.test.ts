import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FakeClock,
  createRun,
  evaluateAdmission,
  type Capabilities,
} from '../src/index.ts';

const gateSupported: Capabilities = {
  gateNewWork: 'supported',
  cancelRunning: 'unknown',
  injectContext: 'unknown',
  timeout: 'unknown',
};
const gateUnsupported: Capabilities = { ...gateSupported, gateNewWork: 'unsupported' };

test('observe mode never claims enforcement: over-allowance optional work is advice only', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 10_000, reserveMs: 2_000 }, clock);
  clock.advance(9_000);
  const d = run.decide(
    { operationId: 'op', classification: 'optional', expectedMs: 500 },
    gateSupported,
  );
  assert.equal(d.action, 'advise');
  assert.equal(d.enforceable, false);
});

test('enforce mode with a real gate defers optional work that fits the deadline but not the work allowance', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, reserveMs: 2_000, mode: 'enforce' },
    clock,
  );
  clock.advance(7_500); // remaining 2500, work allowance 500
  const d = run.decide(
    { operationId: 'op', classification: 'optional', expectedMs: 1_000 },
    gateSupported,
  );
  assert.equal(d.action, 'defer');
  assert.equal(d.enforceable, true);
  assert.equal(d.evidence.remainingMs, 2_500);
  assert.equal(d.evidence.workAllowanceMs, 500);
});

test('enforce mode denies optional work that exceeds total remaining time, and expired work outright', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, mode: 'enforce' },
    clock,
  );
  clock.advance(9_000);
  assert.equal(
    run.decide({ operationId: 'a', classification: 'optional', expectedMs: 2_000 }, gateSupported).action,
    'deny',
  );
  clock.advance(2_000);
  assert.equal(
    run.decide({ operationId: 'b', classification: 'optional', expectedMs: 1 }, gateSupported).action,
    'deny',
  );
});

test('enforcement without a supported gate degrades to advice, never a silent claim', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, reserveMs: 5_000, mode: 'enforce' },
    clock,
  );
  clock.advance(9_000);
  const d = run.decide(
    { operationId: 'op', classification: 'optional', expectedMs: 500 },
    gateUnsupported,
  );
  assert.equal(d.action, 'advise');
  assert.equal(d.enforceable, false);
  assert.match(d.reason, /capability/);
});

test('required verification work may consume the reserve', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, reserveMs: 2_000, mode: 'enforce' },
    clock,
  );
  clock.advance(9_500);
  const d = run.decide(
    { operationId: 'verify', classification: 'required', expectedMs: 400 },
    gateSupported,
  );
  assert.equal(d.action, 'allow');
});

test('unknown expected duration cannot justify denial, even in enforce mode', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, reserveMs: 9_000, mode: 'enforce' },
    clock,
  );
  clock.advance(9_999);
  const d = run.decide({ operationId: 'op', classification: 'optional' }, gateSupported);
  assert.equal(d.action, 'advise');
  assert.equal(d.evidence.estimateState, 'unknown');
  assert.equal(d.evidence.expectedMs, null);
});

test('sampled estimates feed the gate when the candidate gives no expectation', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    {
      runId: 'r',
      totalBudgetMs: 10_000,
      reserveMs: 2_000,
      mode: 'enforce',
      minEstimateSamples: 2,
    },
    clock,
  );
  for (let i = 0; i < 2; i++) {
    run.observe({ schemaVersion: '0.1', eventId: `s${i}`, runId: 'r', kind: 'tool.start', source: 's', operationId: `op${i}` });
    clock.advance(200);
    run.observe({ schemaVersion: '0.1', eventId: `e${i}`, runId: 'r', kind: 'tool.end', source: 's', operationId: `op${i}`, status: 'ok' });
  }
  // elapsed 400; remaining 9600; work allowance 7600. p90 = 200 fits.
  const d = run.decide(
    { operationId: 'next', operationClass: 'tool', classification: 'optional' },
    gateSupported,
  );
  assert.equal(d.action, 'allow');
  assert.equal(d.evidence.expectedMs, 200);
  assert.equal(d.evidence.estimateState, 'known');
});

test('applied outcomes are recorded truthfully; unknown ids and double reports are no-ops', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 10_000, reserveMs: 5_000, mode: 'enforce' },
    clock,
  );
  clock.advance(9_000);
  const d = run.decide(
    { operationId: 'op', classification: 'optional', expectedMs: 4_000 },
    gateSupported,
  );
  assert.equal(d.action, 'deny');
  assert.equal(d.applied, false);
  assert.equal(run.reportOutcome('nope', 'applied'), false);
  assert.equal(run.reportOutcome(d.decisionId, 'ignored'), true);
  assert.equal(run.reportOutcome(d.decisionId, 'applied'), false);
  const summary = run.finish('incomplete');
  assert.equal(summary.decisions.proposed, 1);
  assert.equal(summary.decisions.applied, 0);
  assert.equal(summary.decisions.enforceable, 1);
});

test('deciding after finish cannot resurrect the run', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 10_000 }, clock);
  run.finish('completed');
  const d = run.decide({ operationId: 'op', classification: 'optional', expectedMs: 1 }, gateSupported);
  assert.equal(d.action, 'advise');
  assert.match(d.reason, /finished/);
});

test('invalid candidates are rejected clearly', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 10_000 }, clock);
  assert.throws(
    () => run.decide({ operationId: '', classification: 'optional' }, gateSupported),
    TypeError,
  );
  assert.throws(
    () => run.decide({ operationId: 'op', classification: 'optional', expectedMs: -1 }, gateSupported),
    RangeError,
  );
});

test('evaluateAdmission pure table matches the documented rules', () => {
  const base = {
    remainingMs: 1_000,
    workAllowanceMs: 400,
    expired: false,
    classification: 'optional' as const,
    expectedMs: 500,
    mode: 'enforce' as const,
    gateSupported: true,
  };
  assert.deepEqual(evaluateAdmission(base), {
    action: 'defer',
    enforceable: true,
    reason: 'exceeds_work_allowance',
  });
  assert.equal(evaluateAdmission({ ...base, expectedMs: 2_000 }).action, 'deny');
  assert.equal(evaluateAdmission({ ...base, expired: true, expectedMs: 1 }).action, 'deny');
  assert.equal(
    evaluateAdmission({ ...base, classification: 'required', expectedMs: 9_999 }).action,
    'allow',
  );
  assert.equal(evaluateAdmission({ ...base, mode: 'observe' }).action, 'advise');
  assert.equal(evaluateAdmission({ ...base, gateSupported: false }).action, 'advise');
  assert.equal(evaluateAdmission({ ...base, expectedMs: null }).action, 'advise');
  assert.equal(evaluateAdmission({ ...base, expectedMs: 100 }).action, 'allow');
});
