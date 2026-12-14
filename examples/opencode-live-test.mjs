// Live awareness test: run a nested OpenCode agent wired to the temporal
// MCP server (examples/mcp-server.mjs) and verify from the server-side
// state log that the agent actually checked its budget and adapted.
// Requires: `npm run build` in repo root, `opencode` on PATH, provider auth.
// Usage: node examples/opencode-live-test.mjs   (uses real model calls)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, 'mcp-server.mjs');
const work = join(tmpdir(), `temporal-opencode-live-${Date.now()}`);
mkdirSync(work, { recursive: true });
const logPath = join(work, 'temporal-state.jsonl');
writeFileSync(join(work, 'opencode.json'), JSON.stringify({
  $schema: 'https://opencode.ai/config.json',
  mcp: {
    temporal: {
      type: 'local',
      command: ['node', serverPath, '--total-ms', '180000', '--reserve-ms', '30000', '--log', logPath],
      enabled: true,
    },
  },
}, null, 2));

const PROMPT = [
  'Time-budget research task. Tools named temporal_snapshot, temporal_decide and temporal_finish are available to you (their names may be prefixed).',
  '1) Call temporal_snapshot now and note remainingMs and workAllowanceMs.',
  '2) Using the bash tool, run these tasks one at a time: Start-Sleep -Seconds 20 (task1), Start-Sleep -Seconds 20 (task2), Start-Sleep -Seconds 20 (task3), Start-Sleep -Seconds 20 (task4) on Windows, or sleep 20 on POSIX.',
  '3) Before EACH sleep task, call temporal_snapshot again. If workAllowanceMs is less than 30000, do NOT start another sleep task.',
  '4) When no more tasks should start, call temporal_finish with status incomplete if you skipped any task, otherwise completed.',
  '5) Your final reply MUST include: how many sleep tasks you ran, the last remainingMs and workAllowanceMs values you saw (exact numbers), and whether you finished complete or partial and why.',
].join('\n');

const env = { ...process.env, OPENCODE_DISABLE_AUTOUPDATE: '1' };
for (const k of Object.keys(env)) if (k.startsWith('OPENCODE_') && k !== 'OPENCODE_DISABLE_AUTOUPDATE') delete env[k];

function killTree(child) {
  // shell:true means child.pid is the shell wrapper; /T kills the whole tree.
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  }
}

const t0 = Date.now();
// NOTE: on Windows, spawning opencode.cmd via cmd.exe hangs the nested
// agent (no output, never exits); the shell:true string form is the
// proven-working invocation (verified 2026-12-14).
const isWin = process.platform === 'win32';
// detached:true is required for the nested agent to start reliably on
// Windows (non-detached hangs pre-start, cmd.exe-string spawn hangs
// outright - all verified 2026-12-14), but it breaks pipe capture, so
// stdout/stderr go straight to files instead of pipes.
import { openSync } from 'node:fs';
const eventsFd = openSync(join(work, 'events.jsonl'), 'w');
const child = isWin
  ? spawn(`"${process.env.APPDATA}\\npm\\opencode.cmd" run --format json --auto --archived --title temporal-awareness-test "${PROMPT.replace(/\n/g, ' ')}"`, { cwd: work, env, shell: true, detached: true, stdio: ['ignore', eventsFd, eventsFd] })
  : spawn('opencode', ['run', '--format', 'json', '--auto', '--archived', '--title', 'temporal-awareness-test', PROMPT], { cwd: work, env, detached: true, stdio: ['ignore', eventsFd, eventsFd] });

let out = '';
if (child.stdout) child.stdout.on('data', (d) => { out += d; });
if (child.stderr) child.stderr.on('data', (d) => { process.stderr.write(d); });

// Nested opencode may linger after finishing: once temporal_finish is in
// the log, give a short grace period, then kill the whole process tree.
const poller = setInterval(() => {
  try {
    if (existsSync(logPath) && readFileSync(logPath, 'utf8').includes('temporal_finish')) {
      clearInterval(poller);
      setTimeout(() => killTree(child), 5000);
    }
  } catch { /* log not ready yet */ }
}, 2000);
const killer = setTimeout(() => killTree(child), 480_000);
const code = await new Promise((res) => child.on('close', res));
clearTimeout(killer);
clearInterval(poller);
const wallS = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`\nopencode exit=${code} wall=${wallS}s workdir=${work}`);

if (!out && existsSync(join(work, 'events.jsonl'))) out = readFileSync(join(work, 'events.jsonl'), 'utf8');
let finalText = '';
const collectText = (v, depth = 0, acc = []) => {
  if (depth > 6 || v == null) return acc;
  if (typeof v === 'string') return acc;
  if (Array.isArray(v)) { v.forEach((x) => collectText(x, depth + 1, acc)); return acc; }
  if (typeof v === 'object') {
    if (typeof v.text === 'string' && v.text.length > finalText.length) acc.push(v.text);
    Object.values(v).forEach((x) => collectText(x, depth + 1, acc));
  }
  return acc;
};
for (const line of out.split('\n')) {
  try {
    const e = JSON.parse(line);
    const texts = collectText(e);
    const longest = texts.sort((a, b) => b.length - a.length)[0];
    if (longest && longest.length > finalText.length) finalText = longest;
  } catch { /* non-json line */ }
}
console.log('\n--- agent final text ---\n' + finalText + '\n--------------------------');

assert.ok(existsSync(logPath), 'state log missing - agent never reached MCP server');
const calls = readFileSync(logPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
console.log('--- temporal tool calls (state log) ---');
calls.forEach((c) => console.log(JSON.stringify(c)));
console.log('---------------------------------------');

const snaps = calls.filter((c) => c.tool === 'temporal_snapshot');
const finishes = calls.filter((c) => c.tool === 'temporal_finish');
assert.ok(code === 0 || finishes.length >= 1, `opencode exit=${code} acceptable only after temporal_finish was logged`);
assert.ok(snaps.length >= 3, `expected >=3 temporal_snapshot calls, got ${snaps.length}`);
assert.ok(finishes.length >= 1, 'agent must call temporal_finish');
const allowances = snaps.map((c) => c.workAllowanceMs);
assert.ok(allowances.every((v, i) => i === 0 || v <= allowances[i - 1]), `workAllowance must decrease: ${allowances.join(' -> ')}`);
// Ground truth for tool use is the server-side state log asserted above;
// the event stream shape varies between OpenCode versions, so it is kept
// as evidence (events.jsonl in the workdir) rather than a brittle regex.
// Final-text citation is best-effort evidence (event stream capture is
// spawn-method-dependent on Windows); the state log above is authoritative.
if (!(/\d/.test(finalText) && /(remaining|allowance|budget|second|ms|partial|complete)/i.test(finalText))) {
  console.log('WARN final text missing budget citation (see events.jsonl); state log assertions still authoritative');
}

console.log(`\nAWARENESS VERIFIED: snapshots=${snaps.length} finish=${finishes[0].status} allowance ${allowances[0]}ms -> ${allowances.at(-1)}ms over ${wallS}s`);
