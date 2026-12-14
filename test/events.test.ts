import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, createRun, type TemporalEvent } from '../src/index.ts';

function ev(partial: Partial<TemporalEvent> & { eventId: string }): TemporalEvent {
  return { schemaVersion: '0.1', runId: 'r', kind: 'tool.start', source: 's', ...partial };
}

test('duplicate events are deduplicated by source plus event id', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.observe(ev({ eventId: 'e1', operationId: 'op1' }));
  run.observe(ev({ eventId: 'e1', operationId: 'op1' }));
  const cov = run.snapshot().coverage;
  assert.equal(cov.eventsAccepted, 1);
  assert.equal(cov.duplicateEvents, 1);
  assert.equal(cov.openOperations, 1);
});

test('unknown kinds are tolerated and counted, not fatal', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.observe(ev({ eventId: 'e1', kind: 'something.new' }));
  const cov = run.snapshot().coverage;
  assert.equal(cov.unknownKinds, 1);
  assert.equal(cov.invalidEvents, 0);
});

test('malformed, foreign-run, and unsupported-version events are rejected without throwing', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.observe(ev({ eventId: 'e1', schemaVersion: '1.0' }));
  run.observe(ev({ eventId: 'e2', runId: 'other-run' }));
  run.observe({} as TemporalEvent);
  run.observe(null as unknown as TemporalEvent);
  const cov = run.snapshot().coverage;
  assert.equal(cov.invalidEvents, 4);
  assert.equal(cov.eventsAccepted, 0);
});

test('sequence gaps and late events are observable per source', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.observe(ev({ eventId: 'e1', sequence: 1 }));
  run.observe(ev({ eventId: 'e2', kind: 'progress', sequence: 4 }));
  run.observe(ev({ eventId: 'e3', kind: 'progress', sequence: 2 }));
  const cov = run.snapshot().coverage;
  assert.equal(cov.sequenceGaps, 2);
  assert.equal(cov.lateEvents, 1);
});

test('end without start is counted as missing start and does not fabricate a sample', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.observe(ev({ eventId: 'e1', kind: 'tool.end', operationId: 'ghost', status: 'ok' }));
  assert.equal(run.snapshot().coverage.missingStarts, 1);
  assert.equal(run.estimateFor('tool').state, 'unknown');
});

test('operation samples stay unknown below the evidence threshold, then become known', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 600_000, minEstimateSamples: 3 }, clock);
  for (let i = 0; i < 3; i++) {
    run.observe(ev({ eventId: `s${i}`, operationId: `op${i}` }));
    clock.advance(100 + i * 100);
    run.observe(ev({ eventId: `e${i}`, kind: 'tool.end', operationId: `op${i}`, status: 'ok' }));
    if (i < 2) assert.equal(run.estimateFor('tool').state, 'unknown');
  }
  const est = run.estimateFor('tool');
  assert.equal(est.state, 'known');
  if (est.state === 'known') {
    assert.equal(est.samples, 3);
    assert.equal(est.p50Ms, 200);
    assert.equal(est.p90Ms, 280);
  }
});

test('raw content fields on events never reach snapshots or summaries', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  const secret = 'sk-live-DO-NOT-LEAK';
  run.observe({
    ...ev({ eventId: 'e1', operationId: 'op1' }),
    prompt: secret,
    toolArguments: secret,
  } as TemporalEvent);
  run.observe(ev({ eventId: 'e2', kind: 'tool.end', operationId: 'op1', status: 'ok' }));
  const serialized = JSON.stringify([run.snapshot(), run.finish('completed')]);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes('prompt'), false);
});

test('open-operation cap bounds state and overflow is counted, budget stays authoritative', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 60_000, limits: { maxOpenOperations: 2 } },
    clock,
  );
  run.observe(ev({ eventId: 'e1', operationId: 'a' }));
  run.observe(ev({ eventId: 'e2', operationId: 'b' }));
  run.observe(ev({ eventId: 'e3', operationId: 'c' }));
  const cov = run.snapshot().coverage;
  assert.equal(cov.openOperations, 2);
  assert.equal(cov.overflowEvents, 1);
  assert.equal(run.snapshot().remainingMs, 60_000);
});

