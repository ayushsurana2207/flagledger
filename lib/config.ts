import { readFileSync } from 'node:fs';
import path from 'node:path';

export type FlagState = { featureId: number; experimentId: number; variantOptionId: number; variantKey: string; control: string; variant: string };

// Written by scripts/bootstrap.ts. Holds ids and the server-side SDK key.
export type State = {
  apiUrl: string;
  organisationId: number;
  projectId: number;
  environmentId: number;
  environmentKey: string;
  serverKey: string;
  flags: Record<string, FlagState>;
  plainFlags: Record<string, number>;
  metrics: { id: number; name: string; event: string }[];
  warehouseConnectionId: number;
  healthWebhookPath: string;
};

const required = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v.replace(/\/$/, '');
};

export const config = {
  get apiUrl() { return required('FLAGSMITH_INTERNAL_API_URL'); },
  // Public URL of the Flagsmith dashboard for deep links (falls back to the API URL for local runs).
  get dashboardUrl() { return (process.env.FLAGSMITH_DASHBOARD_URL || required('FLAGSMITH_INTERNAL_API_URL')).replace(/\/$/, ''); },
  // Public URL of FlagLedger itself, used in links FlagLedger sends to Flagsmith (Feature Health).
  get appUrl() { return (process.env.FLAGLEDGER_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''); },
  get databaseUrl() { return required('DATABASE_URL'); },
  get stateFile() { return path.join(process.env.FLAGLEDGER_STATE_DIR ?? '.flagledger', 'state.json'); },
  // Public Flagsmith host to show in the UI; null for local/dev hosts so the product never displays localhost.
  get publicFlagsmithHost() {
    const host = new URL(this.dashboardUrl).host;
    return /^(localhost|127\.|0\.0\.0\.0|\[::1\]|flagsmith(:|$))/.test(host) ? null : host;
  },
  get secureCookies() { return process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== 'true'; },
};

let cached: State | null = null;
export function getState(): State {
  if (!cached) {
    try {
      cached = JSON.parse(readFileSync(config.stateFile, 'utf8')) as State;
    } catch {
      throw new Error(`No ${config.stateFile}. Run the bootstrap first (npm run bootstrap).`);
    }
    if (!cached!.flags) { cached = null; throw new Error('state.json is from an older version. Re-run the bootstrap.'); }
  }
  return cached!;
}

export function dashboardLinks(s: State, flag?: { featureId: number; experimentId: number | null }) {
  const base = config.dashboardUrl;
  const env = `${base}/project/${s.projectId}/environment/${s.environmentKey}`;
  return {
    home: `${env}/features`,
    feature: flag ? `${env}/features?feature=${flag.featureId}&tab=segment-overrides` : `${env}/features`,
    experiment: flag?.experimentId ? `${env}/experiments/${flag.experimentId}` : `${env}/experiments`,
    audit: `${base}/project/${s.projectId}/audit-log`,
    warehouse: `${env}/settings?tab=warehouse`,
  };
}
