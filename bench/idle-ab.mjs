// Paired fresh-process idle A/B (Phase 01 follow-up).
// Each sample spawns a fresh node process: bare sleep vs sleep after
// importing the library and creating 10 armed runs. CPU deltas compared.
import { execFileSync } from 'node:child_process';

const distUrl = new URL('../dist/src/index.js', import.meta.url).href;
const WINDOW_MS = 3000;
const SAMPLES = 5;

const bare = `
const c0 = process.cpuUsage();
await new Promise((r) => setTimeout(r, ${WINDOW_MS}));
const c1 = process.cpuUsage();
console.log(JSON.stringify({ userMs: (c1.user - c0.user) / 1000, sysMs: (c1.system - c0.system) / 1000 }));
`;

const lib = `
const lib = await import(${JSON.stringify(distUrl)});
const runs = Array.from({ length: 10 }, (_, i) =>
  lib.createRun({ runId: 'idle' + i, totalBudgetMs: 60000, reserveMs: 5000 }, lib.systemClock()));
const c0 = process.cpuUsage();
await new Promise((r) => setTimeout(r, ${WINDOW_MS}));
const c1 = process.cpuUsage();
runs.forEach((r) => r.finish('cancelled'));
console.log(JSON.stringify({ userMs: (c1.user - c0.user) / 1000, sysMs: (c1.system - c0.system) / 1000 }));
`;

function sample(script) {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  return JSON.parse(out.trim().split('\n').at(-1));
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const bareSamples = [];
const libSamples = [];
for (let i = 0; i < SAMPLES; i++) {
  bareSamples.push(sample(bare));
  libSamples.push(sample(lib));
}
const sum = (s) => s.userMs + s.sysMs;
const bareMed = median(bareSamples.map(sum));
const libMed = median(libSamples.map(sum));
console.log(`window=${WINDOW_MS}ms samples=${SAMPLES} (alternating fresh processes)`);
console.log(`bare  median total CPU ms: ${bareMed.toFixed(2)}  samples=${bareSamples.map((s) => sum(s).toFixed(1)).join(',')}`);
console.log(`lib   median total CPU ms: ${libMed.toFixed(2)}  samples=${libSamples.map((s) => sum(s).toFixed(1)).join(',')}`);
console.log(`incremental (lib-bare) median: ${(libMed - bareMed).toFixed(2)} ms over ${WINDOW_MS} ms window`);
