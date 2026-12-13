import { createRun, type Clock, type Capabilities, type Decision, type RunConfig, type RunHandle, type RunSummary } from '../src/index.ts';

export type WrapCapabilities = Capabilities;

/** Thrown when an enforceable admission decision stops a wrapped operation. */
export class TemporalDeniedError extends Error {
  readonly decision: Decision;
  constructor(decision: Decision) {
    super(`temporal admission ${decision.action}: ${decision.reason}`);
    this.name = 'TemporalDeniedError';
    this.decision = decision;
  }
}

export interface WrapOperationOptions {
  operationId: string;
  operationClass?: string;
  classification?: 'optional' | 'required';
  expectedMs?: number;
  milestoneOnSuccess?: string;
}

const seqByRun = new WeakMap<RunHandle, number>();
function nextSeq(run: RunHandle): number {
  const next = (seqByRun.get(run) ?? 0) + 1;
  seqByRun.set(run, next);
  return next;
}

function event(run: RunHandle, kind: string, extra: Record<string, unknown> = {}) {
  const seq = nextSeq(run);
  return {
    schemaVersion: '0.1',
    eventId: `wrap-${run.runId}-${seq}`,
    runId: run.runId,
    kind,
    source: 'ts-wrapper',
    sequence: seq,
    ...extra,
  };
}

/**
 * Wrap one caller-owned async operation with observe + opt-in admission.
 * Only operations routed through here are gated; nothing else is intercepted
 * or claimed. Enforcement happens only when the run mode is 'enforce' and
 * the caller declares a supported gate via capabilities.
 */
export async function wrapOperation<T>(
  run: RunHandle,
  capabilities: WrapCapabilities,
  options: WrapOperationOptions,
  fn: () => Promise<T>,
): Promise<T> {
  const operationClass = options.operationClass ?? 'tool';
  const decision = run.decide(
    {
      operationId: options.operationId,
      operationClass,
      classification: options.classification ?? 'optional',
      ...(options.expectedMs !== undefined ? { expectedMs: options.expectedMs } : {}),
    },
    capabilities,
  );

  if (decision.action === 'deny' || decision.action === 'defer') {
    run.reportOutcome(decision.decisionId, 'applied');
    throw new TemporalDeniedError(decision);
  }

  run.observe(event(run, 'tool.start', { operationId: options.operationId, operationClass }));
  try {
    const result = await fn();
    run.observe(event(run, 'tool.end', { operationId: options.operationId, operationClass, status: 'ok' }));
    if (options.milestoneOnSuccess) {
      run.observe(event(run, 'progress', { milestone: options.milestoneOnSuccess }));
    }
    if (decision.enforceable) run.reportOutcome(decision.decisionId, 'applied');
    return result;
  } catch (err) {
    run.observe(event(run, 'tool.end', { operationId: options.operationId, operationClass, status: 'error' }));
    if (decision.enforceable) run.reportOutcome(decision.decisionId, 'applied');
    throw err;
  }
}

/**
 * Run a caller-owned workflow under a temporal run. Finishes 'completed' when
 * the workflow returns and 'failed' when it throws (the error propagates).
 * A workflow that stops early should finish the run itself with 'incomplete'
 * before returning; finish is idempotent, so the recorded status is kept.
 */
export async function withTemporalRun<T>(
  config: RunConfig,
  clock: Clock,
  capabilities: WrapCapabilities,
  fn: (run: RunHandle) => Promise<T>,
): Promise<{ result: T; summary: RunSummary }> {
  const run = createRun(config, clock);
  try {
    const result = await fn(run);
    return { result, summary: run.finish('completed') };
  } catch (err) {
    run.finish('failed');
    throw err;
  }
}
