// Idempotent setup for a self-hosted Flagsmith: admin user, org/project/env, Postgres warehouse,
// the instrumented NoteFlow flags with metrics and running experiments, a plain flag, FlagLedger's
// own `ai_analyst` flag, a Feature Health webhook provider, and the 2,000 demo identities.
// Run: node --env-file=.env scripts/bootstrap.ts   (Node >= 23.6 runs .ts directly)
// Writes ids + the server-side SDK key to $FLAGLEDGER_STATE_DIR/state.json (gitignored).

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { FLAG_MODELS, SCENARIO, identityFor } from '../lib/scenario.ts';

const API = (process.env.FLAGSMITH_INTERNAL_API_URL ?? '').replace(/\/$/, '');
const EMAIL = process.env.ADMIN_EMAIL ?? '';
const PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const STATE_DIR = process.env.FLAGLEDGER_STATE_DIR ?? '.flagledger';
if (!API || !EMAIL || !PASSWORD) throw new Error('Set FLAGSMITH_INTERNAL_API_URL, ADMIN_EMAIL and ADMIN_PASSWORD');

const ORG = 'NoteFlow Labs', PROJECT = 'NoteFlow Search', ENV = 'Production';
const METRICS = [
  { name: 'Pro upgrade', event: 'upgrade', aggregation: 'occurrence', direction: 'up', expected: 'increase' },
  { name: 'Revenue (USD)', event: 'revenue', aggregation: 'sum', direction: 'up', expected: 'increase' },
  { name: 'Cloud + token cost (USD)', event: 'cost', aggregation: 'sum', direction: 'down', expected: 'not_increase' },
] as const;
const PLAIN_FLAGS = [
  { name: 'editor_v2', description: 'New block editor (not instrumented for cost yet)', enabled: false },
  // The value is remote config: the Claude model the analyst uses (switch it in Flagsmith, no redeploy).
  { name: 'ai_analyst', description: "FlagLedger's own AI analyst. Value = the Claude model it uses. Its spend is tracked as cost events.", enabled: true, value: 'claude-opus-5-5' },
] as { name: string; description: string; enabled: boolean; value?: string }[];

let token = '';
async function api<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && !headers['X-Environment-Key'] && { authorization: `Token ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : null) as T;
}
const list = async (path: string): Promise<any[]> => {
  const r = await api('GET', path);
  return Array.isArray(r) ? r : r.results;
};
const log = (...a: unknown[]) => console.log('[bootstrap]', ...a);

async function waitForFlagsmith() {
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(API + '/health/liveness/')).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Flagsmith not healthy at ${API}`);
}

