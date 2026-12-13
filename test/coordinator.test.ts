import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BudgetCoordinator, FakeClock } from '../src/index.ts';

test('child deadline never exceeds the parent work deadline at issuance', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 60_000,
    reserveMs: 10_000,
    clock,
  });
  clock.advance(55_000); // parent work deadline at 50_000 already passed
  assert.throws(
    () => coord.spawnChild({ childRunId: 'c1', operationId: 'op1', durationMs: 1_000 }),
    /work deadline/,
  );
  const clock2 = new FakeClock(0, 0);
  const coord2 = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 60_000,
    reserveMs: 10_000,
    clock: clock2,
  });
  assert.throws(
    () => coord2.spawnChild({ childRunId: 'c1', operationId: 'op1', durationMs: 55_000 }),
    RangeError,
  );
  const alloc = coord2.spawnChild({ childRunId: 'c1', operationId: 'op1', durationMs: 20_000 });
  assert.equal(alloc.deadlineMonoMs, 20_000);
  assert.ok(alloc.deadlineMonoMs <= 50_000);
});

test('parallel children share the wall-clock horizon; durations are not summed', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({ parentRunId: 'p', totalBudgetMs: 60_000, clock });
  const a = coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000 });
  const b = coord.spawnChild({ childRunId: 'b', operationId: 'op-b', durationMs: 10_000 });
  const c = coord.spawnChild({ childRunId: 'c', operationId: 'op-c', durationMs: 30_000 });
  assert.equal(a.deadlineMonoMs, 10_000);
  assert.equal(b.deadlineMonoMs, 10_000);
  assert.equal(c.deadlineMonoMs, 30_000);
  const snap = coord.snapshot();
  assert.equal(snap.remainingMs, 60_000); // spawning consumed nothing
  assert.equal(snap.children.active, 3);
});

test('effort reservations are atomic: double spend is rejected', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 600_000,
    effortBudgetMs: 30_000,
    clock,
  });
  coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000, effortMs: 20_000 });
  assert.throws(
    () => coord.spawnChild({ childRunId: 'b', operationId: 'op-b', durationMs: 10_000, effortMs: 20_000 }),
    /effort budget/,
  );
  const snap = coord.snapshot();
  assert.equal(snap.effort.reservedMs, 20_000);
  assert.equal(snap.effort.availableMs, 10_000);
});

test('spawn is idempotent by operation id: retries do not double-reserve', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 600_000,
    effortBudgetMs: 30_000,
    clock,
  });
  const first = coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000, effortMs: 25_000 });
  const replay = coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000, effortMs: 25_000 });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.deadlineMonoMs, first.deadlineMonoMs);
  assert.equal(coord.snapshot().effort.reservedMs, 25_000);
  assert.equal(coord.snapshot().children.active, 1);
});

test('release frees the reservation and records actual effort', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 600_000,
    effortBudgetMs: 30_000,
    clock,
  });
  coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000, effortMs: 20_000 });
  assert.equal(coord.releaseChild('a', 12_000), true);
  assert.equal(coord.releaseChild('a', 12_000), false); // double release is a no-op
  const snap = coord.snapshot();
  assert.equal(snap.effort.reservedMs, 0);
  assert.equal(snap.effort.usedMs, 12_000);
  assert.equal(snap.effort.availableMs, 18_000);
  assert.equal(snap.children.completed, 1);
});

test('expired leases orphan visibly and reclaim effort; late release is reported, not fatal', () => {
  const clock = new FakeClock(0, 0);
  const coord = new BudgetCoordinator({
    parentRunId: 'p',
    totalBudgetMs: 600_000,
    effortBudgetMs: 30_000,
    leaseMs: 5_000,
    clock,
  });
  coord.spawnChild({ childRunId: 'a', operationId: 'op-a', durationMs: 10_000, effortMs: 20_000 });
  clock.advance(6_000);
  assert.deepEqual(coord.expireLeases(), ['a']);
  let snap = coord.snapshot();
  assert.equal(snap.children.orphaned, 1);
  assert.equal(snap.children.active, 0);
  assert.equal(snap.effort.reservedMs, 0); // reclaimed; the child may still be running elsewhere
  assert.equal(coord.releaseChild('a'), false); // late completion cannot rewrite coordinator state
  snap = coord.snapshot();
  assert.equal(snap.children.orphaned, 1);
});

test('invalid coordinator configs and spawns are rejected clearly', () => {
  const clock = new FakeClock(0, 0);
  assert.throws(
    () => new BudgetCoordinator({ parentRunId: 'p', totalBudgetMs: 0, clock }),
    RangeError,
  );
  assert.throws(
    () =>
      new BudgetCoordinator({
        parentRunId: 'p',
        totalBudgetMs: 1_000,
        reserveMs: 2_000,
        clock,
      }),
    RangeError,
  );
  const coord = new BudgetCoordinator({ parentRunId: 'p', totalBudgetMs: 60_000, clock });
  assert.throws(
    () => coord.spawnChild({ childRunId: 'a', operationId: 'op', durationMs: 0 }),
    RangeError,
  );
  assert.throws(
    () => coord.spawnChild({ childRunId: '', operationId: 'op', durationMs: 1 }),
    RangeError,
  );
});
