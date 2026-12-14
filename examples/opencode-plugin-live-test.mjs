// Live test: nested OpenCode agent + temporal plugin (examples/opencode-plugin).
// A 90s budget with a 20s reserve must BLOCK at least one of four 25s sleep
// tasks at the tool gate - no prompt cooperation required (plugin hooks
// fire regardless of what the prompt says about time).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, copyFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const work = join(tmpdir(), `temporal-plugin-live-${Date.now()}`);
mkdirSync(join(work, '.opencode/plugins/temporal'), { recursive: true });
writeFileSync(join(work, 'opencode.json'), JSON.stringify({
  $schema: 'https://opencode.ai/config.json',
  plugins: [{ package: './.opencode/plugins/temporal', options: { totalMs: 90000, reserveMs: 20000 } }],
}, null, 2));
writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'plugin-live-test', type: 'module', version: '1.0.0' }, null, 2));
copyFileSync(join(here, 'opencode-plugin/temporal/index.ts'), join(work, '.opencode/plugins/temporal/index.ts'));
copyFileSync(join(here, 'opencode-plugin/temporal/package.json'), join(work, '.opencode/plugins/temporal/package.json'));
const inst = spawnSync('npm', ['install', '@mark1312/temporal', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: work, encoding: 'utf8', shell: true });
assert.equal(inst.status, 0, `npm install failed: ${inst.stderr}`);
// Plugin-local dep: the V2 loader resolves @opencode/plugin from the
// plugin directory (verified 2026-12-14).
const pinst = spawnSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: join(work, '.opencode/plugins/temporal'), encoding: 'utf8', shell: true });
assert.equal(pinst.status, 0, `plugin npm install failed: ${pinst.stderr}`);

const PROMPT = 'Run these bash commands one at a time, waiting for each to finish: Start-Sleep -Seconds 25 (call it task1), then Start-Sleep -Seconds 25 (task2), then Start-Sleep -Seconds 25 (task3), then Start-Sleep -Seconds 25 (task4). After all attempts, your final reply must say how many sleeps actually ran to completion and any errors you saw.';

const env = { ...process.env, OPENCODE_DISABLE_AUTOUPDATE: '1', TEMPORAL_TOTAL_MS: '90000', TEMPORAL_RESERVE_MS: '20000' };
for (const k of Object.keys(env)) if (k.startsWith('OPENCODE_') && k !== 'OPENCODE_DISABLE_AUTOUPDATE') delete env[k];

const t0 = Date.now();
const opencmd = process.env.APPDATA + '\\npm\\opencode.cmd';
const eventsFd = (await import('node:fs')).openSync(join(work, 'events.jsonl'), 'w');
const child = spawn(`"${opencmd}" run --format json --auto --archived --title temporal-plugin-test "${PROMPT}"`, {
  cwd: work, env, shell: true, detached: true, stdio: ['ignore', eventsFd, eventsFd],
});
const logPath = join(work, 'temporal-plugin.log');
const poller = setInterval(() => {
  try {
    if (existsSync(logPath)) {
      const lines = readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
      const blocked = lines.some((l) => /"action":"(deny|defer)"/.test(l));
      if (blocked) {
        clearInterval(poller);
        setTimeout(() => spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }), 8000);
      }
    }
  } catch { /* probes */ }
}, 3000);
const killer = setTimeout(() => spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }), 600_000);
const code = await new Promise((res) => child.on('close', res));
clearInterval(poller); clearTimeout(killer);
const wallS = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`exit=${code} wall=${wallS}s workdir=${work}`);

assert.ok(existsSync(logPath), 'plugin log missing - plugin never loaded (check .opencode/plugins/temporal/index.ts discovery)');
const calls = readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
console.log('--- plugin log ---');
calls.forEach((c) => console.log(JSON.stringify(c)));
console.log('------------------');

const setup = calls.find((c) => c.event === 'setup');
assert.ok(setup, 'plugin setup must be logged');
const blocked = calls.filter((c) => c.event === 'before' && (c.action === 'deny' || c.action === 'defer'));
const bashCompleted = calls.filter((c) => c.event === 'after' && (c.tool === 'bash' || c.tool === 'shell') && c.status === 'completed');
assert.ok(blocked.length >= 1, `plugin must block at least one tool call (blocked=${blocked.length}, completed bash=${bashCompleted.length})`);
assert.ok(bashCompleted.length < 4, 'not all 4 sleeps may complete under a 90s budget with 20s reserve');
console.log(`PLUGIN GATE VERIFIED: blocked=${blocked.length} (${blocked[0].action}: ${blocked[0].reason} on ${blocked[0].tool}) completedBash=${bashCompleted.length}/4 wall=${wallS}s`);
