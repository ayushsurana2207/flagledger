import pg from 'pg';
import { config, getState } from './config.ts';
import type { Flag } from './flags.ts';
import type { Arm } from './scenario.ts';

export type Plan = string; // the cohort: the `plan` value events carry

// Flagsmith stores SDK events in its own Postgres (warehouse source "flagsmith_database").
export const EVENTS_TABLE = 'experimentation_sdkexperimentationevent';

const g = globalThis as unknown as { __pool?: pg.Pool };
// shortcut: reads Flagsmith's DB with the owner role; use a read-only role in production.
export const db = () => (g.__pool ??= new pg.Pool({ connectionString: config.databaseUrl, max: 6 }));

export type Row = { arm: Arm; plan: Plan; sessions: number; users: number; cost: number; revenue: number; upgrades: number; units: number; paidUnits: number };
export type Point = { seq: number; arm: Arm; plan: Plan; cost: number; revenue: number; units: number; paidUnits: number };
export type Loaded = { rows: Row[]; points: Point[]; usersByPlan: Record<Plan, number> };

const toArm = (label: string, model: Flag): Arm | null =>
  label === 'control' ? 'control' : label === 'guardrail' ? 'guardrail' : label === model.variant.key ? 'variant' : null;

// The FlagLedger event contract: every cost/revenue/upgrade event carries
// metadata.{feature, variant, plan, seq} (+ units, paid_units on cost events).
export async function loadRows(model: Flag): Promise<Loaded> {
  const base = `FROM ${EVENTS_TABLE} WHERE event IN ('cost','revenue','upgrade') AND metadata::jsonb->>'feature' = $1`;
  const [agg, pts, users] = await Promise.all([
    db().query(
      `SELECT metadata::jsonb->>'variant' AS variant, coalesce(metadata::jsonb->>'plan', 'unknown') AS plan,
         count(*) FILTER (WHERE event='cost')::int AS sessions,
         count(DISTINCT identifier) FILTER (WHERE event='cost')::int AS users,
         coalesce(sum(value::float8) FILTER (WHERE event='cost'),0) AS cost,
         coalesce(sum(value::float8) FILTER (WHERE event='revenue'),0) AS revenue,
         count(*) FILTER (WHERE event='upgrade')::int AS upgrades,
         coalesce(sum((metadata::jsonb->>'units')::int) FILTER (WHERE event='cost'),0)::int AS units,
         coalesce(sum((metadata::jsonb->>'paid_units')::int) FILTER (WHERE event='cost'),0)::int AS paid_units
       ${base} GROUP BY 1,2`, [model.name]),
    db().query(
      `SELECT (metadata::jsonb->>'seq')::int AS seq, metadata::jsonb->>'variant' AS variant, coalesce(metadata::jsonb->>'plan', 'unknown') AS plan,
         coalesce(sum(value::float8) FILTER (WHERE event='cost'),0) AS cost, coalesce(sum(value::float8) FILTER (WHERE event='revenue'),0) AS revenue,
         coalesce(sum((metadata::jsonb->>'units')::int) FILTER (WHERE event='cost'),0)::int AS units,
         coalesce(sum((metadata::jsonb->>'paid_units')::int) FILTER (WHERE event='cost'),0)::int AS paid_units
       ${base} AND metadata::jsonb->>'variant' <> 'control' GROUP BY 1,2,3 ORDER BY 1`, [model.name]),
    db().query(`SELECT coalesce(metadata::jsonb->>'plan', 'unknown') AS plan, count(DISTINCT identifier)::int AS n ${base} AND event = 'cost' GROUP BY 1`, [model.name]),
  ]);
  const rows: Row[] = [];
  for (const r of agg.rows) {
    const arm = toArm(r.variant, model);
    if (arm) rows.push({ arm, plan: r.plan, sessions: r.sessions, users: r.users, cost: +r.cost, revenue: +r.revenue, upgrades: r.upgrades, units: r.units, paidUnits: r.paid_units });
  }
  const points: Point[] = [];
  for (const r of pts.rows) {
    const arm = toArm(r.variant, model);
    if (arm) points.push({ seq: r.seq, arm, plan: r.plan, cost: +r.cost, revenue: +r.revenue, units: r.units, paidUnits: r.paid_units });
  }
  const rate = model.rate;
  if (rate) for (const x of [...rows, ...points]) x.cost = priceUsage(rate, x.units, x.paidUnits);
  return { rows, points, usersByPlan: Object.fromEntries(users.rows.map((r) => [r.plan, r.n])) };
}

export async function maxSeq(feature: string): Promise<number> {
  const r = await db().query(`SELECT coalesce(max((metadata::jsonb->>'seq')::int), -1) AS m FROM ${EVENTS_TABLE} WHERE event='cost' AND metadata::jsonb->>'feature'=$1`, [feature]);
  return r.rows[0].m;
}

