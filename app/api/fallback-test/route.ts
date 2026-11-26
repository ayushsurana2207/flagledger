import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { testFallback } from '@/lib/flagsmith';

// Evaluates a flag with Flagsmith deliberately unreachable, to prove defaultFlagHandler serves the cheap value.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const ctx = await resolveFlag(new URL(req.url).searchParams.get('flag') ?? 'search_bar_mode', session.token);
  if (!ctx) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  try {
    return Response.json({ flag: ctx.model.name, ...(await testFallback(ctx.model.name)) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
