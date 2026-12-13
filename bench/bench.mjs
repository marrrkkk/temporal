// Phase 01 performance gate harness (see docs/plans/testing-and-benchmarking.md).
// Modes: A host-only, B disabled guard, C TypeScript (pure + full run path),
// D Rust via Node-API binding. Sequential, same process/machine.
// Usage: npm run build && node bench/bench.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import { createRequire } from 'node:module';
import {
  FakeClock,
  createRun,
  createRunRegistry,
  evaluateAdmission,
} from '../dist/src/index.js';

const require = createRequire(import.meta.url);
const rustPath = new URL('../challenger/temporal_challenger.node', import.meta.url).pathname;
const rust = existsSync(rustPath) ? require(rustPath).evaluateAdmission : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const pct = (xs, q) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)];
const rssMB = () => process.memoryUsage().rss / 1048576;

// Deterministic candidate stream (shared fixture logic for C-pure and D).
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const N = 200_000;
const rand = mulberry32(42);
const candidates = Array.from({ length: N }, () => {
  const remainingMs = 1_000 + Math.floor(rand() * 60_000);
  return {
    remainingMs,
    workAllowanceMs: Math.max(0, remainingMs - 10_000),
    expired: false,
    classification: rand() < 0.2 ? 'required' : 'optional',
    expectedMs: Math.floor(rand() * 20_000),
    mode: 'enforce',
    gateSupported: true,
  };
});

function batchUs(label, fn, rounds = 7) {
  const per = [];
  for (let r = 0; r < rounds; r++) {
    const t0 = performance.now();
    const sink = fn();
    per.push(((performance.now() - t0) * 1000) / N);
    if (r === 0) var firstSink = sink;
  }
  console.log(`${label}: median ${median(per).toFixed(3)} µs/op (min ${Math.min(...per).toFixed(3)}, rounds=${rounds}, sink=${firstSink})`);
  return median(per);
}