// Spend tracked for a non-experiment feature (e.g. FlagLedger's own ai_analyst).
export async function spendFor(feature: string | string[]) {
  const r = await db().query(
    `SELECT count(*)::int AS calls, coalesce(sum(value::float8),0) AS total, max(timestamp) AS last
     FROM ${EVENTS_TABLE} WHERE event='cost' AND metadata::jsonb->>'feature' = ANY($1)`, [[feature].flat()]);
  return { calls: r.rows[0].calls as number, total: +r.rows[0].total, last: r.rows[0].last as string | null };
}

export async function eventsSummary() {
  const s = getState();
  const r = await db().query(
    `SELECT count(*)::int AS n, max(timestamp) AS last FROM ${EVENTS_TABLE} WHERE environment_key = ANY($1)`, [[s.environmentKey, s.serverKey]]);
  return { count: r.rows[0].n as number, last: r.rows[0].last as string | null };
}

// Sandbox reset only (the NoteFlow sample flags and FlagLedger's own spend); never called for a real flag.
export async function deleteEvents(features: string[]): Promise<number> {
  const s = getState();
  const r = await db().query(
    `DELETE FROM ${EVENTS_TABLE} WHERE environment_key = ANY($1) AND (metadata::jsonb->>'feature' = ANY($2) OR (event = '$flag_exposure' AND feature_name = ANY($2)))`,
    [[s.environmentKey, s.serverKey], features]);
  return r.rowCount ?? 0;
}

export async function loadLedger(model: Flag, guardrailActive: boolean) {
  const l = await loadRows(model);
  return computeLedger(model, l.rows, l.points, guardrailActive, l.usersByPlan);
}

// ---------- pure math (tested in scripts/selfcheck.ts) ----------

// Cost of recorded usage at the model's current rate card: what the session would cost at the measured price.
export const priceUsage = (rate: { control: number; variant: number }, units: number, paidUnits: number) =>
  paidUnits * rate.variant + (units - paidUnits) * rate.control;

export const MIN_SESSIONS = 30;
export const QUOTA_HEADROOM = 1.5; // recommend ~1/3 below break-even
type PerUser = { cost: number; revenue: number; sessions: number; upgradeRate: number; units: number; paidUnits: number };

