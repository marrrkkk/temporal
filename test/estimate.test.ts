import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DurationEstimator, DurationSamples } from '../src/index.ts';

test('estimate stays unknown below the evidence threshold', () => {
  const est = new DurationEstimator(16, 4, 3);
  est.add('tool', 100);
  est.add('tool', 200);
  const result = est.estimate('tool');
  assert.equal(result.state, 'unknown');
  if (result.state === 'unknown') assert.equal(result.samples, 2);
});

test('estimate reports interpolated quantiles once evidence is sufficient', () => {
  const est = new DurationEstimator(16, 4, 3);
  est.add('tool', 100);
  est.add('tool', 200);
  est.add('tool', 300);
  const result = est.estimate('tool');
  assert.equal(result.state, 'known');
  if (result.state === 'known') {
    assert.equal(result.samples, 3);
    assert.equal(result.p50Ms, 200);
    assert.equal(result.p90Ms, 280);
  }
});

test('sample ring buffer never exceeds its capacity', () => {
  const samples = new DurationSamples(2);
  samples.add(1);
  samples.add(2);
  samples.add(3);
  assert.equal(samples.count, 2);
  assert.equal(samples.quantile(0.5), 2.5);
});

test('estimator refuses new classes beyond the cap and counts overflow', () => {
  const est = new DurationEstimator(16, 1, 1);
  est.add('tool', 100);
  est.add('other', 100);
  assert.equal(est.overflowAdds, 1);
  assert.equal(est.estimate('other').state, 'unknown');
});
