import { createHash } from 'node:crypto';
import { db } from './ledger.ts';
import { FLAG_MODELS } from './scenario.ts';

// FlagLedger's own state lives in a separate `flagledger` schema in the same Postgres,
// so it never touches Flagsmith's tables or migrations.
const g = globalThis as unknown as { __schema?: Promise<void> };

export function ensureSchema() {
  return (g.__schema ??= db().query(`
    CREATE SCHEMA IF NOT EXISTS flagledger;
    CREATE TABLE IF NOT EXISTS flagledger.settings (
      flag text PRIMARY KEY, budget_per_hour numeric NOT NULL, health_alerts boolean NOT NULL DEFAULT true,
      updated_by text, updated_at timestamptz NOT NULL DEFAULT now());
    ALTER TABLE flagledger.settings ADD COLUMN IF NOT EXISTS quota_keeps numeric;
    CREATE TABLE IF NOT EXISTS flagledger.guardrail_log (
      id serial PRIMARY KEY, flag text NOT NULL, action text NOT NULL, value text, projected_net numeric,
      by_email text, at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS flagledger.health_state (
      flag text PRIMARY KEY, status text NOT NULL, reason text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS flagledger.analyses (
      id serial PRIMARY KEY, flag text NOT NULL, fingerprint text NOT NULL, model text NOT NULL,
      input_tokens int NOT NULL, output_tokens int NOT NULL, cost_usd numeric NOT NULL, result jsonb NOT NULL,
      by_email text, at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS flagledger.flag_changes (
      id serial PRIMARY KEY, flag text NOT NULL, event text NOT NULL, segment text, enabled boolean, value text,
      by_email text, raw jsonb, at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS flagledger.rate_cards (
      flag text PRIMARY KEY, model text NOT NULL, price numeric NOT NULL, assumed numeric NOT NULL, samples int NOT NULL,
      summary jsonb NOT NULL, by_email text, at timestamptz NOT NULL DEFAULT now());
  `).then(() => undefined).catch((e) => { g.__schema = undefined; throw e; }));
}

export type FlagSettings = { flag: string; budgetPerHour: number; healthAlerts: boolean; quotaKeeps: number | null; updatedBy: string | null; updatedAt: string | null };

export async function getSettings(flag: string): Promise<FlagSettings> {
  await ensureSchema();
  const r = await db().query('SELECT * FROM flagledger.settings WHERE flag = $1', [flag]);
  const row = r.rows[0];
  return row
    ? { flag, budgetPerHour: +row.budget_per_hour, healthAlerts: row.health_alerts, quotaKeeps: row.quota_keeps == null ? null : +row.quota_keeps, updatedBy: row.updated_by, updatedAt: row.updated_at }
    : { flag, budgetPerHour: FLAG_MODELS[flag]?.defaultBudgetPerHour ?? 5, healthAlerts: true, quotaKeeps: null, updatedBy: null, updatedAt: null };
}

export async function saveSettings(flag: string, s: { budgetPerHour: number; healthAlerts: boolean; quotaKeeps?: number | null }, by: string) {
  await ensureSchema();
  await db().query(
    `INSERT INTO flagledger.settings (flag, budget_per_hour, health_alerts, quota_keeps, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (flag) DO UPDATE SET budget_per_hour = $2, health_alerts = $3,
       quota_keeps = CASE WHEN $6 THEN $4 ELSE flagledger.settings.quota_keeps END, updated_by = $5, updated_at = now()`,
    [flag, s.budgetPerHour, s.healthAlerts, s.quotaKeeps ?? null, by, s.quotaKeeps !== undefined]);
}

export async function logGuardrail(flag: string, action: 'applied' | 'reverted', value: string | null, projectedNet: number | null, by: string) {
  await ensureSchema();
  await db().query('INSERT INTO flagledger.guardrail_log (flag, action, value, projected_net, by_email) VALUES ($1,$2,$3,$4,$5)', [flag, action, value, projectedNet, by]);
}

