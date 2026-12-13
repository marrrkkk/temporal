import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, createRunRegistry } from '../src/index.ts';

test('registry refuses new runs at capacity and frees slots on finish', () => {
  const clock = new FakeClock(0, 0);
  const registry = createRunRegistry(clock, 2);
  const a = registry.create({ runId: 'a', totalBudgetMs: 1_000 });
  registry.create({ runId: 'b', totalBudgetMs: 1_000 });
  assert.equal(registry.activeCount(), 2);
  assert.throws(() => registry.create({ runId: 'c', totalBudgetMs: 1_000 }), /capacity/);
  a.finish('completed');
  assert.equal(registry.activeCount(), 1);
  a.finish('completed'); // idempotent finish must not double-free
  assert.equal(registry.activeCount(), 1);
  registry.create({ runId: 'c', totalBudgetMs: 1_000 });
  assert.equal(registry.activeCount(), 2);
});

test('registry validates its capacity', () => {
  const clock = new FakeClock(0, 0);
  assert.throws(() => createRunRegistry(clock, 0), RangeError);
  assert.throws(() => createRunRegistry(clock, 1.5), RangeError);
});
