import Anthropic from '@anthropic-ai/sdk';
import { sdk } from './flagsmith.ts';
import { db } from './ledger.ts';
import type { Flag } from './flags.ts';
import type { FlagModel } from './scenario.ts';
import { ensureSchema } from './store.ts';
import { NOTES, SEARCH_QUERIES, TAG_SAMPLES, WORKSPACE_TAGS, retrieve } from './workspace.ts';

// Cost probe: run a flag's real AI feature on sample inputs through Claude and price each call
// from the token usage Claude reports. The measured price replaces the planning-sheet assumption.

export const PROBE_FEATURE = 'cost_probe';
// USD per million tokens, list prices (Haiku 5.5: prompts up to 100K tokens).
export const PRICES: Record<string, { input: number; output: number; label: string }> = {
  'claude-opus-5-5': { input: 4, output: 20, label: 'Claude Opus 5.5' },
  'claude-sonnet-5-5': { input: 2, output: 10, label: 'Claude Sonnet 5.5' },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, label: 'Claude Haiku 5.5' },
};

type Sample = { label: string; system: string; user: string };
type Probe = { model: string; alternative: string; samples: () => Sample[] };

const SEARCH_SYSTEM = 'You are NoteFlow search. Answer the user\'s search from their notes in 2-4 sentences, then list the note titles you used. If the notes do not answer it, say so. Plain text, no markdown.';
const TAG_SYSTEM = `You tag notes in NoteFlow. Reply with only a JSON array of 3-5 tags, chosen from the workspace tags where possible, with at most one new tag. Workspace tags: ${WORKSPACE_TAGS.join(', ')}.`;

// The model each feature ships with today, and the cheaper model worth testing next.
export const PROBES: Record<string, Probe> = {
  search_bar_mode: {
    model: 'claude-opus-5-5', alternative: 'claude-haiku-5-5',
    samples: () => SEARCH_QUERIES.map((q) => ({
      label: q, system: SEARCH_SYSTEM,
      user: `Search: ${q}\n\nTop matching notes:\n${retrieve(q).map((n) => `<note title="${n.title}">\n${n.body}\n</note>`).join('\n')}`,
    })),
  },
  doc_autotag: {
    model: 'claude-sonnet-5-5', alternative: 'claude-haiku-5-5',
    samples: () => TAG_SAMPLES.map((id) => NOTES.find((n) => n.id === id)!).map((n) => ({ label: n.title, system: TAG_SYSTEM, user: `<note title="${n.title}">\n${n.body}\n</note>` })),
  },
};

export type Call = { i: number; label: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; ms: number; text: string };
export type Stats = { model: string; label: string; calls: number; price: number; p90: number; inputTokens: number; outputTokens: number; ms: number };
export type RateCard = {
  flag: string; model: string; price: number; assumed: number; samples: number;
  summary: { primary: Stats; alternative: Stats | null; example: { label: string; primary: string; alternative: string | null } | null };
  by: string | null; at: string;
};

export const costOf = (model: string, inputTokens: number, outputTokens: number) => {
  const p = PRICES[model];
  if (!p) throw new Error(`No list price for ${model}.`);
  return (inputTokens * p.input + outputTokens * p.output) / 1e6;
};

export function statsOf(model: string, calls: Call[]): Stats {
  const c = calls.filter((x) => x.model === model);
  const avg = (k: 'costUsd' | 'inputTokens' | 'outputTokens' | 'ms') => c.reduce((a, x) => a + x[k], 0) / (c.length || 1);
  const sorted = c.map((x) => x.costUsd).sort((a, b) => a - b);
  return {
    model, label: PRICES[model]?.label ?? model, calls: c.length, price: avg('costUsd'),
    p90: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0,
    inputTokens: avg('inputTokens'), outputTokens: avg('outputTokens'), ms: avg('ms'),
  };
}

// The flag with the measured rate card; ledger.loadRows re-prices recorded usage at it.
export const withRate = (flag: Flag, card: RateCard | null): Flag =>
  card && flag.sample ? { ...flag, rate: { control: flag.sample.pricePerUnit.control, variant: card.price } } : flag;
