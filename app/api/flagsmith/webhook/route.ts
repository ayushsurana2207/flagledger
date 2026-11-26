import { createHmac, timingSafeEqual } from 'node:crypto';
import { getState } from '@/lib/config';
import { logFlagChange, webhookSecret } from '@/lib/store';

export const dynamic = 'force-dynamic';

// Flagsmith environment webhook: Flagsmith calls this on every flag change made anywhere (dashboard, API, FlagLedger).
// Signed with HMAC-SHA256 of the raw body (X-Flagsmith-Signature), using the secret the bootstrap registered.
export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get('x-flagsmith-signature') ?? '';
  const want = createHmac('sha256', webhookSecret(getState().serverKey)).update(body).digest('hex');
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return new Response('bad signature', { status: 401 });
  const msg = JSON.parse(body);
  const data = msg.data ?? {};
  const st = data.new_state ?? data.previous_state;
  const flag = st?.feature?.name;
  if (!flag) return Response.json({ ignored: true });
  const segment = st.feature_segment?.segment?.name ?? null;
  const value = data.new_state ? (data.new_state.feature_state_value ?? null) : null;
  await logFlagChange({
    flag, event: msg.event_type ?? 'FLAG_UPDATED', segment,
    enabled: data.new_state ? !!data.new_state.enabled : null,
    value: value == null ? null : String(value),
    by: typeof data.changed_by === 'string' ? data.changed_by : data.changed_by?.email ?? null,
    raw: msg,
  });
  return Response.json({ ok: true });
}
