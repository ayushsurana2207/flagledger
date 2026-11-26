import { Flagsmith } from '@flagsmith/nodejs';
import { config, getState } from './config.ts';

// One SDK client per server process (remote evaluation: overrides apply instantly).
const g = globalThis as unknown as { __flagsmith?: Flagsmith };

// If Flagsmith is unreachable: every instrumented flag serves its cheap control value; anything else is off.
export const defaultFlagHandler = (featureName: string) => {
  const f = getState().flags[featureName];
  return { enabled: !!f, value: f?.control ?? null, isDefault: true } as any;
};

export function sdk(): Flagsmith {
  if (!g.__flagsmith) {
    const s = getState();
    g.__flagsmith = new Flagsmith({
      environmentKey: s.serverKey,
      apiUrl: `${config.apiUrl}/api/v1/`,
      requestTimeoutSeconds: 5,
      enableEvents: true,
      eventProcessorConfig: { eventsApiUrl: `${config.apiUrl}/api/` },
      defaultFlagHandler,
    });
  }
  return g.__flagsmith;
}

// Proves the fallback: a client pointed at an unreachable Flagsmith still answers, via defaultFlagHandler.
export async function testFallback(featureName: string) {
  const offline = new Flagsmith({
    environmentKey: getState().serverKey,
    apiUrl: 'http://127.0.0.1:9/api/v1/', // nothing listens on the discard port
    requestTimeoutSeconds: 1,
    retries: 0,
    defaultFlagHandler,
  });
  const started = Date.now();
  const flags = await offline.getIdentityFlags('fallback_probe', { plan: 'free' });
  const flag = flags.getFlag(featureName);
  await offline.close();
  return { value: flag.value, isDefault: flag.isDefault ?? false, ms: Date.now() - started };
}

export class FlagsmithError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

// Admin API call made AS the signed-in person, so Flagsmith's permissions and audit log apply to them.
export async function admin<T = any>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(config.apiUrl + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Token ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const text = await res.text();
  if (!res.ok) {
    const detail = res.status === 403
      ? 'Your Flagsmith account has no access to this project. Ask an admin to add you to the organisation.'
      : text.slice(0, 300);
    throw new FlagsmithError(res.status, `${method} ${path} failed (${res.status}): ${detail}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export const asList = (r: any): any[] => (Array.isArray(r) ? r : r?.results ?? []);
