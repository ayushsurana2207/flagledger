import { getSession, unauthorized } from '@/lib/auth';
import { getFlagView } from '@/lib/flagview';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const view = await getFlagView(session.token, new URL(req.url).searchParams.get('flag') ?? '');
  if (!view) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  return Response.json(view);
}
