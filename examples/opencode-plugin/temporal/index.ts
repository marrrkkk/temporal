// temporal OpenCode plugin (example).
// Gates every tool call against a monotonic time budget with a
// finalization reserve, using @mark1312/temporal. Decisions are logged
// to temporal-plugin.log in the project directory, and the agent can
// query temporal_snapshot / temporal_finish tools mid-run.
//
// Install: copy this whole directory to <project>/.opencode/plugins/temporal/,
// `npm install` inside it (for @opencode/plugin), and
// `npm install @mark1312/temporal` in the project.
// Env: TEMPORAL_TOTAL_MS (default 300000), TEMPORAL_RESERVE_MS (default 60000),
//      TEMPORAL_LOG (default <project>/temporal-plugin.log)
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { Plugin } from '@opencode/plugin';
import { createRun, systemClock } from '@mark1312/temporal';

// Defaults; setup() overrides from ctx.options (plugin config) or env.
// NOTE: env alone is unreliable — a long-lived shared OpenCode server
// process may have been started without these vars (verified 2026-12-14).
const DEFAULT_TOTAL_MS = 300_000;
const DEFAULT_RESERVE_MS = 60_000;
const caps = {
  gateNewWork: 'supported',
  cancelRunning: 'unsupported',
  injectContext: 'unknown',
  timeout: 'unsupported',
};
// Conservative prior expectations per tool until samples accumulate.
const DEFAULT_EXPECTED_MS: Record<string, number> = {
  bash: 30_000,
  shell: 30_000,
  read: 2_000,
  edit: 10_000,
  write: 10_000,
  grep: 5_000,
  glob: 5_000,
  webfetch: 15_000,
  websearch: 15_000,
  task: 60_000,
};

export default Plugin.define({
  id: 'temporal',
  async setup(ctx) {
    const totalMs = Number(ctx.options?.totalMs ?? process.env.TEMPORAL_TOTAL_MS ?? DEFAULT_TOTAL_MS);
    const reserveMs = Number(ctx.options?.reserveMs ?? process.env.TEMPORAL_RESERVE_MS ?? DEFAULT_RESERVE_MS);
    // ctx.location.directory is the project dir; ctx.directory and
    // process.cwd() are the server's own location (often the home dir) —
    // verified live 2026-12-14: logs went to ~/temporal-plugin.log until
    // this was fixed to prefer location.directory.
    const directory = ctx.location?.directory ?? ctx.directory ?? process.cwd();
    const logPath = process.env.TEMPORAL_LOG ?? join(directory, 'temporal-plugin.log');
    const run = createRun(
      { runId: 'opencode-session', totalBudgetMs: totalMs, reserveMs, mode: 'enforce' },
      systemClock(),
    );
    let seq = 0;
    const pending: string[] = [];

    const log = (rec: Record<string, unknown>) => {
      try {
        appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...rec }) + '\n');
      } catch { /* logging must never break the host */ }
    };
    log({ event: 'setup', totalMs, reserveMs, directory });

    const before = (tool: string) => {
      const operationId = `tool-${++seq}`;
      const estimate = run.estimateFor(tool);
      const expectedMs = estimate.state === 'known' ? estimate.p90Ms : (DEFAULT_EXPECTED_MS[tool] ?? 10_000);
      const snap = run.snapshot();
      const decision = run.decide(
        { operationId, operationClass: tool, classification: 'optional', expectedMs },
        caps,
      );
      log({
        event: 'before', tool, operationId, action: decision.action,
        reason: decision.reason, expectedMs: Math.round(expectedMs),
        remainingMs: Math.round(snap.remainingMs), workAllowanceMs: Math.round(snap.workAllowanceMs),
      });
      if (decision.action === 'deny' || decision.action === 'defer') {
        run.reportOutcome(decision.decisionId, 'applied');
        throw new Error(
          `temporal budget: ${decision.action} ${tool} (${decision.reason}); ` +
          `remainingMs=${Math.round(decision.evidence.remainingMs)} workAllowanceMs=${Math.round(decision.evidence.workAllowanceMs)} expectedMs=${Math.round(expectedMs)}. ` +
          `Stop starting new work, finish with a partial summary, and call temporal_finish.`,
        );
      }
      pending.push(operationId);
      run.observe({
        schemaVersion: '0.1', eventId: `start-${operationId}`, runId: run.runId,
        kind: 'tool.start', source: 'opencode-plugin', sequence: seq,
        operationId, operationClass: tool,
      });
      if (decision.enforceable) run.reportOutcome(decision.decisionId, 'applied');
    };

    const after = (tool: string, ok: boolean) => {
      const operationId = pending.shift() ?? `tool-${seq}`;
      run.observe({
        schemaVersion: '0.1', eventId: `end-${operationId}`, runId: run.runId,
        kind: 'tool.end', source: 'opencode-plugin', sequence: seq,
        operationId, operationClass: tool, status: ok ? 'ok' : 'error',
      });
      log({ event: 'after', tool, operationId, status: ok ? 'completed' : 'error' });
    };

    await ctx.tool.hook('execute.before', (event: any) => {
      before(String(event.tool));
    });
    await ctx.tool.hook('execute.after', (event: any) => {
      after(String(event.tool), event.status === 'completed' || event.status === undefined);
    });

    // Agent-queryable tools (best-effort: never let a transform failure
    // take down the hooks above).
    try {
      await ctx.tool.transform((editor: any) => {
        editor.namespace({ name: 'temporal', description: 'Time budget tools backed by @mark1312/temporal' });
        editor.add({
          name: 'snapshot',
          description: 'Current time budget: elapsedMs, remainingMs, workAllowanceMs (optional-work allowance before the reserve), estimate, stuck signals.',
          input: { type: 'object', properties: {}, additionalProperties: false },
          options: { namespace: 'temporal' },
          execute: async () => ({ output: JSON.stringify(run.snapshot()) }),
        });
        editor.add({
          name: 'finish',
          description: 'Finish the budget run with a truthful status: completed, incomplete (partial/skipped work), failed, cancelled.',
          input: {
            type: 'object',
            properties: { status: { type: 'string', enum: ['completed', 'incomplete', 'failed', 'cancelled'] } },
            required: ['status'],
            additionalProperties: false,
          },
          options: { namespace: 'temporal' },
          execute: async (input: any) => {
            const status = ['completed', 'incomplete', 'failed', 'cancelled'].includes(input?.status) ? input.status : 'incomplete';
            const summary = run.finish(status);
            log({ event: 'finish', status });
            return { output: JSON.stringify(summary) };
          },
        });
      });
    } catch (err) {
      log({ event: 'transform-failed', error: String(err) });
    }

    return () => { /* cleanup: nothing persistent to release */ };
  },
});
