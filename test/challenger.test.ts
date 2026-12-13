import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { evaluateAdmission, type PolicyMode } from '../src/index.ts';

const bindingPath = new URL('../challenger/temporal_challenger.node', import.meta.url).pathname;
type RustFn = (
  remainingMs: number,
  workAllowanceMs: number,
  expired: boolean,
  required: boolean,
  expectedMs: number,
  hasExpected: boolean,
  mode: number,
  gateSupported: boolean,
) => number;

const ACTIONS = ['allow', 'advise', 'defer', 'deny'] as const;
const MODES: PolicyMode[] = ['observe', 'advise', 'enforce'];

test('Rust challenger matches the TypeScript admission rule', (t) => {
  if (!existsSync(bindingPath)) {
    t.skip('challenger binding not built (see challenger/README.md)');
    return;
  }
  const rust = (createRequire(import.meta.url)(bindingPath) as {
    evaluateAdmission: RustFn;
  }).evaluateAdmission;

  let checked = 0;
  for (const mode of MODES) {
    for (const gateSupported of [true, false]) {
      for (const classification of ['optional', 'required'] as const) {
        for (const expectedMs of [null, 0, 100, 500, 1_095, 5_000]) {
          for (const expired of [false, true]) {
            const input = {
              remainingMs: 1_095,
              workAllowanceMs: 400,
              expired,
              classification,
              expectedMs,
              mode,
              gateSupported,
            };
            const ts = evaluateAdmission(input);
            const code = rust(
              input.remainingMs,
              input.workAllowanceMs,
              expired,
              classification === 'required',
              expectedMs ?? 0,
              expectedMs !== null,
              MODES.indexOf(mode),
              gateSupported,
            );
            assert.equal(ACTIONS[Math.floor(code / 2)], ts.action, JSON.stringify(input));
            assert.equal(code % 2 === 1, ts.enforceable, JSON.stringify(input));
            checked++;
          }
        }
      }
    }
  }
  assert.equal(checked, 3 * 2 * 2 * 6 * 2);
});
