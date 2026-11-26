import { analystConfigured, analystFlag, buildFacts, runAnalysis } from '@/lib/analyst';
import { getSession, unauthorized } from '@/lib/auth';
import { getFlagView } from '@/lib/flagview';
import { latestAnalysis } from '@/lib/store';

export const maxDuration = 120;

const status = async () => ({ configured: analystConfigured(), ...(await analystFlag()) });

// GET ?flag= -> last analysis for the flag + whether the analyst is available
export async function GET(req: Request) {
  if (!(await getSession())) return unauthorized();
  const flag = new URL(req.url).searchParams.get('flag') ?? '';
  return Response.json({ ...(await status()), analysis: await latestAnalysis(flag) });
}

// POST {flag} -> run Claude on the current ledger facts (cached per fingerprint, so re-asking is free)
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const { flag } = await req.json().catch(() => ({}));
  const st = await status();
  if (!st.enabled) return Response.json({ ...st, error: 'The AI analyst is switched off by the ai_analyst flag in Flagsmith.' }, { status: 409 });
  if (!st.configured) return Response.json({ ...st, error: 'Add ANTHROPIC_API_KEY to the FlagLedger environment to use the AI analyst.' }, { status: 409 });
  const view = typeof flag === 'string' ? await getFlagView(session.token, flag) : null;
  if (!view) return Response.json({ error: 'Unknown or uninstrumented flag.' }, { status: 404 });
  if (!view.ledger.ready) return Response.json({ error: 'The analyst needs measured margins: 30+ sessions per variant and cohort.' }, { status: 409 });
  const facts = buildFacts(view.flag, view.ledger, view.verdict, view.guardrail, view.health, view.rate.card);
  try {
    return Response.json({ ...st, analysis: await runAnalysis(view.flag, facts, session.me.email, st.model) });
  } catch (e) {
    return Response.json({ ...st, error: (e as Error).message }, { status: 502 });
  }
}
