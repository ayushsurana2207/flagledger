// Day-1 check: SDK -> Flagsmith events API -> Postgres. Run after bootstrap:
//   node --env-file=.env scripts/smoke-sdk.ts
import { readFileSync } from 'node:fs';
import { Flagsmith } from '@flagsmith/nodejs';

const state = JSON.parse(readFileSync('.flagledger/state.json', 'utf8'));
const api = state.apiUrl.replace(/\/$/, '');

const flagsmith = new Flagsmith({
  environmentKey: state.serverKey,
  apiUrl: `${api}/api/v1/`,
  enableEvents: true,
  eventProcessorConfig: { eventsApiUrl: `${api}/api/` },
  // Defensive fallback: cheap search if Flagsmith is unreachable.
  defaultFlagHandler: () => ({ enabled: true, value: state.control, isDefault: true } as any),
});

for (const [id, plan] of [['smoke_001', 'free'], ['smoke_004', 'pro'], ['smoke_005', 'free'], ['smoke_006', 'pro']] as const) {
  const flag = await flagsmith.getExperimentFlag(state.featureName, id, { plan, region: 'eu' });
  const mode = JSON.parse(String(flag.value)).mode;
  console.log(id, plan, '->', mode, flag.isDefault ? '(default handler)' : '');
  flagsmith.trackEvent('cost', { identifier: id, value: mode === 'ai_summary' ? 0.014 : 0.0004, metadata: { feature: state.featureName, kind: mode === 'ai_summary' ? 'llm' : 'sql' } });
}
flagsmith.trackEvent('upgrade', { identifier: 'smoke_001', value: 20 });
await flagsmith.flushEvents();
await flagsmith.close();
console.log('flushed');
