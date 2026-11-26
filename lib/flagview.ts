import { dashboardLinks, getState } from './config.ts';
import { resolveFlag } from './flags.ts';
import { guardrailStatus, type GuardrailStatus } from './guardrail.ts';
import { evaluateHealth, syncHealth } from './health.ts';
import { loadLedger } from './ledger.ts';
import { getRateCard, PROBES, withRate } from './probe.ts';
import { experimentVerdict, type Verdict } from './results.ts';
import { getSettings, guardrailHistory } from './store.ts';

// Everything the UI shows about one instrumented flag. Also keeps Flagsmith's Feature Health in sync.
export async function getFlagView(token: string, name: string) {
  const ctx = await resolveFlag(name, token);
  if (!ctx) return null;
  const { flag } = ctx;
  const rate = await getRateCard(name);
  const model = withRate(ctx.model, rate);
  const [guardrail, verdict, settings] = await Promise.all([
    guardrailStatus(token, model, flag).catch((e): GuardrailStatus => ({ active: false, precedence: [], error: (e as Error).message })),
    experimentVerdict(token, flag).catch((e): Verdict => ({ available: false, pending: false, asOf: null, error: (e as Error).message })),
    getSettings(name),
  ]);
  const ledger = await loadLedger(model, guardrail.active);
  const health = evaluateHealth(ledger, settings);
  const sync = await syncHealth(model, health, settings).catch((e) => ({ sent: false, error: (e as Error).message }));
  const lastApplied = (await guardrailHistory(20)).find((h) => h.flag === name && h.action === 'applied') ?? null;
  return {
    flag: {
      name, title: model.title, description: model.description, hypothesis: model.hypothesis, unit: model.unit,
      control: model.control, variant: model.variant, sample: !!model.sample, quota: !!model.quotaValue, keep: model.keep,
      quotaTemplate: model.quotaValue ? model.quotaValue(-1) : null, // preview only: the UI swaps -1 for the quota
    },
    rate: { assumed: ctx.model.sample?.pricePerUnit.variant ?? null, card: rate, probe: PROBES[name] ? { model: PROBES[name].model, alternative: PROBES[name].alternative } : null },
    ledger, guardrail, verdict, settings, health, healthSync: sync, lastApplied,
    links: dashboardLinks(getState(), flag),
  };
}

export type FlagView = NonNullable<Awaited<ReturnType<typeof getFlagView>>>;
