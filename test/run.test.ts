import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, createRun } from '../src/index.ts';

test('relative budget: remaining and work allowance track injected monotonic time', () => {
  const clock = new FakeClock(1_700_000_000_000, 1_000);
  const run = createRun({ runId: 'r1', totalBudgetMs: 10_000, reserveMs: 2_000 }, clock);
  let snap = run.snapshot();
  assert.equal(snap.elapsedMs, 0);
  assert.equal(snap.remainingMs, 10_000);
  assert.equal(snap.workAllowanceMs, 8_000);
  assert.equal(snap.phase, 'working');
  assert.equal(snap.expired, false);
  clock.advance(3_000);
  snap = run.snapshot();
  assert.equal(snap.elapsedMs, 3_000);
  assert.equal(snap.remainingMs, 7_000);
  assert.equal(snap.workAllowanceMs, 5_000);
});

test('absolute UTC deadline is translated once to a monotonic duration', () => {
  const clock = new FakeClock(1_700_000_000_000, 500);
  const run = createRun({ runId: 'r2', deadlineUtcMs: 1_700_000_010_000 }, clock);
  assert.equal(run.snapshot().remainingMs, 10_000);
  assert.equal(run.snapshot().deadlineUtcMs, 1_700_000_010_000);
});

test('wall-clock jump does not extend the monotonic budget', () => {
  const clock = new FakeClock(1_700_000_000_000, 0);
  const run = createRun({ runId: 'r3', totalBudgetMs: 10_000 }, clock);
  clock.advance(1_000);
  clock.jumpWall(-3_600_000); // wall clock set back an hour
  const snap = run.snapshot();
  assert.equal(snap.remainingMs, 9_000);
  assert.equal(snap.wallJumpCount, 1);
});

test('reserve boundary: work allowance reaches zero while reserve remains', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r4', totalBudgetMs: 5_000, reserveMs: 1_000 }, clock);
  clock.advance(4_000);
  let snap = run.snapshot();
  assert.equal(snap.workAllowanceMs, 0);
  assert.equal(snap.remainingMs, 1_000);
  assert.equal(snap.phase, 'finalizing');
  assert.equal(snap.cancelRecommended, false);
  clock.advance(1_500);
  snap = run.snapshot();
  assert.equal(snap.remainingMs, 0);
  assert.equal(snap.workAllowanceMs, 0);
  assert.equal(snap.expired, true);
  assert.equal(snap.cancelRecommended, true);
});

test('remaining and work allowance never go negative', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r5', totalBudgetMs: 100, reserveMs: 100 }, clock);
  clock.advance(1_000_000);
  const snap = run.snapshot();
  assert.equal(snap.remainingMs, 0);
  assert.equal(snap.workAllowanceMs, 0);
});

test('deadline already in the past starts expired with zero remaining', () => {
  const clock = new FakeClock(1_700_000_000_000, 0);
  const run = createRun({ runId: 'r6', deadlineUtcMs: 1_699_999_999_000 }, clock);
  const snap = run.snapshot();
  assert.equal(snap.remainingMs, 0);
  assert.equal(snap.expired, true);
});

test('invalid configs are rejected clearly', () => {
  const clock = new FakeClock(0, 0);
  assert.throws(() => createRun({ runId: '', totalBudgetMs: 1_000 }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x' }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x', totalBudgetMs: 0 }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x', totalBudgetMs: -5 }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x', totalBudgetMs: 1_000, reserveMs: -1 }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x', totalBudgetMs: 1_000, reserveMs: 2_000 }, clock), RangeError);
  assert.throws(() => createRun({ runId: 'x', totalBudgetMs: Number.NaN }, clock), RangeError);
  assert.throws(
    () => createRun({ runId: 'x', totalBudgetMs: 1_000, deadlineUtcMs: 5_000 }, clock),
    RangeError,
  );
});

test('estimate is unknown, with a reason, when there is no evidence yet', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r7', totalBudgetMs: 60_000 }, clock);
  const snap = run.snapshot();
  assert.equal(snap.estimate.state, 'unknown');
  assert.equal(run.estimateFor('tool').state, 'unknown');
});

test('finish records the true status and is idempotent; partial never becomes success', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r8', totalBudgetMs: 10_000, reserveMs: 2_500 }, clock);
  clock.advance(9_000);
  const summary = run.finish('incomplete');
  assert.equal(summary.status, 'incomplete');
  assert.equal(summary.elapsedMs, 9_000);
  assert.equal(summary.reserveUsedMs, 1_500); // 9_000 elapsed, work budget was 7_500
  assert.equal(run.finish('completed').status, 'incomplete');
  assert.equal(run.snapshot().phase, 'finished');
});

test('invalid finish status is rejected', () => {
  const clock = new FakeClock(0, 0);
  const run = createRun({ runId: 'r10', totalBudgetMs: 1_000 }, clock);
  assert.throws(() => run.finish('success' as never), RangeError);
});

test('FakeClock refuses to move monotonic time backwards', () => {
  const clock = new FakeClock(0, 10);
  assert.throws(() => clock.advance(-1), RangeError);
});
