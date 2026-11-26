import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { sdk } from './flagsmith.ts';
import type { Health } from './health.ts';
import type { Ledger } from './ledger.ts';
import type { Verdict } from './results.ts';
import { costOf, PRICES, type RateCard } from './probe.ts';
import type { Flag } from './flags.ts';
import { latestAnalysis, saveAnalysis } from './store.ts';

export const ANALYST_FLAG = 'ai_analyst';
const DEFAULT_MODEL = 'claude-opus-5-5';
// The ai_analyst flag's value picks the model (Flagsmith remote config). Only models this prompt is tuned for.
export const ANALYST_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];

export const AnalysisSchema = z.object({
  headline: z.string().describe('One sentence, under 15 words, stating the money outcome.'),
  situation: z.string().describe('2-3 sentences: what the experiment says vs what the ledger says.'),
  cohorts: z.array(z.object({ cohort: z.string(), finding: z.string() })).describe('One entry per cohort.'),
  recommendation: z.string().describe('The action to take, naming the exact Flagsmith change.'),
  why: z.string().describe('Why this action, citing the break-even and projections given.'),
  risks: z.array(z.string()).describe('2-4 specific risks or unknowns, including model assumptions.'),
  confidence: z.enum(['low', 'medium', 'high']),
  team_update: z.string().describe('A short message the owner can paste into Slack or a PR. Plain text, no markdown headers.'),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

const SYSTEM = `You are FlagLedger's margin analyst. You explain the unit economics of a Flagsmith feature-flag experiment to an engineering lead.
Rules:
- Use only the facts provided. Quote dollar amounts and percentages exactly as written; never compute or invent new numbers.
- You recommend; a human approves. Never say a change has been applied unless the facts say a guardrail is active.
- Name Flagsmith concepts precisely: segment override, segment, experiment, variant.
- Be direct and plain. No hype, no hedging filler.`;

export const analystConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

// On/off and the model both come from the ai_analyst flag in Flagsmith.
export async function analystFlag(): Promise<{ enabled: boolean; model: string }> {
  try {
    const flags = await sdk().getEnvironmentFlags();
    const value = String(flags.getFeatureValue(ANALYST_FLAG) ?? '');
    return { enabled: flags.isFeatureEnabled(ANALYST_FLAG), model: ANALYST_MODELS.includes(value) ? value : DEFAULT_MODEL };
  } catch {
    return { enabled: false, model: DEFAULT_MODEL };
  }
}
export const analystEnabled = async () => (await analystFlag()).enabled;

const usd = (x: number, sign = true) => `${x < 0 ? '−' : sign ? '+' : ''}$${Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

// Pre-formatted facts: the model reads numbers, it never computes them.
type FactsFlag = Pick<Flag, 'name' | 'title' | 'hypothesis' | 'unit'> & { control: { label: string }; variant: { key: string; label: string } };
export function buildFacts(model: FactsFlag, L: Ledger, v: Verdict, guardrail: { active: boolean; value?: string | null }, health: Health, rate: RateCard | null = null) {
  const r = L.reasoning, rec = L.recommendation;
  return {
    flag: model.name, feature: model.title, hypothesis: model.hypothesis,
    variants: { control: model.control.label, variant: `${model.variant.label} (${model.variant.key})` },
    price_per_call: {
      control: `$${L.prices.control.toFixed(4)}`, variant: L.prices.variant != null ? `$${L.prices.variant.toFixed(4)}` : 'unknown (events carry no paid_units)', unit: model.unit,
      variant_source: rate ? `measured from ${rate.samples} real ${rate.summary.primary.label} calls (planning sheet assumed $${rate.assumed})` : 'derived from the cost events the app sent',
      ...(rate?.summary.alternative ? { cheaper_model_measured: `${rate.summary.alternative.label} costs $${rate.summary.alternative.price.toFixed(4)} per ${model.unit} on the same inputs; its effect on the upgrade lift is untested` } : {}),
    },
    flagsmith_verdict: v.available ? { upgrade_lift: v.lift != null ? pct(v.lift) : 'n/a', chance_to_win: v.winProbability != null ? pct(v.winProbability) : 'not computed yet' } : 'not available yet',
    sessions_recorded: L.sessions,
    weekly_at_full_rollout: { extra_revenue: usd(L.revenueLift), extra_cost: usd(-L.costLift, false).replace('−', ''), net: usd(L.netLift), burn_per_hour: `$${L.burnPerHour.toFixed(2)}` },
    cohorts: L.cohorts.map((c) => ({ cohort: `plan = ${c.plan}`, users: c.users, variant_net_per_week: c.variant ? usd(c.variant.net) : 'n/a', guardrail_net_per_week: c.guardrail && c.guardrail.sessions >= 30 ? usd(c.guardrail.net) : 'not measured' })),
    fix_target_cohort: L.target ? `plan = ${L.target}` : 'none',
    target_cohort_math: {
      revenue_lift_per_user_week: usd(r.revLiftPerUser), cost_lift_per_user_week: usd(r.costLiftPerUser), paid_calls_per_user_week: r.paidUnitsPerUser.toFixed(1),
      extra_cost_per_call: `$${r.extraPerUnit.toFixed(4)}`, break_even_calls_per_day: rec.breakEvenPerDay.toFixed(1),
      recommended_daily_quota: rec.quota ?? (rec.quotaSupported ? 'none (lift too small)' : 'not available: the app does not read a daily_quota from the flag value, so the fix is pinning the cohort to control'),
      projected_net_with_quota: rec.projectedQuotaNet != null ? usd(rec.projectedQuotaNet) : 'n/a', projected_net_pin_to_control: usd(rec.projectedPinNet),
      modelled_assumption: `a quota keeps ${pct(r.keep)} of the upgrade lift (model input, not measured)`,
    },
    guardrail: guardrail.active ? { active: true, value: guardrail.value, measured_net: r.measuredGuardrailNet != null ? usd(r.measuredGuardrailNet) : 'not measured yet' } : { active: false },
    health: { status: health.status, reasons: health.reasons.map((x) => `${x.title}: ${x.text}`) },
  };
}

export const fingerprintOf = (facts: unknown) => createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 16);

export async function runAnalysis(modelCfg: { name: string }, facts: ReturnType<typeof buildFacts>, by: string, model = DEFAULT_MODEL) {
  const fingerprint = fingerprintOf({ facts, model }); // switching the model in Flagsmith re-runs the analysis
  const cached = await latestAnalysis(modelCfg.name, fingerprint);
  if (cached) return { ...cached, cached: true };

  const client = new Anthropic();
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    ...(model === 'claude-opus-5-5' ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: betaZodOutputFormat(AnalysisSchema) },
    system: SYSTEM,
    messages: [{ role: 'user', content: `Explain this flag's economics and recommend what to do.\n\nFacts (JSON):\n${JSON.stringify(facts, null, 2)}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to analyse this data.');
  if (!response.parsed_output) throw new Error(`Claude returned no analysis (stop reason: ${response.stop_reason}).`);

  const inputTokens = response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0);
  const outputTokens = response.usage.output_tokens;
  const costUsd = costOf(response.model in PRICES ? response.model : model, inputTokens, outputTokens);
  // Dogfooding: the analyst's own spend is a Flagsmith cost event, so it shows in FlagLedger.
  sdk().trackEvent('cost', {
    identifier: 'flagledger-analyst', value: Math.round(costUsd * 1e6) / 1e6,
    metadata: { feature: ANALYST_FLAG, variant: 'on', plan: 'internal', model: response.model, input_tokens: inputTokens, output_tokens: outputTokens, subject: modelCfg.name },
  });
  await sdk().flushEvents();
  const saved = { flag: modelCfg.name, fingerprint, model: response.model, inputTokens, outputTokens, costUsd, result: response.parsed_output, by };
  await saveAnalysis(saved);
  return { ...saved, at: new Date().toISOString(), cached: false };
}
