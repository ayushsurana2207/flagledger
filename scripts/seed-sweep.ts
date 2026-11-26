// Finds a representative seed per flag: one whose sampled week matches the model's expected story.
// Input: "identifier|variant" lines exported from Flagsmith exposures (variant assignment is Flagsmith's own).
// Run: node scripts/seed-sweep.ts <flag> <assignments.txt>
import { readFileSync } from 'node:fs';
import { sampleFlag } from '../lib/flags.ts';
import { computeLedger, type Row } from '../lib/ledger.ts';
import { FLAG_MODELS, identityFor, simulateSession, type FlagValue, type Session } from '../lib/scenario.ts';

const model = FLAG_MODELS[process.argv[2]];
if (!model) throw new Error(`Unknown flag ${process.argv[2]}`);
const assign = new Map(readFileSync(process.argv[3], 'utf8').trim().split('\n').map((l) => l.split('|') as [string, string]));

const aggregate = (sessions: Session[]): Row[] => {
  const m = new Map<string, Row & { ids: Set<string> }>();
  for (const s of sessions) {
    const k = `${s.arm}|${s.plan}`;
    const r = m.get(k) ?? { arm: s.arm, plan: s.plan, sessions: 0, users: 0, cost: 0, revenue: 0, upgrades: 0, units: 0, paidUnits: 0, ids: new Set() };
    r.sessions++; r.ids.add(s.identifier); r.cost += s.cost; r.revenue += s.revenue; r.upgrades += +s.upgraded; r.units += s.units; r.paidUnits += s.paidUnits;
    m.set(k, r);
  }
  return [...m.values()].map(({ ids, ...r }) => ({ ...r, users: ids.size }));
};
const week = (from: number, flagFor: (id: string, plan: string) => FlagValue, seed: string) =>
  Array.from({ length: 2000 }, (_, i) => { const w = identityFor(from + i); return simulateSession(model, from + i, w.plan, w.identifier, flagFor(w.identifier, w.plan), seed); });
const armed = (id: string): FlagValue => ({ mode: assign.get(id) === model.variant.key ? model.variant.mode : model.control.mode });
const prefix = model.seed.replace(/-\d+$/, '');
const F = sampleFlag(model);
const POP = { free: 1600, pro: 400 };

const results = [];
const only = process.env.SEED;
for (let k = 0; k < 400; k++) {
  const seed = only ?? `${prefix}-${k}`;
  if (only && k > 0) break;
  const w1 = week(0, armed, seed);
  const L1 = computeLedger(F, aggregate(w1), [], false, POP);
  const up = (a: string) => { const f = w1.filter((s) => s.arm === a && s.plan === 'free'); return f.filter((s) => s.upgraded).length / f.length; };
  const lift = up('variant') / up('control') - 1;
  const pro = L1.cohorts.find((c) => c.plan === 'pro')!.variant!.net;
  if (model.name === 'search_bar_mode') {
    const q = L1.recommendation.quota;
    if (!q) continue;
    const w2 = week(2000, (id, plan) => (plan === 'free' ? { mode: model.variant.mode, daily_quota: q } : armed(id)), seed);
    const L2 = computeLedger(F, aggregate([...w1, ...w2]), [], true, POP);
    const proj = L1.recommendation.projectedQuotaNet!;
    const ok = q >= 2 && q <= 3 && L1.netLift < -60 && L1.netLift > -260 && L1.leak < -200 && pro > 100 && lift > 0.2 && lift < 0.8 && L2.netLift > 150 && Math.abs(proj - L2.netLift) / L2.netLift < 0.2;
    if (process.env.ALL || ok) results.push({ seed, net1: Math.round(L1.netLift), leak: Math.round(L1.leak), pro: Math.round(pro), lift: +lift.toFixed(2), quota: q, proj: Math.round(proj), net2: Math.round(L2.netLift) });
  } else {
    const free = L1.cohorts.find((c) => c.plan === 'free')!.variant!.net;
    const ok = L1.netLift > 40 && free > 0 && pro > 0 && lift > 0.05 && lift < 0.4 && L1.burnPerHour < model.defaultBudgetPerHour;
    if (process.env.ALL || ok) results.push({ seed, net: Math.round(L1.netLift), free: Math.round(free), pro: Math.round(pro), lift: +lift.toFixed(2), burn: +L1.burnPerHour.toFixed(2) });
  }
}
console.table(results.slice(0, 10));
console.log(results.length, 'matching seeds of 400');
