import { getSession } from '@/lib/auth';
import { config, dashboardLinks, getState } from '@/lib/config';
import { admin, asList } from '@/lib/flagsmith';
import { eventsSummary } from '@/lib/ledger';
import { listFlagNames } from '@/lib/flags';
import { getHealthState } from '@/lib/store';
import { External } from '../../icons';
import { Time } from '../Time';
import { CopyBlock, FallbackTest } from './client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FlagLedger · Connect' };

export default async function Connect() {
  const session = (await getSession())!;
  const s = getState();
  const links = dashboardLinks(s);
  const [version, warehouse, events, healthEvents, healthStates] = await Promise.all([
    fetch(`${config.apiUrl}/version/`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
    admin(session.token, 'GET', `/api/v1/environments/${s.environmentKey}/warehouse-connections/`).then(asList).then((l) => l[0] ?? null).catch(() => null),
    eventsSummary().catch(() => ({ count: 0, last: null })),
    admin(session.token, 'GET', `/api/v1/projects/${s.projectId}/feature-health/events/`).then(asList).catch(() => []),
    listFlagNames().then((names) => Promise.all(names.map(async (n) => ({ name: n, h: await getHealthState(n).catch(() => null) })))),
  ]);

  // Never print a local address in the product: show the public URL when there is one, else an env var.
  const base = config.publicFlagsmithHost ? `'${config.dashboardUrl}` : '`${process.env.FLAGSMITH_URL}';
  const close = config.publicFlagsmithHost ? "'" : '`';
  const snippet = `import { Flagsmith } from '@flagsmith/nodejs';

const flagsmith = new Flagsmith({
  environmentKey: process.env.FLAGSMITH_SERVER_KEY,   // ser.${s.serverKey.slice(4, 8)}…
  apiUrl: ${base}/api/v1/${close},
  enableEvents: true,
  eventProcessorConfig: { eventsApiUrl: ${base}/api/${close} },
  defaultFlagHandler: () => ({ enabled: true, value: '{"mode":"sql"}' }), // cheap path if offline
});

const flag = await flagsmith.getExperimentFlag('search_bar_mode', user.id, { plan: user.plan });
const value = JSON.parse(flag.value);
const variant = value.mode === 'sql' ? 'control' : value.daily_quota ? 'guardrail' : 'ai_summary';`;

  const costSnippet = `// After every paid call: one cost event. FlagLedger does the rest.
const usage = response.usage;                         // e.g. from the Claude API
const costUsd = (usage.input_tokens * 4 + usage.output_tokens * 20) / 1e6;

flagsmith.trackEvent('cost', {
  identifier: user.id,
  value: costUsd,
  metadata: { feature: 'search_bar_mode', variant, plan: user.plan, units: 1, paid_units: 1 },
});

// Revenue events use the same metadata, e.g. on upgrade:
flagsmith.trackEvent('revenue', { identifier: user.id, value: 20, metadata: { feature: 'search_bar_mode', variant, plan: user.plan } });`;

  return (
    <main className="page" style={{ maxWidth: 1080 }}>
      <div>
        <h1 className="page-title">Connect</h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>How FlagLedger plugs into your self-hosted Flagsmith, and the code to instrument a flag.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        <Status id="flagsmith" title="Flagsmith API" ok={!!version} lines={[
          ['Version', version?.image_tag ?? 'unreachable'], ['Experimentation', version?.experimentation_enabled ? 'enabled' : 'off'],
          ['Edition', version ? (version.is_enterprise ? 'Enterprise' : 'Open source') : '—'],
        ]} link={{ href: links.home, label: 'Open dashboard' }} />
        <Status id="warehouse" title="Event warehouse" ok={warehouse?.status === 'connected'} lines={[
          ['Connection', warehouse ? `${warehouse.name} · ${warehouse.status}` : 'missing'], ['Events stored', events.count.toLocaleString()], ['Last event', <Time key="t" iso={events.last} />],
        ]} link={{ href: links.warehouse, label: 'Warehouse settings' }} />
        <Status id="health" title="Feature Health" ok={!!s.healthWebhookPath} lines={[
          ['Provider', 'Webhook (FlagLedger)'], ['Events sent to Flagsmith', String(healthEvents.length)],
          ...healthStates.map(({ name, h }) => [name, h ? <>{h.status} · <Time iso={h.sentAt} /></> : 'not reported yet'] as [string, React.ReactNode]),
        ]} link={{ href: links.home, label: 'Open Flagsmith' }} />
      </div>

      <section id="fallback" className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }} aria-labelledby="fb-title">
        <h2 id="fb-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Offline fallback</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>If Flagsmith can’t be reached, the SDK’s <span className="mono">defaultFlagHandler</span> serves each flag’s cheap control value, so an outage never turns on the expensive variant. The test below points a second SDK client at an address where nothing listens and evaluates <span className="mono">search_bar_mode</span>.</p>
        <FallbackTest />
      </section>

      <section id="instrument" className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }} aria-labelledby="ins-title">
        <h2 id="ins-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Instrument a flag</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>No new SDK: use the Flagsmith SDK you already have, with events on. Evaluate the flag with the user’s traits, then send one <span className="mono">cost</span> event per paid call. Events land in Flagsmith’s own Postgres, where FlagLedger reads them.</p>
        <CopyBlock title="1 · Evaluate with traits" code={snippet} />
        <CopyBlock title="2 · Send cost and revenue" code={costSnippet} />
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ fontSize: 13 }}>
            <caption style={{ textAlign: 'left', fontSize: 13, fontWeight: 600, padding: '4px 0 8px' }}>The event contract: any flag that sends these appears in FlagLedger on its own</caption>
            <thead><tr><th>metadata field</th><th>value</th><th>used for</th></tr></thead>
            <tbody>
              <tr><td className="mono">feature</td><td>the Flagsmith flag name</td><td>finds the flag; name, variants and experiment are read from Flagsmith</td></tr>
              <tr><td className="mono">variant</td><td><span className="mono">control</span> for the default value, otherwise the variant key</td><td>splits cost and revenue per variant</td></tr>
              <tr><td className="mono">plan</td><td>the user’s plan trait, any values</td><td>the cohorts; a fix targets the cohort that loses money</td></tr>
              <tr><td className="mono">units, paid_units</td><td>calls this session, and how many were the paid kind</td><td>price per call, break-even and quota math (optional)</td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
          Any flag can get the <strong>pin to control</strong> fix for a cohort. The <strong>daily quota</strong> fix also needs your app to read a <span className="mono">daily_quota</span> field from the flag value, as NoteFlow’s sample flags do.
          See it on a second app: <span className="mono">docker compose exec flagledger node scripts/example-app.ts</span> sends a week of an SMS-vs-email login experiment, and <span className="mono">login_code_channel</span> shows up here.
        </p>
      </section>
    </main>
  );
}

function Status({ id, title, ok, lines, link }: { id: string; title: string; ok: boolean; lines: [string, React.ReactNode][]; link: { href: string; label: string } }) {
  return (
    <section id={id} className="card" style={{ borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }} aria-labelledby={`${id}-t`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: ok ? 'var(--lime)' : 'var(--pink)' }} aria-hidden />
        <h2 id={`${id}-t`} style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{title}</h2>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: ok ? 'var(--lime)' : 'var(--pink)' }}>{ok ? 'Connected' : 'Check'}</span>
      </div>
      <dl className="mono" style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 14px', fontSize: 12 }}>
        {lines.map(([k, v]) => (<div key={k} style={{ display: 'contents' }}><dt className="muted">{k}</dt><dd style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</dd></div>))}
      </dl>
      <a href={link.href} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, marginTop: 'auto' }}>{link.label} <External /></a>
    </section>
  );
}
