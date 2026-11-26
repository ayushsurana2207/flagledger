import { getState } from './config.ts';
import { admin, asList } from './flagsmith.ts';
import { db, EVENTS_TABLE } from './ledger.ts';
import { FLAG_MODELS, type FlagModel } from './scenario.ts';
import { getSettings } from './store.ts';

// A flag FlagLedger can put a ledger on. Two kinds:
//  - the NoteFlow sample flags (lib/scenario.ts): created by the bootstrap, with a traffic simulator and a cost probe;
//  - any other Flagsmith flag whose app sends `cost` events (the event contract in README): discovered from the events,
//    with everything else read from Flagsmith.
export type Flag = {
  name: string; title: string; description: string; hypothesis: string; unit: string;
  control: { label: string; value: string }; // `value` is what "pin to control" writes
  variant: { key: string; label: string };
  quotaValue: ((quota: number) => string) | null; // null: the app has no daily_quota field, so only "pin" applies
  keep: number; // assumed share of the upgrade lift a quota keeps (a setting; shown as an assumption)
  defaultBudgetPerHour: number;
  rate?: { control: number; variant: number }; // measured rate card: the ledger re-prices recorded usage at it
  sample: FlagModel | null;
};
// Where the flag lives in Flagsmith.
export type FlagRef = { featureId: number; experimentId: number | null; optionIds: number[]; variantKey: string };
export type FlagCtx = { model: Flag; flag: FlagRef };

export const DEFAULT_KEEP = 0.95;
const INTERNAL = ['ai_analyst', 'cost_probe']; // FlagLedger's own spend, not experiments

export const sampleFlag = (m: FlagModel, keep: number | null = null): Flag => ({
  name: m.name, title: m.title, description: m.description, hypothesis: m.hypothesis, unit: m.unit,
  control: { label: m.control.label, value: JSON.stringify({ mode: m.control.mode }) },
  variant: { key: m.variant.key, label: m.variant.label },
  quotaValue: (q) => JSON.stringify({ mode: m.variant.mode, daily_quota: q }),
  keep: keep ?? m.upgradeRate.guardrail / m.upgradeRate.variant,
  defaultBudgetPerHour: m.defaultBudgetPerHour, sample: m,
});

function fromSample(m: FlagModel, keep: number | null): FlagCtx {
  const st = getState().flags[m.name];
  return {
    model: sampleFlag(m, keep),
    flag: { featureId: st.featureId, experimentId: st.experimentId, optionIds: [st.variantOptionId], variantKey: st.variantKey },
  };
}

// Every flag with a ledger: the samples first, then flags whose cost events arrived from a real app.
export async function listFlagNames(): Promise<string[]> {
  const s = getState();
  const r = await db().query(
    `SELECT DISTINCT metadata::jsonb->>'feature' AS f FROM ${EVENTS_TABLE}
     WHERE event = 'cost' AND environment_key = ANY($1) AND metadata::jsonb ? 'variant'`, [[s.environmentKey, s.serverKey]]).catch(() => ({ rows: [] as { f: string }[] }));
  const found = r.rows.map((x) => x.f).filter((f) => f && !INTERNAL.includes(f) && !Object.hasOwn(FLAG_MODELS, f)).sort();
  return [...Object.keys(FLAG_MODELS), ...found];
}

const g = globalThis as unknown as { __flagCache?: Map<string, { at: number; ctx: FlagCtx }> };
const cache = () => (g.__flagCache ??= new Map());

// The flag by name, or null. Unknown names never reach Flagsmith: a name must be a sample or appear in cost events.
export async function resolveFlag(name: string | null | undefined, token: string): Promise<FlagCtx | null> {
  if (!name || !/^[\w.-]{1,150}$/.test(name)) return null;
  const settings = await getSettings(name);
  if (Object.hasOwn(FLAG_MODELS, name)) return getState().flags[name] ? fromSample(FLAG_MODELS[name], settings.quotaKeeps) : null;
  const hit = cache().get(name);
  if (hit && Date.now() - hit.at < 30_000) return { ...hit.ctx, model: { ...hit.ctx.model, keep: settings.quotaKeeps ?? DEFAULT_KEEP } };
  if (!(await listFlagNames()).includes(name)) return null;
  const ctx = await discover(name, token);
  if (ctx) cache().set(name, { at: Date.now(), ctx });
  return ctx && { ...ctx, model: { ...ctx.model, keep: settings.quotaKeeps ?? DEFAULT_KEEP } };
}

async function discover(name: string, token: string): Promise<FlagCtx | null> {
  const s = getState();
  const feature = asList(await admin(token, 'GET', `/api/v1/projects/${s.projectId}/features/?search=${encodeURIComponent(name)}&page_size=50`)).find((f) => f.name === name);
  if (!feature) return null;
  const [states, experiments, labels] = await Promise.all([
    admin(token, 'GET', `/api/v1/environments/${s.environmentKey}/featurestates/?feature=${feature.id}`).then(asList),
    admin(token, 'GET', `/api/v1/environments/${s.environmentKey}/experiments/`).then(asList).catch(() => []),
    db().query(
      `SELECT metadata::jsonb->>'variant' AS v, count(*)::int AS n FROM ${EVENTS_TABLE}
       WHERE event = 'cost' AND metadata::jsonb->>'feature' = $1 AND environment_key = ANY($2) GROUP BY 1 ORDER BY 2 DESC`, [name, [s.environmentKey, s.serverKey]]),
  ]);
  const env = states.find((x: any) => !x.feature_segment && !x.identity);
  const control = env?.feature_state_value ?? feature.initial_value ?? '';
  // shortcut: one treatment per flag; with several, the one with the most cost events is used.
  const variantKey = labels.rows.map((r) => r.v as string).find((v) => v && v !== 'control' && v !== 'guardrail') ?? 'variant';
  const options: any[] = feature.multivariate_options ?? [];
  const option = options.find((o) => o.key === variantKey || o.string_value === variantKey);
  const exp = experiments.filter((x: any) => (x.feature?.id ?? x.feature) === feature.id).sort((a: any, b: any) => Number(b.status === 'running') - Number(a.status === 'running'))[0];
  return {
    model: {
      name, title: exp?.name || feature.description || name, description: feature.description ?? '', hypothesis: exp?.hypothesis || feature.description || '',
      unit: 'call', control: { label: 'Control', value: String(control) }, variant: { key: variantKey, label: option?.key ?? variantKey },
      quotaValue: null, keep: DEFAULT_KEEP, defaultBudgetPerHour: 5, sample: null,
    },
    flag: { featureId: feature.id, experimentId: exp?.id ?? null, optionIds: options.map((o) => o.id), variantKey },
  };
}
