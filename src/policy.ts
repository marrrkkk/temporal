import type { PolicyMode } from './types.ts';

export interface AdmissionInput {
  remainingMs: number;
  workAllowanceMs: number;
  expired: boolean;
  classification: 'optional' | 'required';
  /** Conservative expected duration; null means evidence is insufficient. */
  expectedMs: number | null;
  mode: PolicyMode;
  gateSupported: boolean;
}

export type AdmissionAction = 'allow' | 'advise' | 'defer' | 'deny';

export interface AdmissionResult {
  action: AdmissionAction;
  enforceable: boolean;
  reason: string;
}

/**
 * Pure admission rule shared by the TypeScript core and the Rust challenger.
 * Enforcement requires opt-in mode plus a supported gate; everything else
 * degrades to advice and says so.
 */
export function evaluateAdmission(input: AdmissionInput): AdmissionResult {
  const enforceable = input.mode === 'enforce' && input.gateSupported;

  if (input.classification === 'required') {
    return { action: 'allow', enforceable, reason: 'required_operation' };
  }
  if (input.expectedMs === null) {
    return { action: 'advise', enforceable: false, reason: 'insufficient_evidence' };
  }
  if (!enforceable) {
    if (input.expectedMs <= input.workAllowanceMs && !input.expired) {
      return { action: 'allow', enforceable: false, reason: 'within_work_allowance' };
    }
    return {
      action: 'advise',
      enforceable: false,
      reason: input.mode === 'enforce' ? 'degraded_capability_missing' : 'over_work_allowance_advisory',
    };
  }
  if (input.expired) return { action: 'deny', enforceable: true, reason: 'expired' };
  if (input.expectedMs > input.remainingMs) {
    return { action: 'deny', enforceable: true, reason: 'exceeds_remaining' };
  }
  if (input.expectedMs > input.workAllowanceMs) {
    return { action: 'defer', enforceable: true, reason: 'exceeds_work_allowance' };
  }
  return { action: 'allow', enforceable: true, reason: 'within_work_allowance' };
}
