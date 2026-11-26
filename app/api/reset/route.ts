import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { removeGuardrail } from '@/lib/guardrail';
import { deleteEvents } from '@/lib/ledger';
import { FLAG_MODELS } from '@/lib/scenario';
import { clearStore } from '@/lib/store';

// Sandbox reset for the NoteFlow sample flags: removes their guardrails, events and FlagLedger history.
// Real flags are never reset: their events come from a real app.
// Needs a signed-in user, plus DEMO_RESET_TOKEN in the x-reset-token header when that env var is set.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const required = process.env.DEMO_RESET_TOKEN;
  if (required && req.headers.get('x-reset-token') !== required) {
    return Response.json({ error: 'Reset token is missing or wrong.' }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const names = body.flag ? [body.flag] : Object.keys(FLAG_MODELS);
  if (!names.every((n) => Object.hasOwn(FLAG_MODELS, n))) return Response.json({ error: 'Only the NoteFlow sample flags can be reset.' }, { status: 400 });
  try {
    let events = 0;
    for (const name of names) {
      const ctx = await resolveFlag(name, session.token);
      if (ctx) await removeGuardrail(session.token, ctx.flag);
      events += await deleteEvents([name]);
      await clearStore(name);
    }
    // FlagLedger's own Claude spend belongs to the sandbox too.
    if (!body.flag) events += await deleteEvents(['ai_analyst', 'cost_probe']);
    // No results refresh here: Flagsmith rate-limits refreshes (~5 min) and the next stream needs it.
    return Response.json({ deletedEvents: events });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