// The simulator's traffic model at the measured price, so new cost events are recorded at it.
export const pricedSample = async (m: FlagModel): Promise<FlagModel> => {
  const card = await getRateCard(m.name);
  return card ? { ...m, pricePerUnit: { ...m.pricePerUnit, variant: card.price } } : m;
};

export async function getRateCard(flag: string): Promise<RateCard | null> {
  await ensureSchema();
  const x = (await db().query('SELECT * FROM flagledger.rate_cards WHERE flag = $1', [flag])).rows[0];
  return x ? { flag, model: x.model, price: +x.price, assumed: +x.assumed, samples: x.samples, summary: x.summary, by: x.by_email, at: x.at } : null;
}

const g = globalThis as unknown as { __probing?: boolean };
export const probeRunning = () => !!g.__probing;

export async function runProbe(model: FlagModel, by: string, onCall: (c: Call) => void): Promise<RateCard> {
  const probe = PROBES[model.name];
  if (!probe) throw new Error(`No cost probe for ${model.name}.`);
  if (g.__probing) throw new Error('A cost probe is already running.');
  g.__probing = true;
  try {
    const client = new Anthropic();
    const samples = probe.samples();
    const calls: Call[] = [];
    const one = async (i: number, s: Sample, m: string) => {
      const t = Date.now();
      // Called exactly as the feature would be in production: default thinking and effort for each model.
      const r = await client.messages.create({ model: m, max_tokens: 4000, system: s.system, messages: [{ role: 'user', content: s.user }] });
      const inputTokens = r.usage.input_tokens + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0);
      const call: Call = {
        i, label: s.label, model: m, inputTokens, outputTokens: r.usage.output_tokens, costUsd: costOf(m, inputTokens, r.usage.output_tokens), ms: Date.now() - t,
        text: r.stop_reason === 'refusal' ? '(declined)' : r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim(),
      };
      calls.push(call);
      onCall(call);
      sdk().trackEvent('cost', {
        identifier: 'flagledger-probe', value: Math.round(call.costUsd * 1e6) / 1e6,
        metadata: { feature: PROBE_FEATURE, variant: m, plan: 'internal', subject: model.name, input_tokens: inputTokens, output_tokens: call.outputTokens },
      });
    };
    const CONCURRENCY = 4;
    const errors: string[] = [];
    for (let i = 0; i < samples.length; i += CONCURRENCY) {
      const wave = samples.slice(i, i + CONCURRENCY).flatMap((s, k) => [probe.model, probe.alternative].map((m) => one(i + k, s, m)));
      for (const r of await Promise.allSettled(wave)) if (r.status === 'rejected') errors.push((r.reason as Error).message);
    }
    await sdk().flushEvents().catch(() => {});
    const primary = statsOf(probe.model, calls);
    if (primary.calls < samples.length / 2) throw new Error(`Too many Claude calls failed: ${errors[0] ?? 'unknown error'}`);
    const alt = statsOf(probe.alternative, calls);
    const ex = calls.find((c) => c.model === probe.model && c.i === 0) ?? calls.find((c) => c.model === probe.model)!;
    const card = {
      flag: model.name, model: probe.model, price: primary.price, assumed: model.pricePerUnit.variant, samples: primary.calls,
      summary: {
        primary, alternative: alt.calls ? alt : null,
        example: { label: ex.label, primary: ex.text, alternative: calls.find((c) => c.model === probe.alternative && c.i === ex.i)?.text ?? null },
      },
    };
    await ensureSchema();
    const row = (await db().query(
      `INSERT INTO flagledger.rate_cards (flag, model, price, assumed, samples, summary, by_email, at) VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (flag) DO UPDATE SET model=$2, price=$3, assumed=$4, samples=$5, summary=$6, by_email=$7, at=now() RETURNING at`,
      [card.flag, card.model, card.price, card.assumed, card.samples, JSON.stringify(card.summary), by])).rows[0];
    return { ...card, by, at: row.at };
  } finally {
    g.__probing = false;
  }
}