async function main() {
  const results = {
    env: {
      node: process.version,
      platform: `${os.platform()} ${os.arch()}`,
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      totalMemGB: (os.totalmem() / 1073741824).toFixed(1),
      date: new Date().toISOString(),
      host: os.hostname(),
    },
    binding: rust ? 'present' : 'absent (D skipped)',
    modes: {},
    admissionLatencyUs: {},
    coldImport: {},
    idle: {},
    saturation: {},
  };

  // Warm up JIT + allocator.
  batchUs('warmup', () => evaluateAdmission(candidates[0]), 1);

  // A: host-only arithmetic loop (no library involvement).
  results.modes.hostOnlyUsPerOp = batchUs('A host-only', () => {
    let s = 0;
    for (const c of candidates) s += c.remainingMs - c.workAllowanceMs;
    return s;
  });
  // B: disabled guard — the early-exit a disabled library would take per event.
  results.modes.disabledUsPerOp = batchUs('B disabled guard', () => {
    const enabled = false;
    let s = 0;
    for (const c of candidates) { if (!enabled) continue; s += c.expectedMs; }
    return s;
  });
  // C-pure: TypeScript admission rule on identical inputs.
  results.modes.tsPureUsPerOp = batchUs('C TS evaluateAdmission', () => {
    let s = 0;
    for (const c of candidates) s += evaluateAdmission(c).action.length;
    return s;
  });
  // D: Rust through the Node-API binding on identical inputs (+ parity spot check).
  if (rust) {
    results.modes.rustBindingUsPerOp = batchUs('D Rust binding', () => {
      let s = 0;
      for (const c of candidates) {
        s += rust(c.remainingMs, c.workAllowanceMs, c.expired, c.classification === 'required', c.expectedMs, true, 2, true);
      }
      return s;
    });
    let mismatches = 0;
    for (let i = 0; i < candidates.length; i += 997) {
      const c = candidates[i];
      const ts = evaluateAdmission(c);
      const code = rust(c.remainingMs, c.workAllowanceMs, c.expired, c.classification === 'required', c.expectedMs, true, 2, true);
      const names = ['allow', 'advise', 'defer', 'deny'];
      if (names[Math.floor(code / 2)] !== ts.action || (code % 2 === 1) !== ts.enforceable) mismatches++;
    }
    results.parityMismatches = mismatches;
    console.log(`parity spot-check mismatches: ${mismatches}`);
  }

  // C-full: createRun + observe(start/end) + decide per candidate pair.
  {
    const clock = new FakeClock(0, 0);
    const run = createRun({ runId: 'bench', totalBudgetMs: 10_000_000, reserveMs: 60_000, mode: 'enforce' }, clock);
    const caps = { gateNewWork: 'supported', cancelRunning: 'unknown', injectContext: 'unknown', timeout: 'unknown' };
    const t0 = performance.now();
    let seq = 0;
    for (let i = 0; i < N; i += 2) {
      const c = candidates[i];
      run.observe({ schemaVersion: '0.1', eventId: `s${seq}`, runId: 'bench', kind: 'tool.start', source: 'bench', sequence: ++seq, operationId: `op${i}` });
      clock.advance(1);
      run.decide({ operationId: `op${i}`, operationClass: 'tool', classification: c.classification, expectedMs: c.expectedMs }, caps);
      run.observe({ schemaVersion: '0.1', eventId: `e${seq}`, runId: 'bench', kind: 'tool.end', source: 'bench', sequence: ++seq, operationId: `op${i}`, status: 'ok' });
    }
    const usPerPair = ((performance.now() - t0) * 1000) / (N / 2);
    results.modes.tsFullUsPerStartDecideEnd = usPerPair;
    console.log(`C TS full run path (start+decide+end): ${usPerPair.toFixed(3)} µs/triple`);
    run.finish('completed');
  }

  // Admission latency distributions (per-call timing; includes timer overhead).
  function latencyDist(label, fn, count = 20_000) {
    const xs = [];
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      fn(i);
      xs.push((performance.now() - t0) * 1000);
    }
    const r = { p50: pct(xs, 0.5), p95: pct(xs, 0.95), p99: pct(xs, 0.99) };
    console.log(`${label} latency µs: p50=${r.p50.toFixed(2)} p95=${r.p95.toFixed(2)} p99=${r.p99.toFixed(2)}`);
    return r;
  }
  results.admissionLatencyUs.tsPure = latencyDist('C TS pure', (i) => evaluateAdmission(candidates[i % N]));
  if (rust) {
    results.admissionLatencyUs.rustBinding = latencyDist('D Rust binding', (i) => {
      const c = candidates[i % N];
      return rust(c.remainingMs, c.workAllowanceMs, c.expired, c.classification === 'required', c.expectedMs, true, 2, true);
    });
  }

  // Idle: armed runs, no events, 3s. CPU delta + library-owned timer count.
  {
    const clock = new FakeClock(0, 0);
    const runs = Array.from({ length: 10 }, (_, i) =>
      createRun({ runId: `idle${i}`, totalBudgetMs: 60_000, reserveMs: 5_000 }, clock));
    const timersBefore = process._getActiveHandles().filter((h) => h.constructor?.name === 'Timeout').length;
    const cpu0 = process.cpuUsage();
    await sleep(3000);
    const cpu1 = process.cpuUsage();
    const timersAfter = process._getActiveHandles().filter((h) => h.constructor?.name === 'Timeout').length;
    results.idle = {
      armedRuns: 10,
      windowS: 3,
      cpuUserMs: (cpu1.user - cpu0.user) / 1000,
      cpuSystemMs: (cpu1.system - cpu0.system) / 1000,
      timeoutHandlesBefore: timersBefore,
      timeoutHandlesAfter: timersAfter,
      note: 'Timeout handles include the bench sleep timer itself; no library timers are created by construction (no setTimeout/setInterval in src).',
    };
    console.log(`idle 3s cpu: user=${results.idle.cpuUserMs.toFixed(1)}ms sys=${results.idle.cpuSystemMs.toFixed(1)}ms timeouts ${timersBefore}->${timersAfter}`);
    runs.forEach((r) => r.finish('cancelled'));
  }

  // Cold import in fresh processes (library vs bare).
  {
    const script = (spec) => `const t0=performance.now(); const m=await import(${JSON.stringify(spec)}); console.log(JSON.stringify({ms:performance.now()-t0, rss:process.memoryUsage().rss/1048576, keys:Object.keys(m).length}))`;
    const sample = (spec) => {
      const out = execFileSync(process.execPath, ['--input-type=module', '-e', script(spec)], { encoding: 'utf8' });
      return JSON.parse(out.trim().split('\n').at(-1));
    };
    const distUrl = new URL('../dist/src/index.js', import.meta.url).href;
    const lib = Array.from({ length: 9 }, () => sample(distUrl));
    const bare = Array.from({ length: 9 }, () => sample('node:os'));
    results.coldImport = {
      libraryMsMedian: median(lib.map((x) => x.ms)),
      libraryRssMBMedian: median(lib.map((x) => x.rss)),
      bareMsMedian: median(bare.map((x) => x.ms)),
      bareRssMBMedian: median(bare.map((x) => x.rss)),
    };
    console.log(`cold import ms: lib=${results.coldImport.libraryMsMedian.toFixed(1)} bare=${results.coldImport.bareMsMedian.toFixed(1)}; rssMB lib=${results.coldImport.libraryRssMBMedian.toFixed(1)} bare=${results.coldImport.bareRssMBMedian.toFixed(1)}`);
  }

  // Saturation + cleanup: 100 runs at cap, overflow ops, finish all, retained RSS.
  {
    const clock = new FakeClock(0, 0);
    const registry = createRunRegistry(clock, 100);
    const rss0 = rssMB();
    const handles = [];
    for (let i = 0; i < 100; i++) handles.push(registry.create({ runId: `sat${i}`, totalBudgetMs: 60_000 }));
    let refused = false;
    try { registry.create({ runId: 'sat-overflow', totalBudgetMs: 1_000 }); } catch { refused = true; }
    for (const h of handles) {
      for (let j = 0; j < 10; j++) {
        h.observe({ schemaVersion: '0.1', eventId: `x${j}`, runId: h.runId, kind: 'tool.start', source: 's', operationId: `o${j}` });
      }
    }
    const rssFull = rssMB();
    handles.forEach((h) => h.finish('cancelled'));
    global.gc?.();
    const rssAfter = rssMB();
    results.saturation = {
      runsAtCap: 100,
      refusedBeyondCap: refused,
      activeAfterFinish: registry.activeCount(),
      rssDeltaAtCapMB: rssFull - rss0,
      rssRetainedAfterFinishMB: rssAfter - rss0,
      note: 'Sequential same-process RSS; allocator retention included. GC exposed only with --expose-gc.',
    };
    console.log(`saturation: refused=${refused} activeAfter=${registry.activeCount()} rssAtCapDelta=${(rssFull - rss0).toFixed(2)}MB retained=${(rssAfter - rss0).toFixed(2)}MB`);
  }

  writeFileSync(new URL('./results-phase01.json', import.meta.url), JSON.stringify(results, null, 2));
  console.log('wrote bench/results-phase01.json');
}

main().catch((e) => { console.error(e); process.exit(1); });
