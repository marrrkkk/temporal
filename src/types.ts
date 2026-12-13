export type RunStatus = 'completed' | 'incomplete' | 'failed' | 'cancelled';
export type RunPhase = 'working' | 'finalizing' | 'finished';
export type PolicyMode = 'observe' | 'advise' | 'enforce';
export type CapabilityState = 'supported' | 'unsupported' | 'unknown';

/** What an adapter can actually do, declared per host version. Unknown is not supported. */
export interface Capabilities {
  gateNewWork: CapabilityState;
  cancelRunning: CapabilityState;
  injectContext: CapabilityState;
  timeout: CapabilityState;
}

export const DEFAULT_CAPABILITIES: Capabilities = {
  gateNewWork: 'unknown',
  cancelRunning: 'unknown',
  injectContext: 'unknown',
  timeout: 'unknown',
};

export interface RunLimits {
  maxOpenOperations: number;
  dedupeWindow: number;
  samplesPerClass: number;
  maxClasses: number;
}

export interface RunConfig {
  runId: string;
  /** Monotonic duration budget in ms. Mutually exclusive with deadlineUtcMs. */
  totalBudgetMs?: number;
  /** Absolute UTC deadline in ms epoch; translated to a monotonic duration once at start. */
  deadlineUtcMs?: number;
  /** Verification/finalization reserve in ms; bounded by the total budget. Default 0. */
  reserveMs?: number;
  /** Default 'observe': advice only, never claimed enforcement. */
  mode?: PolicyMode;
  limits?: Partial<RunLimits>;
  /** Completed samples required before an estimate is reported as known. Default 5. */
  minEstimateSamples?: number;
  /** Trusted plan size, required for a remaining-work ETA. */
  totalMilestones?: number;
  /** Arm the no-progress stuck signal only when set. */
  stuckNoProgressMs?: number;
  /** Same-signature errors required for the repeated-error signal. Default 5. */
  stuckRepeatThreshold?: number;
  parentRunId?: string;
}

/**
 * Minimal normalized event. Extra fields are ignored and never stored:
 * raw prompts, tool arguments/results, and secrets must not enter the core.
 */
export interface TemporalEvent {
  schemaVersion: string;
  eventId: string;
  runId: string;
  kind: string;
  source: string;
  sequence?: number;
  operationId?: string;
  parentRunId?: string;
  operationClass?: string;
  status?: 'ok' | 'error' | 'timeout' | 'cancelled';
  attempt?: number;
  milestone?: string;
  /** Host-supplied minimal local fingerprint (already normalized, no raw content). */
  signature?: string;
  elapsedNs?: number;
  wallTimeUtcMs?: number;
  [key: string]: unknown;
}

export interface Coverage {
  eventsAccepted: number;
  duplicateEvents: number;
  invalidEvents: number;
  unknownKinds: number;
  missingStarts: number;
  duplicateStarts: number;
  sequenceGaps: number;
  lateEvents: number;
  openOperations: number;
  overflowEvents: number;
}

export type OperationEstimate =
  | { state: 'unknown'; reason: 'insufficient_samples'; samples: number }
  | { state: 'known'; operationClass: string; samples: number; p50Ms: number; p90Ms: number };

export type RunEstimate =
  | { state: 'unknown'; reason: 'no_plan' | 'insufficient_samples' | 'no_progress' }
  | {
      state: 'known';
      remainingMsLow: number;
      remainingMsHigh: number;
      basisSamples: number;
      completedMilestones: number;
      totalMilestones: number;
    };

export type StuckSignalKind =
  | 'repeated_error'
  | 'long_running_operation'
  | 'no_progress';

export interface StuckSignal {
  kind: StuckSignalKind;
  evidence: Record<string, number | string>;
}

export interface TemporalSnapshot {
  runId: string;
  phase: RunPhase;
  status: RunStatus | null;
  elapsedMs: number;
  remainingMs: number;
  workAllowanceMs: number;
  reserveMs: number;
  /** Original wall deadline (or projected presentation deadline for relative budgets). */
  deadlineUtcMs: number | null;
  expired: boolean;
  cancelRecommended: boolean;
  wallJumpCount: number;
  estimate: RunEstimate;
  stuck: { suspected: boolean; signals: StuckSignal[] };
  coverage: Coverage;
}

export interface Candidate {
  operationId: string;
  operationClass?: string;
  /** Trusted host classification; the core cannot infer this from content. */
  classification: 'optional' | 'required';
  /** Host expectation in ms; falls back to the empirical p90 for the class. */
  expectedMs?: number;
  attempt?: number;
}

export type DecisionAction = 'allow' | 'advise' | 'defer' | 'deny' | 'request_cancel';

export interface Decision {
  decisionId: string;
  action: DecisionAction;
  /** True only when an opt-in enforce mode met a supported gate. */
  enforceable: boolean;
  applied: boolean;
  reason: string;
  evidence: {
    remainingMs: number;
    workAllowanceMs: number;
    expectedMs: number | null;
    estimateState: 'known' | 'unknown';
  };
}

export type DecisionOutcome = 'applied' | 'ignored' | 'failed';

export interface RunSummary {
  runId: string;
  status: RunStatus;
  elapsedMs: number;
  remainingMs: number;
  reserveUsedMs: number;
  deadlineUtcMs: number | null;
  expiredAtFinish: boolean;
  coverage: Coverage;
  decisions: { proposed: number; applied: number; enforceable: number };
  stuckSuspected: boolean;
  estimateState: 'known' | 'unknown';
}

export interface RunHandle {
  readonly runId: string;
  observe(event: TemporalEvent): void;
  snapshot(): TemporalSnapshot;
  estimateFor(operationClass: string): OperationEstimate;
  decide(candidate: Candidate, capabilities?: Capabilities): Decision;
  reportOutcome(decisionId: string, outcome: DecisionOutcome): boolean;
  finish(status: RunStatus): RunSummary;
}
