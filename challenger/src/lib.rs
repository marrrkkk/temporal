//! Benchmark-only Rust challenger mirroring `evaluateAdmission` in src/policy.ts.
//!
//! Encoding: mode 0=observe, 1=advise, 2=enforce. Returns action_code * 2 +
//! enforceable, where action_code is 0=allow, 1=advise, 2=defer, 3=deny.

use napi_derive::napi;

const ALLOW: i32 = 0;
const ADVISE: i32 = 1;
const DEFER: i32 = 2;
const DENY: i32 = 3;

fn outcome(action: i32, enforceable: bool) -> i32 {
    action * 2 + i32::from(enforceable)
}

#[napi]
pub fn evaluate_admission(
    remaining_ms: f64,
    work_allowance_ms: f64,
    expired: bool,
    required: bool,
    expected_ms: f64,
    has_expected: bool,
    mode: i32,
    gate_supported: bool,
) -> i32 {
    let enforceable = mode == 2 && gate_supported;

    if required {
        return outcome(ALLOW, enforceable);
    }
    if !has_expected {
        return outcome(ADVISE, false);
    }
    if !enforceable {
        if expected_ms <= work_allowance_ms && !expired {
            return outcome(ALLOW, false);
        }
        return outcome(ADVISE, false);
    }
    if expired {
        return outcome(DENY, true);
    }
    if expected_ms > remaining_ms {
        return outcome(DENY, true);
    }
    if expected_ms > work_allowance_ms {
        return outcome(DEFER, true);
    }
    outcome(ALLOW, true)
}