export async function guardrailHistory(limit = 50) {
  await ensureSchema();
  const r = await db().query('SELECT * FROM flagledger.guardrail_log ORDER BY at DESC LIMIT $1', [limit]);
  return r.rows.map((x) => ({ id: x.id as number, flag: x.flag as string, action: x.action as string, value: x.value as string | null, projectedNet: x.projected_net === null ? null : +x.projected_net, by: x.by_email as string | null, at: x.at as string }));
}

export async function getHealthState(flag: string) {
  await ensureSchema();
  const r = await db().query('SELECT * FROM flagledger.health_state WHERE flag = $1', [flag]);
  return r.rows[0] ? { status: r.rows[0].status as 'healthy' | 'unhealthy', reason: r.rows[0].reason as string, sentAt: r.rows[0].sent_at as string } : null;
}

export async function setHealthState(flag: string, status: string, reason: string) {
  await ensureSchema();
  await db().query(
    `INSERT INTO flagledger.health_state (flag, status, reason, sent_at) VALUES ($1,$2,$3,now())
     ON CONFLICT (flag) DO UPDATE SET status = $2, reason = $3, sent_at = now()`, [flag, status, reason]);
}

export async function latestAnalysis(flag: string, fingerprint?: string) {
  await ensureSchema();
  const r = fingerprint
    ? await db().query('SELECT * FROM flagledger.analyses WHERE flag = $1 AND fingerprint = $2 ORDER BY at DESC LIMIT 1', [flag, fingerprint])
    : await db().query('SELECT * FROM flagledger.analyses WHERE flag = $1 ORDER BY at DESC LIMIT 1', [flag]);
  const x = r.rows[0];
  return x ? { id: x.id as number, fingerprint: x.fingerprint as string, model: x.model as string, inputTokens: x.input_tokens as number, outputTokens: x.output_tokens as number, costUsd: +x.cost_usd, result: x.result, by: x.by_email as string | null, at: x.at as string } : null;
}

export async function saveAnalysis(a: { flag: string; fingerprint: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; result: unknown; by: string }) {
  await ensureSchema();
  await db().query(
    'INSERT INTO flagledger.analyses (flag, fingerprint, model, input_tokens, output_tokens, cost_usd, result, by_email) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [a.flag, a.fingerprint, a.model, a.inputTokens, a.outputTokens, a.costUsd, JSON.stringify(a.result), a.by]);
}

// Sandbox reset: forget FlagLedger's own history for a flag (or everything).
export async function clearStore(flag?: string) {
  await ensureSchema();
  for (const t of ['guardrail_log', 'health_state', 'analyses', 'rate_cards', 'flag_changes']) {
    if (flag) await db().query(`DELETE FROM flagledger.${t} WHERE flag = $1`, [flag]);
    else await db().query(`DELETE FROM flagledger.${t}`);
  }
}

// Flagsmith environment webhook: every flag change made anywhere, so FlagLedger sees edits made outside it.
export const webhookSecret = (serverKey: string) => createHash('sha256').update(`flagledger-webhook:${serverKey}`).digest('hex');

export async function logFlagChange(c: { flag: string; event: string; segment: string | null; enabled: boolean | null; value: string | null; by: string | null; raw: unknown }) {
  await ensureSchema();
  await db().query(
    'INSERT INTO flagledger.flag_changes (flag, event, segment, enabled, value, by_email, raw) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [c.flag, c.event, c.segment, c.enabled, c.value, c.by, JSON.stringify(c.raw)]);
}

export async function flagChanges(limit = 50) {
  await ensureSchema();
  const r = await db().query('SELECT * FROM flagledger.flag_changes ORDER BY at DESC LIMIT $1', [limit]);
  return r.rows.map((x) => ({ id: x.id as number, flag: x.flag as string, event: x.event as string, segment: x.segment as string | null, enabled: x.enabled as boolean | null, value: x.value as string | null, by: x.by_email as string | null, at: x.at as string }));
}
