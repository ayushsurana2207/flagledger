// Assert-based checks for the money math and health rules. Run: node scripts/selfcheck.ts
import assert from 'node:assert/strict';
import { evaluateHealth } from '../lib/health.ts';
import { computeLedger, priceUsage, type Row } from '../lib/ledger.ts';
import { costOf, statsOf, withRate } from '../lib/probe.ts';
import { sampleFlag } from '../lib/flags.ts';
import { FLAG_MODELS, identityFor, parseFlagValue, simulateSession, armOf, SCENARIO } from '../lib/scenario.ts';

const M = FLAG_MODELS.search_bar_mode;

// Scenario: deterministic, plan split, quota caps paid calls, bad flag values fall back to control.
assert.deepEqual(simulateSession(M, 7, 'free', 'user_0007', { mode: 'ai_summary' }), simulateSession(M, 7, 'free', 'user_0007', { mode: 'ai_summary' }));
assert.equal(identityFor(4).plan, 'pro');
assert.equal(identityFor(0).identifier, 'user_0001');
assert.equal(identityFor(SCENARIO.users).identifier, 'user_0001');
const capped = simulateSession(M, 1, 'free', 'user_0002', { mode: 'ai_summary', daily_quota: 1 });
assert.ok(capped.paidUnits <= 7 && capped.arm === 'guardrail');
assert.equal(simulateSession(M, 1, 'free', 'user_0002', { mode: 'sql' }).paidUnits, 0);
assert.deepEqual(parseFlagValue('not json', M), { mode: 'sql' });
assert.deepEqual(parseFlagValue('{"mode":"ai_tags"}', M), { mode: 'sql' }, 'another flag\'s value is rejected');
assert.equal(armOf({ mode: 'ai_tags' }, FLAG_MODELS.doc_autotag), 'variant');


// Ledger: hand-computed example. Prices are derived from the rows: control $1.2/3000 = $0.0004, variant $42/3000 = $0.014.
const F = sampleFlag(M);
const POP = { free: 1600, pro: 400 };
const row = (arm: Row['arm'], plan: Row['plan'], sessions: number, cost: number, revenue: number, units: number): Row =>
  ({ arm, plan, sessions, users: sessions, cost, revenue, upgrades: 0, units, paidUnits: arm === 'control' ? 0 : units });
const rows = [
  row('control', 'free', 100, 1.2, 62, 3000), row('variant', 'free', 100, 42, 80, 3000),
  row('control', 'pro', 100, 1.0, 1800, 2500), row('variant', 'pro', 100, 35, 1880, 2500),
];
const L = computeLedger(F, rows, [], false, POP);
const free = L.cohorts.find((c) => c.plan === 'free')!.variant!;
const pro = L.cohorts.find((c) => c.plan === 'pro')!.variant!;
assert.ok(Math.abs(free.revenue - 0.18 * 1600) < 1e-6 && Math.abs(free.cost - 0.408 * 1600) < 1e-6);
assert.ok(Math.abs(pro.net - (0.8 - 0.34) * 400) < 1e-6);
assert.ok(Math.abs(L.netLift - (free.net + pro.net)) < 1e-6);
assert.ok(L.netLift < 0 && L.leak < 0, 'example is a false winner');
assert.equal(L.target, 'free', 'the fix targets the losing cohort');
assert.ok(Math.abs(L.prices.control - 0.0004) < 1e-12 && Math.abs(L.prices.variant! - 0.014) < 1e-12, 'prices come from the events');
assert.ok(L.ready && Math.abs(L.costMultiple! - (77 / 5500) / (2.2 / 5500)) < 1e-6);
// Reasoning: break-even = 0.18 / 0.0136 per week; quota = floor(be/7/1.5)
assert.ok(Math.abs(L.recommendation.breakEvenPerDay - 0.18 / 0.0136 / 7) < 1e-9);
assert.equal(L.recommendation.quota, 1);
assert.ok(Math.abs(L.reasoning.netPerUser - (0.18 - 0.408)) < 1e-9);
assert.ok(Math.abs(L.recommendation.projectedPinNet - pro.net) < 1e-9, 'pin keeps only the other cohorts');
assert.ok(L.recommendation.projectedQuotaNet! > L.recommendation.projectedPinNet, 'quota beats pin in this example');
// Without a population, each cohort is scaled to the users seen in its rows.
assert.equal(computeLedger(F, rows, [], false).cohorts.find((c) => c.plan === 'free')!.users, 200);

// Any flag: arbitrary cohorts, no daily_quota support -> the fix is pin-only, aimed at the cohort that loses.
const G = { ...F, name: 'login_code_channel', quotaValue: null, sample: null, keep: 0.95 };
const g = computeLedger(G, [
  row('control', 'starter', 50, 0.5, 100, 50), row('variant', 'starter', 50, 15, 110, 50),
  row('control', 'business', 50, 0.5, 400, 50), row('variant', 'business', 50, 2.5, 500, 50),
], [], false, { starter: 900, business: 100 });
assert.equal(g.target, 'starter');
assert.equal(g.recommendation.quota, null, 'no quota without daily_quota support');
assert.equal(g.recommendation.quotaSupported, false);
assert.ok(Math.abs(g.leak - (0.2 - 0.29) * 900) < 1e-9, 'starter loses $81/wk');
assert.ok(Math.abs(g.recommendation.projectedPinNet - (2 - 0.04) * 100) < 1e-9);

// Health: unhealthy on net loss or over budget; healthy otherwise; unknown until measured.
const settings = { flag: M.name, budgetPerHour: 5, healthAlerts: true, quotaKeeps: null, updatedBy: null, updatedAt: null };
assert.equal(evaluateHealth(L, settings).status, 'unhealthy');
assert.equal(evaluateHealth(computeLedger(F, [], [], false), settings).status, 'unknown');
const good = computeLedger(F, [row('control', 'free', 100, 1, 60, 100), row('variant', 'free', 100, 2, 90, 100), row('control', 'pro', 100, 1, 1800, 100), row('variant', 'pro', 100, 2, 1900, 100)], [], false, POP);
assert.equal(evaluateHealth(good, settings).status, 'healthy');
assert.equal(evaluateHealth(good, { ...settings, budgetPerHour: 0.001 }).status, 'unhealthy', 'over budget');

// Cost probe: list-price math, stats, and re-pricing recorded usage at a measured rate.
assert.equal(costOf('claude-opus-5-5', 1_000_000, 0), 4);
assert.equal(costOf('claude-haiku-5-5', 0, 1_000_000), 0.5);
assert.throws(() => costOf('unknown-model', 1, 1));
const st = statsOf('m', [10, 20, 30].map((c, i) => ({ i, label: '', model: 'm', inputTokens: c, outputTokens: 0, costUsd: c, ms: 0, text: '' })));
assert.equal(st.price, 20); assert.equal(st.p90, 30); assert.equal(st.calls, 3);
assert.equal(priceUsage(M.pricePerUnit, 45, 45), 45 * M.pricePerUnit.variant, 'at the planned price, re-pricing reproduces the recorded cost');
const measured = withRate(F, { price: 0.01 } as any);
assert.ok(measured.rate && Math.abs(priceUsage(measured.rate, 10, 4) - (4 * 0.01 + 6 * M.pricePerUnit.control)) < 1e-12);
assert.equal(withRate(F, null), F);
assert.equal(withRate(G, { price: 0.01 } as any), G, 'only sample flags have a probe');
console.log('selfcheck ok');
