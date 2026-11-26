import { analystConfigured } from '@/lib/analyst';
import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { PROBES, probeRunning, runProbe } from '@/lib/probe';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// POST {flag} -> newline-delimited JSON: one {type:'call'} line per real Claude call, then {type:'done', card} or {type:'fail'}.
// POST, not GET: every run spends real tokens.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const { flag } = await req.json().catch(() => ({}));
  const ctx = await resolveFlag(flag, session.token);
  if (!ctx?.model.sample || !PROBES[ctx.model.name]) return Response.json({ error: 'This flag has no cost probe.' }, { status: 404 });
  if (!analystConfigured()) return Response.json({ error: 'Add ANTHROPIC_API_KEY to the FlagLedger environment to measure real costs.' }, { status: 409 });
  if (probeRunning()) return Response.json({ error: 'A cost probe is already running.' }, { status: 409 });
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (x: unknown) => controller.enqueue(enc.encode(JSON.stringify(x) + '\n'));
      try {
        send({ type: 'start', model: PROBES[ctx.model.name].model, alternative: PROBES[ctx.model.name].alternative });
        const card = await runProbe(ctx.model.sample!, session.me.email, (c) => send({ type: 'call', call: { ...c, text: undefined } }));
        send({ type: 'done', card });
      } catch (e) {
        send({ type: 'fail', error: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
}
