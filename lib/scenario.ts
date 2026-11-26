// NoteFlow traffic models, one per instrumented flag. These are the simulation's INPUTS;
// every number FlagLedger shows is computed from the events these sessions send to Flagsmith.
// One "session" = one user's week.

export type Plan = 'free' | 'pro';
// Canonical arms inside FlagLedger. Events carry the real variant key; see ledger.loadRows.
export type Arm = 'control' | 'variant' | 'guardrail';

export type FlagModel = {
  name: string;
  title: string;
  description: string;
  hypothesis: string;
  unit: string; // what one paid call is, e.g. "search"
  control: { mode: string; label: string };
  variant: { key: string; mode: string; label: string };
  pricePerUnit: { control: number; variant: number };
  unitsPerWeek: Record<Plan, number>;
  upgradeRate: Record<Arm, number>; // free -> pro conversion per week
  renewalRate: Record<Arm, number>; // pro renewal per week
  defaultBudgetPerHour: number;
  seed: string; // chosen by scripts/seed-sweep.ts as a representative draw (Decision.md)
};

export const SCENARIO = {
  users: 2000,
  proEvery: 5, // every 5th user is on Pro -> 20%
  mrr: 20,
  population: { free: 1600, pro: 400 } as Record<Plan, number>,
};

export const FLAG_MODELS: Record<string, FlagModel> = {
  search_bar_mode: {
    name: 'search_bar_mode',
    title: 'AI search summaries',
    description: 'NoteFlow search: SQL results (control) vs AI-summarised results',
    hypothesis: 'AI-summarised search results lift free-to-pro upgrades.',
    unit: 'search',
    control: { mode: 'sql', label: 'SQL search' },
    variant: { key: 'ai_summary', mode: 'ai_summary', label: 'AI summary' },
    pricePerUnit: { control: 0.0004, variant: 0.014 },
    unitsPerWeek: { free: 45, pro: 25 },
    upgradeRate: { control: 0.03, variant: 0.042, guardrail: 0.04 },
    renewalRate: { control: 0.9, variant: 0.94, guardrail: 0.94 },
    defaultBudgetPerHour: 5,
    seed: 'noteflow-192',
  },
  doc_autotag: {
    name: 'doc_autotag',
    title: 'AI auto-tagging',
    description: 'NoteFlow notes: manual tags (control) vs AI-suggested tags',
    hypothesis: 'AI-suggested tags improve retention and upgrades at a low cost per note.',
    unit: 'tagging run',
    control: { mode: 'manual', label: 'Manual tags' },
    variant: { key: 'ai_tags', mode: 'ai_tags', label: 'AI tags' },
    pricePerUnit: { control: 0, variant: 0.0012 },
    unitsPerWeek: { free: 14, pro: 22 },
    upgradeRate: { control: 0.03, variant: 0.035, guardrail: 0.034 },
    renewalRate: { control: 0.9, variant: 0.925, guardrail: 0.925 },
    defaultBudgetPerHour: 1,
    seed: 'autotag-0',
  },
};

export const identityFor = (i: number) => {
  const n = (((i % SCENARIO.users) + SCENARIO.users) % SCENARIO.users) + 1;
  return {
    identifier: `user_${String(n).padStart(4, '0')}`,
    plan: (n % SCENARIO.proEvery === 0 ? 'pro' : 'free') as Plan,
    region: ['eu', 'us', 'apac'][n % 3],
  };
};

// Deterministic PRNG so every take produces the same numbers.
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) (h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export type FlagValue = { mode: string; daily_quota?: number | null };

export function parseFlagValue(raw: unknown, model: FlagModel): FlagValue {
  try {
    const v = JSON.parse(String(raw));
    if (v?.mode === model.control.mode || v?.mode === model.variant.mode) return v;
  } catch {}
  return { mode: model.control.mode }; // anything unexpected falls back to the cheap path
}

export const armOf = (v: FlagValue, model: FlagModel): Arm =>
  v.mode === model.control.mode ? 'control' : v.daily_quota ? 'guardrail' : 'variant';

// The label written to events (the real Flagsmith variant key).
export const armLabel = (arm: Arm, model: FlagModel) => (arm === 'variant' ? model.variant.key : arm);

export type Session = {
  seq: number; identifier: string; plan: Plan; arm: Arm;
  units: number; paidUnits: number; cost: number;
  upgraded: boolean; renewed: boolean; revenue: number;
};

export function simulateSession(model: FlagModel, seq: number, plan: Plan, identifier: string, flag: FlagValue, seed = model.seed): Session {
  const r = rng(`${seed}:${identifier}:${seq}`);
  const arm = armOf(flag, model);
  const units = Math.max(1, Math.round(model.unitsPerWeek[plan] * (0.5 + r())));
  // "Paid" units are the ones that run the variant (e.g. AI searches); a quota caps them per day.
  const paidUnits = arm === 'control' ? 0 : Math.min(units, flag.daily_quota ? flag.daily_quota * 7 : units);
  const cost = round(paidUnits * model.pricePerUnit.variant + (units - paidUnits) * model.pricePerUnit.control);
  const roll = r();
  const upgraded = plan === 'free' && roll < model.upgradeRate[arm];
  const renewed = plan === 'pro' && roll < model.renewalRate[arm];
  return { seq, identifier, plan, arm, units, paidUnits, cost, upgraded, renewed, revenue: upgraded || renewed ? SCENARIO.mrr : 0 };
}

export const round = (x: number, d = 6) => Math.round(x * 10 ** d) / 10 ** d;
