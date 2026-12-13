// Claude Code command-hook cost spike (Phase 02/03 evidence).
// Feeds synthetic PreToolUse-shaped JSON payloads to a minimal Node hook
// script, one fresh subprocess per event — the shape a command-hook
// adapter would take. No Claude Code process and no model call involved:
// this measures only spawn + stdin parse + decision write, which is the
// per-event cost a subprocess adapter would add on top of the core.
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const hookScript = `
let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  const payload = JSON.parse(input);
  const tool = payload.tool_name ?? 'unknown';
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' },
    tool,
  }));
});
`;

const payload = JSON.stringify({
  hook_event_name: 'PreToolUse',
  session_id: 'spike-session',
  tool_name: 'Bash',
  tool_input: { command: 'echo spike' },
  cwd: '/workspaces/temporal',
});

const N = 25;
const samples = [];
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  const r = spawnSync(process.execPath, ['-e', hookScript], { input: payload, encoding: 'utf8' });
  samples.push(performance.now() - t0);
  if (r.status !== 0) throw new Error(`hook failed: ${r.stderr}`);
  JSON.parse(r.stdout); // decision must be parseable, as Claude Code requires
}
samples.sort((a, b) => a - b);
const median = samples[Math.floor(samples.length / 2)];
const p95 = samples[Math.min(samples.length - 1, Math.ceil(0.95 * samples.length) - 1)];
console.log(`command-hook subprocess per event (n=${N}, node ${process.version}): median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms min=${samples[0].toFixed(1)}ms max=${samples.at(-1).toFixed(1)}ms`);
console.log('compare: in-process TS full path measured 3.239-3.756 µs per start+decide+end (bench/bench.mjs)');
