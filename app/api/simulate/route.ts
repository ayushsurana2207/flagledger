import { getSession, unauthorized } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { sdk } from '@/lib/flagsmith';
import { maxSeq } from '@/lib/ledger';
import { pricedSample } from '@/lib/probe';
import { refreshVerdict } from '@/lib/results';
import { armLabel, identityFor, parseFlagValue, simulateSession, type Session } from '@/lib/scenario';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const g = globalThis as unknown as { __streaming?: boolean };
const CONCURRENCY = 16;

// GET /api/simulate?flag=search_bar_mode&n=2000 -> Server-Sent Events, one "batch" event per CONCURRENCY sessions.
// Each session is a real SDK evaluation (getExperimentFlag with traits) plus real cost/revenue events.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  const url = new URL(req.url);
  const ctx = await resolveFlag(url.searchParams.get('flag'), session.token);
  if (!ctx?.model.sample) return Response.json({ error: 'Simulated traffic is only for the NoteFlow sample flags; real flags get events from your app.' }, { status: 404 });
  if (g.__streaming) return Response.json({ error: 'A traffic stream is already running.' }, { status: 409 });
  const { flag } = ctx;
  const model = await pricedSample(ctx.model.sample); // new cost events use the measured price once a probe has run
  const n = Math.min(Math.max(Number(url.searchParams.get('n')) || 2000, 1), 6000);
  const fs = sdk();
  g.__streaming = true;
  const start = (await maxSeq(model.name)) + 1;
  const enc = new TextEncoder();

  const runOne = async (seq: number): Promise<Session> => {
    const who = identityFor(seq);
    const f = await fs.getExperimentFlag(model.name, who.identifier, { plan: who.plan, region: who.region });
    const out = simulateSession(model, seq, who.plan, who.identifier, parseFlagValue(f.value, model));
    const metadata = { feature: model.name, variant: armLabel(out.arm, model), plan: who.plan, seq };
    fs.trackEvent('cost', { identifier: who.identifier, value: out.cost, metadata: { ...metadata, units: out.units, paid_units: out.paidUnits } });
    if (out.upgraded) fs.trackEvent('upgrade', { identifier: who.identifier, value: 1, metadata });
    if (out.revenue) fs.trackEvent('revenue', { identifier: who.identifier, value: out.revenue, metadata: { ...metadata, kind: out.upgraded ? 'upgrade' : 'renewal' } });
    return out;
  };

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        send('start', { from: start, n });
        for (let i = 0; i < n && !req.signal.aborted; i += CONCURRENCY) {
          const batch = await Promise.all(Array.from({ length: Math.min(CONCURRENCY, n - i) }, (_, k) => runOne(start + i + k)));
          send('batch', batch.map((b) => ({ seq: b.seq, plan: b.plan, arm: b.arm, cost: b.cost, revenue: b.revenue })));
          if ((i / CONCURRENCY) % 12 === 11) await fs.flushEvents(); // keep the ledger close to live
        }
        await fs.flushEvents();
        await refreshVerdict(session.token, flag);
        send('done', { to: start + n - 1 });
      } catch (e) {
        send('fail', { error: (e as Error).message });
      } finally {
        g.__streaming = false;
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
}
