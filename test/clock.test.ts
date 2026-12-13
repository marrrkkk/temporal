import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, systemClock } from '../src/index.ts';

test('FakeClock advance moves wall and monotonic time together', () => {
  const clock = new FakeClock(1_000, 500);
  clock.advance(250);
  assert.equal(clock.nowWallMs(), 1_250);
  assert.equal(clock.nowMonoMs(), 750);
});

test('FakeClock jumpWall moves only the wall clock', () => {
  const clock = new FakeClock(1_000, 500);
  clock.jumpWall(-3_600_000);
  assert.equal(clock.nowWallMs(), -3_599_000);
  assert.equal(clock.nowMonoMs(), 500);
});

test('FakeClock refuses backwards or non-finite advances', () => {
  const clock = new FakeClock(0, 0);
  assert.throws(() => clock.advance(-1), RangeError);
  assert.throws(() => clock.advance(Number.NaN), RangeError);
});

test('systemClock returns finite, non-decreasing monotonic readings', () => {
  const clock = systemClock();
  const a = clock.nowMonoMs();
  const b = clock.nowMonoMs();
  assert.ok(Number.isFinite(a) && Number.isFinite(b));
  assert.ok(b >= a);
  assert.ok(Number.isFinite(clock.nowWallMs()));
});
