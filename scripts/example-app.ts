// A second, unrelated app instrumented with the FlagLedger event contract, to show FlagLedger works on any flag.
// "Loginly" sends sign-in codes by email (control) or SMS (variant). SMS lifts sign-up completion but costs ~$0.045 a code.
// It creates the flag in Flagsmith if missing (in real life you'd do that in the Flagsmith UI), then plays one week of
// sign-ups through the Flagsmith SDK and sends cost/upgrade/revenue events. FlagLedger discovers the flag from the events.
//
// Run inside the stack:  docker compose exec flagledger node scripts/example-app.ts [users=2000]
import { readFileSync } from 'node:fs';
import { Flagsmith } from '@flagsmith/nodejs';

const FLAG = 'login_code_channel';
const API = (process.env.FLAGSMITH_INTERNAL_API_URL ?? '').replace(/\/$/, '');
const state = JSON.parse(readFileSync(`${process.env.FLAGLEDGER_STATE_DIR ?? '.flagledger'}/state.json`, 'utf8'));
const USERS = Math.min(Number(process.argv[2]) || 2000, 5000);

// Loginly's economics (inputs to this example, not FlagLedger's).
const PLANS = {
  starter: { price: 8, logins: 6, convert: 0.10, complete: { email: 0.70, sms: 0.80 } },
  business: { price: 49, logins: 10, convert: 0.25, complete: { email: 0.60, sms: 0.85 } }, // corporate filters eat email codes
} as const;
const COST = { email: 0.0002, sms: 0.045 }; // per code sent

async function ensureFlag() {
  const login = await fetch(`${API}/api/v1/auth/login/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }) });
  const { key } = await login.json();
  const h = { 'content-type': 'application/json', authorization: `Token ${key}` };
  const base = `${API}/api/v1/projects/${state.projectId}/features/`;
  const found = ((await (await fetch(`${base}?search=${FLAG}`, { headers: h })).json()).results ?? []).find((f: any) => f.name === FLAG);
  if (found) return;
  const feature = await (await fetch(base, {
    method: 'POST', headers: h,
    body: JSON.stringify({ name: FLAG, type: 'MULTIVARIATE', default_enabled: true, initial_value: 'email', description: 'Loginly: sign-in codes by email (control) or SMS',
      multivariate_options: [{ type: 'unicode', string_value: 'sms', default_percentage_allocation: 50 }] }),
  })).json();
  const option = feature.multivariate_options[0];
  // shortcut: Flagsmith 2.295 500s on a partial mv-options PATCH, so every field is sent.
  await fetch(`${base}${feature.id}/mv-options/${option.id}/`, { method: 'PATCH', headers: h, body: JSON.stringify({ feature: feature.id, type: 'unicode', string_value: 'sms', default_percentage_allocation: 50, key: 'sms' }) });
  console.log(`created ${FLAG} in Flagsmith`);
}

// Per-user seeded draws, so reruns send the same week.
const rng = (n: number) => { let x = (n * 2654435761) >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); };

async function main() {
  await ensureFlag();
  const fs = new Flagsmith({ environmentKey: state.serverKey, apiUrl: `${API}/api/v1/`, requestTimeoutSeconds: 10, enableEvents: true, eventProcessorConfig: { eventsApiUrl: `${API}/api/` } });
  // Hosted proxies can return a stray 502 under bursts; retry with backoff like a real client.
  const flagsFor = async (id: string, traits: Record<string, string>) => {
    for (let t = 1; ; t++) {
      try { return await fs.getIdentityFlags(id, traits); } catch (e) { if (t >= 5) throw e; await new Promise((r) => setTimeout(r, 400 * t)); }
    }
  };
  for (let i = 0; i < USERS; i += 10) {
    await Promise.all(Array.from({ length: Math.min(10, USERS - i) }, async (_, k) => {
      const n = i + k + 1, identifier = `loginly_${n}`, plan = n % 10 < 7 ? 'starter' : 'business';
      const p = PLANS[plan];
      const channel = (await flagsFor(identifier, { plan })).getFlag(FLAG).value === 'sms' ? 'sms' : 'email';
      // The event contract: feature, variant ('control' for the default), plan; units/paid_units let FlagLedger price usage.
      const metadata = { feature: FLAG, variant: channel === 'sms' ? 'sms' : 'control', plan, seq: n };
      const codes = p.logins;
      fs.trackEvent('cost', { identifier, value: Math.round(codes * COST[channel] * 1e6) / 1e6, metadata: { ...metadata, units: codes, paid_units: channel === 'sms' ? codes : 0 } });
      const rand = rng(n);
      if (rand() < p.complete[channel] && rand() < p.convert) {
        fs.trackEvent('upgrade', { identifier, value: 1, metadata });
        fs.trackEvent('revenue', { identifier, value: p.price, metadata: { ...metadata, kind: 'upgrade' } });
      }
    }));
    if (i % 400 === 0) await fs.flushEvents();
  }
  await fs.flushEvents();
  await fs.close();
  console.log(`sent one week of sign-ups for ${USERS} users. Open FlagLedger: ${FLAG} appears under Instrumented flags.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
