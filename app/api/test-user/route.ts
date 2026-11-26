import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { sdk } from '@/lib/flagsmith';
import { armLabel, armOf, parseFlagValue } from '@/lib/scenario';

// Evaluate the flag for one identity without recording an exposure.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const url = new URL(req.url);
  const ctx = await resolveFlag(url.searchParams.get('flag'), session.token);
  if (!ctx) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  const identifier = (url.searchParams.get('id') ?? '').trim().slice(0, 100);
  const plan = (url.searchParams.get('plan') ?? 'free').trim().slice(0, 50);
  if (!/^[\w.@-]+$/.test(identifier) || !/^[\w.-]+$/.test(plan)) return Response.json({ error: 'Use letters, digits, dots, dashes or underscores.' }, { status: 400 });
  const flag = (await sdk().getIdentityFlags(identifier, { plan })).getFlag(ctx.model.name);
  const m = ctx.model, s = m.sample;
  if (s) {
    const value = parseFlagValue(flag.value, s);
    return Response.json({ identifier, plan, value, variant: armLabel(armOf(value, s), s), isDefault: flag.isDefault ?? false });
  }
  // Any other flag: the raw value, labelled control when it matches the environment default.
  const raw = flag.value == null ? null : String(flag.value);
  return Response.json({ identifier, plan, value: raw, variant: raw === m.control.value ? 'control' : m.variant.key, isDefault: flag.isDefault ?? false });
}
