import { config, getState } from './config.ts';
import type { Ledger } from './ledger.ts';
import { getHealthState, setHealthState, type FlagSettings } from './store.ts';

const usd0 = (x: number) => `${x < 0 ? '−' : '+'}$${Math.round(Math.abs(x)).toLocaleString('en-US')}`;

export type Health = { status: 'healthy' | 'unhealthy' | 'unknown'; reasons: { title: string; text: string }[] };

// A flag is unhealthy when shipping it to everyone loses money, or its burn rate is over the budget cap.
export function evaluateHealth(ledger: Ledger, settings: FlagSettings): Health {
  if (!ledger.ready) return { status: 'unknown', reasons: [] };
  const problems: Health['reasons'] = [];
  if (ledger.netLift < 0) problems.push({ title: 'Net margin', text: `${usd0(ledger.netLift)}/week vs control at 100% rollout` });
  if (ledger.leak < 0 && !ledger.guardrail.active) problems.push({ title: 'Leaking cohort', text: `plan = ${ledger.target} loses ${usd0(ledger.leak)}/week` });
  if (ledger.burnPerHour > settings.budgetPerHour) problems.push({ title: 'Budget cap', text: `Burn $${ledger.burnPerHour.toFixed(2)}/hr is over the $${settings.budgetPerHour}/hr cap` });
  if (problems.length) return { status: 'unhealthy', reasons: problems };
  return { status: 'healthy', reasons: [{ title: 'Net margin', text: `${usd0(ledger.netLift)}/week vs control; burn $${ledger.burnPerHour.toFixed(2)}/hr within the $${settings.budgetPerHour}/hr cap` }] };
}

// Report health into Flagsmith's Feature Health (Webhook provider). Sends only when the status or reason changes,
// so Flagsmith shows an "Unhealthy" tag on the flag without being spammed.
export async function syncHealth(model: { name: string }, health: Health, settings: FlagSettings) {
  if (health.status === 'unknown' || !settings.healthAlerts) return { sent: false };
  const reason = health.reasons.map((r) => `${r.title}: ${r.text}`).join(' · ');
  const prev = await getHealthState(model.name);
  if (prev && prev.status === health.status && prev.reason === reason) return { sent: false };
  const res = await fetch(config.apiUrl + getState().healthWebhookPath, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      feature: model.name, environment: 'Production', status: health.status,
      reason: { text_blocks: health.reasons, url_blocks: [{ title: 'Open in FlagLedger', url: `${config.appUrl}/app/flags/${model.name}` }] },
    }),
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return { sent: false, error: `Flagsmith Feature Health returned ${res?.status ?? 'no response'}` };
  await setHealthState(model.name, health.status, reason);
  return { sent: true };
}