async function main() {
  await waitForFlagsmith();
  const version = await api('GET', '/version/');
  if (!version.experimentation_enabled) throw new Error('EXPERIMENTATION_ENABLED is off on the Flagsmith API');

  // 1. Admin user: create while the instance has no users, otherwise log in.
  if (!version.self_hosted_data?.has_users) {
    token = (await api('POST', '/api/v1/auth/users/', {
      email: EMAIL, password: PASSWORD, re_password: PASSWORD, first_name: 'FlagLedger', last_name: 'Admin', superuser: true,
    })).key;
    log('created superuser', EMAIL);
  } else {
    token = (await api('POST', '/api/v1/auth/login/', { email: EMAIL, password: PASSWORD })).key;
    log('logged in as', EMAIL);
  }

  // 2. Organisation, project, environment.
  const org = (await list('/api/v1/organisations/')).find((o) => o.name === ORG) ?? await api('POST', '/api/v1/organisations/', { name: ORG });
  const project = (await list(`/api/v1/projects/?organisation=${org.id}`)).find((p) => p.name === PROJECT)
    ?? await api('POST', '/api/v1/projects/', { name: PROJECT, organisation: org.id });
  const env = (await list(`/api/v1/environments/?project=${project.id}`)).find((e) => e.name === ENV)
    ?? await api('POST', '/api/v1/environments/', { name: ENV, project: project.id });
  if (env.use_v2_feature_versioning) throw new Error('Feature versioning v2 is on; FlagLedger targets v1 endpoints');
  log('environment', env.api_key);

  // 3. Warehouse: Flagsmith's own Postgres.
  const whPath = `/api/v1/environments/${env.api_key}/warehouse-connections/`;
  const wh = (await list(whPath))[0] ?? await api('POST', whPath, { warehouse_type: 'postgres', name: 'Flagsmith database', config: { source: 'flagsmith_database' } });
  if (wh.status !== 'connected') throw new Error(`Warehouse status is ${wh.status}: ${wh.status_detail}`);

  // 4. Server-side SDK key.
  const keysPath = `/api/v1/environments/${env.api_key}/api-keys/`;
  const serverKey = (await list(keysPath)).find((k) => k.name === 'flagledger') ?? await api('POST', keysPath, { name: 'flagledger' });

  // 5. Metrics shared by every experiment.
  const mPath = `/api/v1/environments/${env.api_key}/experiment-metrics/`;
  const existingMetrics = await list(mPath);
  const metrics = [];
  for (const m of METRICS) {
    const found = existingMetrics.find((x) => x.name === m.name)
      ?? await api('POST', mPath, { name: m.name, aggregation: m.aggregation, direction: m.direction, definition: { version: 1, event: m.event } });
    metrics.push({ ...m, id: found.id });
  }

  // 6. Instrumented multivariate flags, each with a running experiment (control = default value, variant = 50%).
  const featuresPath = `/api/v1/projects/${project.id}/features/`;
  const flags: Record<string, unknown> = {};
  for (const model of Object.values(FLAG_MODELS)) {
    const control = JSON.stringify({ mode: model.control.mode });
    const variant = JSON.stringify({ mode: model.variant.mode, daily_quota: null });
    const feature = (await list(`${featuresPath}?search=${model.name}`)).find((f) => f.name === model.name)
      ?? await api('POST', featuresPath, {
        name: model.name, type: 'MULTIVARIATE', default_enabled: true, initial_value: control, description: model.description,
        multivariate_options: [{ type: 'unicode', string_value: variant, default_percentage_allocation: 50 }],
      });
    let option = feature.multivariate_options[0];
    if (option.key !== model.variant.key) {
      // The key is what exposures record as the variant; only writable via mv-options.
      // shortcut: Flagsmith 2.295 500s on a partial PATCH, so send every field; trim once fixed upstream.
      option = await api('PATCH', `${featuresPath}${feature.id}/mv-options/${option.id}/`, {
        feature: feature.id, type: 'unicode', string_value: variant, default_percentage_allocation: 50, key: model.variant.key,
      });
    }
    const xPath = `/api/v1/environments/${env.api_key}/experiments/`;
    let experiment = (await list(xPath)).find((x) => (x.feature?.id ?? x.feature) === feature.id && x.status !== 'completed');
    if (!experiment) {
      experiment = await api('POST', xPath, {
        feature: feature.id, name: model.title, hypothesis: model.hypothesis,
        metrics: metrics.map((m) => ({ metric: m.id, expected_direction: m.expected })),
        experiment_rollout: {
          enabled: true, rollout_percentage: 100,
          feature_state_value: { type: 'string', value: control },
          multivariate_feature_state_values: [{ multivariate_feature_option: option.id, percentage_allocation: 50 }],
          audience: { match: 'any', segment_ids: [] },
        },
      });
    }
    if (experiment.status !== 'running') experiment = await api('POST', `${xPath}${experiment.id}/start/`, { name: experiment.name, hypothesis: experiment.hypothesis });
    flags[model.name] = { featureId: feature.id, experimentId: experiment.id, variantOptionId: option.id, variantKey: model.variant.key, control, variant };
    log('flag', model.name, 'experiment', experiment.id, experiment.status);
  }

  // 7. Plain flags: one not yet instrumented, and FlagLedger's own AI analyst switch.
  const plain: Record<string, number> = {};
  for (const p of PLAIN_FLAGS) {
    const f = (await list(`${featuresPath}?search=${p.name}`)).find((x) => x.name === p.name)
      ?? await api('POST', featuresPath, { name: p.name, type: 'STANDARD', default_enabled: p.enabled, description: p.description, initial_value: p.value ?? '' });
    plain[p.name] = f.id;
    if (p.value) {
      // Installs made before the flag carried a value: set it once, never overwrite a value someone chose.
      const envState = (await list(`/api/v1/environments/${env.api_key}/featurestates/?feature=${f.id}`)).find((x) => !x.feature_segment && !x.identity);
      if (envState && (envState.feature_state_value == null || envState.feature_state_value === '')) {
        await api('PATCH', `/api/v1/environments/${env.api_key}/featurestates/${envState.id}/`, { feature_state_value: p.value });
      }
    }
  }

  // 8. Feature Health: FlagLedger reports margin health into Flagsmith through the Webhook provider.
  const hPath = `/api/v1/projects/${project.id}/feature-health/providers/`;
  const provider = (await list(hPath)).find((x) => x.name === 'Webhook') ?? await api('POST', hPath, { name: 'Webhook' });
  const healthWebhookPath = new URL(provider.webhook_url).pathname;

  // 9. Environment webhook: Flagsmith tells FlagLedger about every flag change, including edits made in the dashboard.
  // The secret is derived from the server key (same formula as lib/store.ts webhookSecret), so reinstalls keep it.
  const hookUrl = `${(process.env.FLAGLEDGER_INTERNAL_URL ?? 'http://flagledger.internal:3000').replace(/\/$/, '')}/api/flagsmith/webhook`;
  const hookPath = `/api/v1/environments/${env.api_key}/webhooks/`;
  try {
    if (!(await list(hookPath)).some((h) => h.url === hookUrl)) {
      await api('POST', hookPath, { url: hookUrl, enabled: true, secret: createHash('sha256').update(`flagledger-webhook:${serverKey.key}`).digest('hex') });
      log('registered Flagsmith webhook ->', hookUrl);
    }
  } catch (e) {
    // Optional: FlagLedger works without it; only the "Changes made in Flagsmith" feed stays empty.
    log('Flagsmith webhook not registered:', (e as Error).message.slice(0, 200));
  }

  // 10. Demo identities, created in order so Flagsmith's variant bucketing (hashed on identity id) is the
  // same on every fresh install. Skipped once they exist.
  const existing = await api('GET', `/api/v1/environments/${env.api_key}/identities/?page_size=1`);
  if ((existing.count ?? existing.results?.length ?? 0) === 0) {
    log(`creating ${SCENARIO.users} identities…`);
    for (let i = 0; i < SCENARIO.users; i++) {
      const who = identityFor(i);
      await api('POST', '/api/v1/identities/', {
        identifier: who.identifier,
        traits: [{ trait_key: 'plan', trait_value: who.plan }, { trait_key: 'region', trait_value: who.region }],
      }, { 'X-Environment-Key': serverKey.key });
      if ((i + 1) % 500 === 0) log(`  ${i + 1}`);
    }
  }

  const state = {
    apiUrl: API,
    organisationId: org.id, projectId: project.id, environmentId: env.id, environmentKey: env.api_key, serverKey: serverKey.key,
    flags, plainFlags: plain,
    metrics: metrics.map(({ id, name, event }) => ({ id, name, event })),
    warehouseConnectionId: wh.id, healthWebhookPath,
  };
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(`${STATE_DIR}/state.json`, JSON.stringify(state, null, 2), { mode: 0o600 });
  log('done ->', `${STATE_DIR}/state.json`);
}

main().catch((e) => { console.error('[bootstrap] FAILED:', e.message); process.exit(1); });