export function computeLedger(model: Flag, rows: Row[], points: Point[], guardrailActive: boolean, usersByPlan: Record<Plan, number> = {}) {
  const pu = (a: Arm, p: Plan): PerUser | null => {
    const r = rows.find((x) => x.arm === a && x.plan === p);
    if (!r || r.sessions === 0) return null;
    return { cost: r.cost / r.sessions, revenue: r.revenue / r.sessions, sessions: r.sessions, upgradeRate: r.upgrades / r.sessions, units: r.units / r.sessions, paidUnits: r.paidUnits / r.sessions };
  };
  // Cohorts are whatever `plan` values the events carry; each is scaled to the users seen in it.
  const plans: Plan[] = [...new Set(rows.map((r) => r.plan))].sort().reverse();
  const pop: Record<Plan, number> = Object.fromEntries(plans.map((p) => [p, usersByPlan[p] ?? rows.filter((r) => r.plan === p).reduce((a, r) => a + r.users, 0)]));
  const ready = plans.length > 0 && plans.every((p) => (pu('control', p)?.sessions ?? 0) >= MIN_SESSIONS && (pu('variant', p)?.sessions ?? 0) >= MIN_SESSIONS);

  // Incremental weekly impact vs control if every user in the cohort got arm a.
  const delta = (a: Arm, p: Plan) => {
    const t = pu(a, p), c = pu('control', p);
    if (!t || !c) return null;
    const revenue = (t.revenue - c.revenue) * pop[p], cost = (t.cost - c.cost) * pop[p];
    return { revenue, cost, net: revenue - cost, sessions: t.sessions };
  };
  // The cohort the fix is for: the one already guarded, else the one that loses the most on the variant.
  const guarded = plans.find((p) => pu('guardrail', p));
  const target: Plan | null = guarded ?? [...plans].sort((a, b) => (delta('variant', a)?.net ?? 0) - (delta('variant', b)?.net ?? 0))[0] ?? null;
  const guardMeasured = !!target && (pu('guardrail', target)?.sessions ?? 0) >= MIN_SESSIONS;
  const treatment = (p: Plan): Arm => (p === target && guardrailActive && guardMeasured ? 'guardrail' : 'variant');

  const cohorts = plans.map((p) => ({ plan: p, users: pop[p], variant: delta('variant', p), guardrail: delta('guardrail', p) }));
  const sum = (k: 'revenue' | 'cost' | 'net') => plans.reduce((a, p) => a + (delta(treatment(p), p)?.[k] ?? 0), 0);

  // Prices come from the events: control cost per unit, and the variant's cost per paid unit on top of it.
  const tally = (a: Arm) => rows.filter((r) => r.arm === a).reduce((t, r) => ({ cost: t.cost + r.cost, units: t.units + r.units, paid: t.paid + r.paidUnits }), { cost: 0, units: 0, paid: 0 });
  const ct = tally('control'), vt = tally('variant');
  const priceControl = ct.units ? ct.cost / ct.units : 0;
  const priceVariant = vt.paid ? (vt.cost - (vt.units - vt.paid) * priceControl) / vt.paid : null;
  const extraPerUnit = priceVariant != null ? priceVariant - priceControl : 0;

  // Reasoning for the target cohort's fix, every step from measured per-user numbers.
  const fv = target ? pu('variant', target) : null, fc = target ? pu('control', target) : null;
  const revLiftPerUser = fv && fc ? fv.revenue - fc.revenue : 0;
  const costLiftPerUser = fv && fc ? fv.cost - fc.cost : 0;
  const breakEvenPerWeek = revLiftPerUser > 0 && extraPerUnit > 0 ? revLiftPerUser / extraPerUnit : 0;
  const rawQuota = Math.floor(breakEvenPerWeek / 7 / QUOTA_HEADROOM);
  // A quota needs the app to read daily_quota from the flag value; otherwise only "pin to control" applies.
  const quota = model.quotaValue && rawQuota >= 1 ? rawQuota : null;
  const keep = model.keep; // assumed share of the upgrade lift a capped variant keeps
  const othersNet = plans.filter((p) => p !== target).reduce((a, p) => a + (delta('variant', p)?.net ?? 0), 0);
  const projectedQuotaTargetNet = quota && fv && target
    ? (revLiftPerUser * keep - Math.min(fv.paidUnits, quota * 7) * extraPerUnit) * pop[target]
    : null;
  const measuredGuardrailNet = guardMeasured ? (delta('guardrail', target!)?.net ?? 0) + othersNet : null;

  // Chart: cumulative incremental revenue vs incremental cost of the treated users, by session.
  let cr = 0, cc = 0;
  const series = points.map((pt) => {
    const c = pu('control', pt.plan);
    cr += pt.revenue - (c?.revenue ?? 0);
    cc += pt.cost - (c?.cost ?? 0);
    return { seq: pt.seq, revenue: cr, cost: cc };
  });
  const step = Math.max(1, Math.ceil(series.length / 160));
  const chart = series.filter((_, i) => i % step === 0 || i === series.length - 1);

  const variantCostPerUnit = vt.units ? vt.cost / vt.units : 0;
  const weeklyTreatmentCost = plans.reduce((a, p) => a + (pu(treatment(p), p)?.cost ?? 0) * pop[p], 0);
  const leak = target ? (delta('variant', target)?.net ?? 0) : 0;

  return {
    ready,
    sessions: rows.reduce((a, r) => a + r.sessions, 0),
    revenueLift: sum('revenue'),
    costLift: sum('cost'),
    netLift: sum('net'),
    costMultiple: priceControl > 0 ? variantCostPerUnit / priceControl : null,
    variantCostPerUnit,
    prices: { control: priceControl, variant: priceVariant },
    burnPerHour: weeklyTreatmentCost / 168,
    cohorts,
    target,
    leak,
    guardrail: { active: guardrailActive, measured: guardMeasured, fromSeq: points.find((p) => p.arm === 'guardrail')?.seq ?? null },
    recommendation: {
      quota,
      quotaSupported: !!model.quotaValue,
      breakEvenPerDay: breakEvenPerWeek / 7,
      projectedQuotaNet: projectedQuotaTargetNet === null ? null : othersNet + projectedQuotaTargetNet,
      projectedPinNet: othersNet,
    },
    reasoning: {
      targetUsers: target ? pop[target] : 0,
      sessions: { variant: fv?.sessions ?? 0, control: fc?.sessions ?? 0 },
      upgradeRate: { variant: fv?.upgradeRate ?? 0, control: fc?.upgradeRate ?? 0 },
      revLiftPerUser, costLiftPerUser, netPerUser: revLiftPerUser - costLiftPerUser,
      paidUnitsPerUser: fv?.paidUnits ?? 0, extraPerUnit, breakEvenPerWeek, headroom: QUOTA_HEADROOM, keep,
      othersNet, measuredGuardrailNet,
    },
    chart,
  };
}

export type Ledger = ReturnType<typeof computeLedger>;