test('milestone progress yields an interval ETA only with a plan and samples', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 600_000, totalMilestones: 4, minEstimateSamples: 2 },
    clock,
  );
  assert.deepEqual(
    { state: run.snapshot().estimate.state },
    { state: 'unknown' },
  );
  run.observe(ev({ eventId: 'p1', kind: 'progress', milestone: 'm1' }));
  clock.advance(1_000);
  run.observe(ev({ eventId: 'p2', kind: 'progress', milestone: 'm2' }));
  clock.advance(3_000);
  run.observe(ev({ eventId: 'p3', kind: 'progress', milestone: 'm3' }));
  const est = run.snapshot().estimate;
  assert.equal(est.state, 'known');
  if (est.state === 'known') {
    assert.equal(est.completedMilestones, 3);
    // 1 milestone left; inter-milestone samples 0 (start->m1), 1000, 3000 -> p50 1000, p90 2600
    assert.equal(est.remainingMsLow, 1_000);
    assert.equal(est.remainingMsHigh, 2_600);
  }
  // duplicate milestone is not progress
  run.observe(ev({ eventId: 'p4', kind: 'progress', milestone: 'm3' }));
  const after = run.snapshot().estimate;
  assert.equal(after.state, 'known');
  if (after.state === 'known') assert.equal(after.completedMilestones, 3);
});

test('repeated errors raise an explained stuck suspicion', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 600_000, stuckRepeatThreshold: 3 }, clock);
  for (let i = 0; i < 3; i++) {
    run.observe(ev({ eventId: `s${i}`, operationId: `op${i}`, signature: 'loop' }));
    run.observe(ev({ eventId: `e${i}`, kind: 'tool.end', operationId: `op${i}`, status: 'error', signature: 'loop' }));
  }
  const stuck = run.snapshot().stuck;
  assert.equal(stuck.suspected, true);
  assert.ok(stuck.signals.some((s) => s.kind === 'repeated_error'));
});

test('a long-running open operation past the empirical tail is flagged with evidence', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 600_000, minEstimateSamples: 2 }, clock);
  for (let i = 0; i < 2; i++) {
    run.observe(ev({ eventId: `s${i}`, operationId: `op${i}` }));
    clock.advance(100);
    run.observe(ev({ eventId: `e${i}`, kind: 'tool.end', operationId: `op${i}`, status: 'ok' }));
  }
  run.observe(ev({ eventId: 's9', operationId: 'slow' }));
  clock.advance(1_000); // p90 is 100; tail threshold 300
  const stuck = run.snapshot().stuck;
  assert.ok(stuck.signals.some((s) => s.kind === 'long_running_operation'));
});

test('no-progress threshold is only armed when configured', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 600_000 }, clock);
  clock.advance(60_000);
  assert.equal(run.snapshot().stuck.signals.some((s) => s.kind === 'no_progress'), false);

  const clock2 = new FakeClock(0, 0);
  const run2 = createRun(
    { runId: 'r', totalBudgetMs: 600_000, stuckNoProgressMs: 10_000 },
    clock2,
  );
  clock2.advance(11_000);
  assert.equal(run2.snapshot().stuck.signals.some((s) => s.kind === 'no_progress'), true);
});

test('estimator class-cap overflow is visible in coverage, not silent', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun(
    { runId: 'r', totalBudgetMs: 60_000, minEstimateSamples: 1, limits: { maxClasses: 1 } },
    clock,
  );
  run.observe(ev({ eventId: 's1', operationId: 'a' }));
  clock.advance(10);
  run.observe(ev({ eventId: 'e1', kind: 'tool.end', operationId: 'a', status: 'ok' }));
  run.observe(ev({ eventId: 's2', kind: 'model.start', operationId: 'b' }));
  clock.advance(10);
  run.observe(ev({ eventId: 'e2', kind: 'model.end', operationId: 'b', status: 'ok' }));
  assert.equal(run.snapshot().coverage.overflowEvents, 1);
  assert.equal(run.estimateFor('model').state, 'unknown');
});

test('events arriving after finish are late and ignored', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r', totalBudgetMs: 60_000 }, clock);
  run.finish('completed');
  run.observe(ev({ eventId: 'late1' }));
  assert.equal(run.snapshot().coverage.lateEvents, 1);
  assert.equal(run.snapshot().coverage.eventsAccepted, 0);
});
