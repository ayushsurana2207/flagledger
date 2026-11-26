import { getSession, unauthorized } from '@/lib/auth';
import { getState } from '@/lib/config';
import { resolveFlag } from '@/lib/flags';
import { admin, asList, FlagsmithError } from '@/lib/flagsmith';
import { saveSettings } from '@/lib/store';

// POST {flag, budgetPerHour, healthAlerts}  -> FlagLedger settings for a flag
// POST {analystEnabled}                     -> toggles the `ai_analyst` Flagsmith flag (as the signed-in user)
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const body = await req.json().catch(() => ({}));
  if (typeof body.analystEnabled === 'boolean') {
    const s = getState();
    try {
      const states = asList(await admin(session.token, 'GET', `/api/v1/environments/${s.environmentKey}/featurestates/?feature=${s.plainFlags.ai_analyst}`));
      const env = states.find((x) => !x.feature_segment && !x.identity);
      if (!env) return Response.json({ error: 'Could not find the ai_analyst flag in Flagsmith. Re-run the bootstrap.' }, { status: 404 });
      await admin(session.token, 'PATCH', `/api/v1/environments/${s.environmentKey}/featurestates/${env.id}/`, { enabled: body.analystEnabled });
      return Response.json({ analystEnabled: body.analystEnabled });
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: e instanceof FlagsmithError ? e.status : 500 });
    }
  }
  const ctx = await resolveFlag(body.flag, session.token);
  if (!ctx) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  const budget = Number(body.budgetPerHour);
  if (!Number.isFinite(budget) || budget <= 0 || budget > 100000) return Response.json({ error: 'Budget must be a positive number of dollars per hour.' }, { status: 400 });
  // Optional: share of the upgrade lift a quota is assumed to keep (0.1-1). null resets to the default.
  const keeps = body.quotaKeeps === undefined ? undefined : body.quotaKeeps === null ? null : Number(body.quotaKeeps);
  if (keeps != null && !(keeps >= 0.1 && keeps <= 1)) return Response.json({ error: 'The quota assumption must be between 10% and 100%.' }, { status: 400 });
  await saveSettings(ctx.model.name, { budgetPerHour: Math.round(budget * 100) / 100, healthAlerts: body.healthAlerts !== false, quotaKeeps: keeps }, session.me.email);
  return Response.json({ ok: true });
}
