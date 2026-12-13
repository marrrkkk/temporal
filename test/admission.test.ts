import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAdmission } from '../src/index.ts';

const base = {
  remainingMs: 1_000,
  workAllowanceMs: 400,
  expired: false,
  classification: 'optional' as const,
  expectedMs: 500,
  mode: 'enforce' as const,
  gateSupported: true,
};

test('optional work over the work allowance is deferred under enforce+gate', () => {
  assert.deepEqual(evaluateAdmission(base), {
    action: 'defer',
    enforceable: true,
    reason: 'exceeds_work_allowance',
  });
});

test('optional work over total remaining time is denied', () => {
  assert.equal(evaluateAdmission({ ...base, expectedMs: 2_000 }).action, 'deny');
});

test('expired runs deny optional work outright', () => {
  assert.equal(evaluateAdmission({ ...base, expired: true, expectedMs: 1 }).action, 'deny');
});

test('required work is always allowed, even past the work allowance', () => {
  assert.equal(
    evaluateAdmission({ ...base, classification: 'required', expectedMs: 9_999 }).action,
    'allow',
  );
});

test('observe mode and missing gates degrade enforcement to advice', () => {
  assert.equal(evaluateAdmission({ ...base, mode: 'observe' }).action, 'advise');
  assert.equal(evaluateAdmission({ ...base, gateSupported: false }).action, 'advise');
});

test('unknown expected duration cannot justify denial', () => {
  assert.equal(evaluateAdmission({ ...base, expectedMs: null }).action, 'advise');
});

test('work within the allowance is allowed', () => {
  assert.equal(evaluateAdmission({ ...base, expectedMs: 100 }).action, 'allow');
});
