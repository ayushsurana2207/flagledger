import { config, getState } from './config.ts';
import type { FlagRef } from './flags.ts';
import { admin } from './flagsmith.ts';

export type Verdict = {
  available: boolean; pending: boolean; asOf: string | null;
  control?: { n: number; rate: number }; variant?: { n: number; rate: number };
  lift?: number | null; winProbability?: number | null; error?: string;
};

const g = globalThis as unknown as { __retry?: Map<number, { at: number; t: ReturnType<typeof setTimeout> }> };
const retries = () => (g.__retry ??= new Map());

// Flagsmith's own experiment verdict for the conversion metric.
export async function experimentVerdict(token: string, flag: FlagRef): Promise<Verdict> {
  if (!flag.experimentId) return { available: false, pending: false, asOf: null, error: 'No Flagsmith experiment on this flag.' };
  const s = getState();
  const r = await admin(token, 'GET', `/api/v1/environments/${s.environmentKey}/experiments/${flag.experimentId}/results/`);
  const upgradeId = s.metrics.find((m) => m.event === 'upgrade')?.id;
  const m = r?.results?.payload?.metrics?.find((x: any) => x.metric_id === upgradeId);
  const pending = (retries().get(flag.experimentId)?.at ?? 0) > Date.now();
  if (!m) return { asOf: r?.results?.as_of ?? null, available: false, pending };
  const c = m.variants?.control, t = m.variants?.[flag.variantKey];
  const rate = (v: any) => (v?.n ? v.sum / v.n : 0);
  const inf = m.inference?.[flag.variantKey] ?? null;
  return {
    available: true, pending, asOf: r.results.as_of,
    control: { n: c?.n ?? 0, rate: rate(c) }, variant: { n: t?.n ?? 0, rate: rate(t) },
    lift: inf?.lift ?? (rate(c) ? rate(t) / rate(c) - 1 : null),
    // Flagsmith's Bayesian "chance to win" (null until each arm has enough identities and conversions).
    winProbability: (inf?.chance_to_win as number | undefined) ?? null,
  };
}

// Flagsmith rate-limits refreshes (~5 min). On 429, retry once when it says it will be available.
export async function refreshVerdict(token: string, flag: FlagRef) {
  if (!flag.experimentId) return;
  const s = getState();
  const res = await fetch(`${config.apiUrl}/api/v1/environments/${s.environmentKey}/experiments/${flag.experimentId}/results/refresh/`, {
    method: 'POST', headers: { authorization: `Token ${token}` }, cache: 'no-store',
  }).catch(() => null);
  if (res?.status !== 429) return;
  const wait = Number((await res.text()).match(/in (\d+) seconds/)?.[1] ?? 300) + 2;
  const id = flag.experimentId;
  const prev = retries().get(id);
  if (prev) clearTimeout(prev.t);
  retries().set(id, { at: Date.now() + wait * 1000, t: setTimeout(() => { retries().delete(id); refreshVerdict(token, flag); }, wait * 1000) });
}
