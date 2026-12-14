// Minimal MCP (stdio, ndjson) server exposing temporal budget tools.
// Usage: node examples/mcp-server.mjs --total-ms 180000 --reserve-ms 30000 --log <path>
// Requires a prior `npm run build` in the repo root (imports dist/).
// Every tool call appends one JSON line to the state log so a host can
// verify from the server side that the agent actually checked its budget.
import { appendFileSync } from 'node:fs';
import { createRun, systemClock } from '../dist/src/index.js';
import pkg from '../package.json' with { type: 'json' };

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : dflt;
};
const totalMs = Number(arg('--total-ms', '180000'));
const reserveMs = Number(arg('--reserve-ms', '30000'));
const logPath = arg('--log', 'temporal-state.jsonl');

const run = createRun(
  { runId: 'mcp-agent', totalBudgetMs: totalMs, reserveMs, mode: 'observe' },
  systemClock(),
);
const caps = { gateNewWork: 'supported', cancelRunning: 'unsupported', injectContext: 'supported', timeout: 'unsupported' };

function log(tool, extra = {}) {
  const s = run.snapshot();
  appendFileSync(logPath, JSON.stringify({
    tool, at: new Date().toISOString(),
    elapsedMs: Math.round(s.elapsedMs), remainingMs: Math.round(s.remainingMs),
    workAllowanceMs: Math.round(s.workAllowanceMs), expired: s.expired, ...extra,
  }) + '\n');
}

const TOOLS = [
  {
    name: 'temporal_snapshot',
    description: 'Get current time budget snapshot: elapsedMs, remainingMs, workAllowanceMs (time left for optional work before the finalization reserve), expired, estimate, stuck signals.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'temporal_decide',
    description: 'Ask whether an optional/required operation fits the remaining work allowance. Returns advice with evidence (expectedMs vs workAllowanceMs).',
    inputSchema: {
      type: 'object',
      properties: {
        operationId: { type: 'string' },
        expectedMs: { type: 'number' },
        classification: { type: 'string', enum: ['optional', 'required'] },
      },
      required: ['operationId', 'expectedMs'],
    },
  },
  {
    name: 'temporal_finish',
    description: 'Finish the run with a truthful status: completed (all work done), incomplete (partial/skipped work), failed, or cancelled.',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['completed', 'incomplete', 'failed', 'cancelled'] } },
      required: ['status'],
    },
  },
];

function callTool(name, args = {}) {
  if (name === 'temporal_snapshot') {
    log('temporal_snapshot');
    return JSON.stringify(run.snapshot());
  }
  if (name === 'temporal_decide') {
    const d = run.decide(
      { operationId: String(args.operationId ?? 'op'), expectedMs: Number(args.expectedMs), classification: args.classification === 'required' ? 'required' : 'optional' },
      caps,
    );
    log('temporal_decide', { decision: d.action, reason: d.reason });
    return JSON.stringify(d);
  }
  if (name === 'temporal_finish') {
    const status = ['completed', 'incomplete', 'failed', 'cancelled'].includes(args.status) ? args.status : 'incomplete';
    const summary = run.finish(status);
    log('temporal_finish', { status });
    return JSON.stringify(summary);
  }
  throw new Error(`unknown tool ${name}`);
}

function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
  if (method === 'initialize') {
    return reply({
      protocolVersion: params?.protocolVersion ?? '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'temporal', version: pkg.version },
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const text = callTool(params?.name, params?.arguments ?? {});
      return reply({ content: [{ type: 'text', text }], isError: false });
    } catch (e) {
      return reply({ content: [{ type: 'text', text: String(e?.message ?? e) }], isError: true });
    }
  }
  if (id !== undefined) {
    return reply({ error: { code: -32601, message: `method not found: ${method}` } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch { /* malformed line: skip */ }
  }
});
process.stdin.on('end', () => process.exit(0));
