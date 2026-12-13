// Fake host: a scripted agent loop with no model or network calls.
// Shows observation, reserve-protected admission, and an honest partial result.
import { FakeClock, createRun, type Capabilities } from '../src/index.ts';

const clock = new FakeClock(1_700_000_000_000, 0);
const run = createRun(
  {
    runId: 'fake-1',
    totalBudgetMs: 60_000,
    reserveMs: 10_000,
    mode: 'enforce',
    totalMilestones: 4,
    minEstimateSamples: 2,
  },
  clock,
);

// This fake host can gate new work before a tool call; it cannot cancel running work.
const caps: Capabilities = {
  gateNewWork: 'supported',
  cancelRunning: 'unsupported',
  injectContext: 'supported',
  timeout: 'unsupported',
};

let seq = 0;
const ev = (kind: string, extra: Record<string, unknown> = {}) => ({
  schemaVersion: '0.1',
  eventId: `e${++seq}`,
  runId: 'fake-1',
  kind,
  source: 'fake-host',
  sequence: seq,
  ...extra,
});

function toolCall(id: string, durationMs: number, classification: 'optional' | 'required'): boolean {
  const decision = run.decide(
    { operationId: id, operationClass: 'tool', classification, expectedMs: durationMs },
    caps,
  );
  console.log(
    `decide ${id} (${classification}, ${durationMs}ms): ${decision.action} ` +
      `[enforceable=${decision.enforceable}] ${decision.reason}`,
  );
  if (decision.action === 'deny' || decision.action === 'defer') {
    run.reportOutcome(decision.decisionId, 'applied');
    return false;
  }
  run.observe(ev('tool.start', { operationId: id }));
  clock.advance(durationMs);
  run.observe(ev('tool.end', { operationId: id, status: 'ok' }));
  if (decision.enforceable) run.reportOutcome(decision.decisionId, 'applied');
  return true;
}

// Milestone 1-2: quick exploratory calls fit easily.
toolCall('read-1', 5_000, 'optional');
run.observe(ev('progress', { milestone: 'survey' }));
toolCall('read-2', 8_000, 'optional');
run.observe(ev('progress', { milestone: 'design' }));

console.log('snapshot mid-run:', JSON.stringify(run.snapshot(), null, 1));

// A big optional refactor no longer fits the work allowance (reserve protected).
toolCall('big-refactor', 45_000, 'optional');
// Required verification may still spend the reserve.
toolCall('verify', 6_000, 'required');
run.observe(ev('progress', { milestone: 'verified' }));

console.log('estimate for tool class:', JSON.stringify(run.estimateFor('tool')));
console.log('final snapshot:', JSON.stringify(run.snapshot(), null, 1));

// The run ends without milestone 4: reported incomplete, never upgraded to success.
console.log('summary:', JSON.stringify(run.finish('incomplete'), null, 1));
