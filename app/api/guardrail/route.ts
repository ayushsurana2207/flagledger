import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { FlagsmithError } from '@/lib/flagsmith';
import { applyGuardrail, removeGuardrail, type Fix } from '@/lib/guardrail';
import { loadLedger } from '@/lib/ledger';
import { getRateCard, withRate } from '@/lib/probe';
import { logGuardrail } from '@/lib/store';

const fail = (e: unknown) => Response.json({ error: (e as Error).message }, { status: e instanceof FlagsmithError ? e.status : 500 });

// Writes to Flagsmith only here, only on an explicit click, and with the approver's own token.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const ctx = await resolveFlag(body.flag, session.token);
  if (!ctx) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  const quota = Number(body.quota);
  let fix: Fix;
  if (body.kind === 'pin') fix = { kind: 'pin' };
  else if (body.kind === 'quota' && ctx.model.quotaValue && Number.isInteger(quota) && quota >= 1 && quota <= 50) fix = { kind: 'quota', quota };
  else return Response.json({ error: ctx.model.quotaValue ? 'Choose a fix: a daily quota between 1 and 50, or pin to control.' : 'This flag supports pinning a cohort to control only.' }, { status: 400 });
  try {
    const ledger = await loadLedger(withRate(ctx.model, await getRateCard(ctx.model.name)), false);
    const cohort = ledger.target;
    if (!ledger.ready || !cohort || cohort === 'unknown') return Response.json({ error: 'No cohort to fix yet: events need a plan and 30+ sessions per variant.' }, { status: 409 });
    const projected = fix.kind === 'pin' ? ledger.recommendation.projectedPinNet : ledger.recommendation.projectedQuotaNet;
    const out = await applyGuardrail(session.token, ctx.model, ctx.flag, fix, cohort);
    await logGuardrail(ctx.model.name, 'applied', out.value, projected, session.me.email);
    return Response.json(out);
  } catch (e) { return fail(e); }
}

// Revert: remove this flag's guardrail override from Flagsmith.
export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const ctx = await resolveFlag(new URL(req.url).searchParams.get('flag'), session.token);
  if (!ctx) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  try {
    const removed = await removeGuardrail(session.token, ctx.flag);
    if (removed) await logGuardrail(ctx.model.name, 'reverted', null, null, session.me.email);
    return Response.json({ removed });
  } catch (e) { return fail(e); }
}
