import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { getState } from '@/lib/config';
import { admin, asList } from '@/lib/flagsmith';
import { getFlagView, type FlagView } from '@/lib/flagview';
import { spendFor } from '@/lib/ledger';
import { listFlagNames } from '@/lib/flags';
import { usd } from '../format';
import { HealthChip } from './ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FlagLedger · Overview' };

export default async function Overview() {
  const session = (await getSession())!;
  const s = getState();
  const names = await listFlagNames();
  const [views, features, analyst] = await Promise.all([
    Promise.all(names.map((n) => getFlagView(session.token, n).catch(() => null))),
    admin(session.token, 'GET', `/api/v1/projects/${s.projectId}/features/?page_size=100`).then(asList).catch(() => []),
    spendFor(['ai_analyst', 'cost_probe']).catch(() => ({ calls: 0, total: 0, last: null })),
  ]);
  const flags = views.filter(Boolean) as FlagView[];
  const measured = flags.filter((f) => f.ledger.ready);
  const atRisk = flags.filter((f) => f.health.status === 'unhealthy');
  const guardrails = flags.filter((f) => f.guardrail.active);
  const net = measured.reduce((a, f) => a + f.ledger.netLift, 0);
  const burn = measured.reduce((a, f) => a + f.ledger.burnPerHour, 0);
  const other = features.filter((f: any) => !names.includes(f.name));

  return (
    <main className="page">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Net margin of every Flagsmith flag that sends cost events, at 100% rollout.</p>
        </div>
      </div>

      <section aria-label="Summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <Tile label="Flags at risk" value={`${atRisk.length} of ${flags.length}`} tone={atRisk.length ? 'bad' : measured.length ? 'good' : undefined} sub={atRisk.length ? atRisk.map((f) => f.flag.name).join(', ') : measured.length ? 'every measured flag pays for itself' : 'no traffic measured yet'} />
        <Tile label="Net margin / week" value={measured.length ? usd(net, true) : '—'} tone={measured.length ? (net < 0 ? 'bad' : 'good') : undefined} sub="all instrumented flags vs control" mono />
        <Tile label="Burn at full rollout" value={measured.length ? `${usd(burn)}/hr` : '—'} sub="LLM + compute cost of the variants" mono />
        <Tile label="Guardrails live" value={String(guardrails.length)} tone={guardrails.length ? 'good' : undefined} sub={guardrails.length ? guardrails.map((f) => f.flag.name).join(', ') : 'none applied'} />
      </section>

      <section className="card" style={{ borderRadius: 12, overflow: 'hidden' }} aria-labelledby="flags-title">
        <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
          <h2 id="flags-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Flags in NoteFlow Search</h2>
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--faint)' }}>{features.length} flags in Flagsmith · {flags.length} instrumented</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>Flag</th><th>Experiment</th><th style={{ textAlign: 'right' }}>Sessions</th><th style={{ textAlign: 'right' }}>Net / week</th><th style={{ textAlign: 'right' }}>Burn vs cap</th><th>Health</th><th>Guardrail</th></tr></thead>
            <tbody>
              {flags.map((f) => (
                <tr key={f.flag.name} className="row-link">
                  <td><Link href={`/app/flags/${f.flag.name}`} style={{ color: 'var(--fg)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span className="mono" style={{ fontSize: 13.5 }}>{f.flag.name}</span><span style={{ fontSize: 12, color: 'var(--faint)' }}>{f.flag.title}</span></Link></td>
                  <td style={{ fontSize: 12.5 }}>
                    {f.verdict.available && f.verdict.winProbability != null
                      ? <span><span className="mono">{f.flag.variant.key}</span> <span className="muted">{Math.round(f.verdict.winProbability * 100)}% to win</span></span>
                      : <span className="muted">{f.verdict.error?.startsWith('No Flagsmith experiment') ? 'no Flagsmith experiment' : 'running'} · {f.flag.control.label} vs {f.flag.variant.label}</span>}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>{f.ledger.sessions.toLocaleString()}</td>
                  <td className={`mono ${f.ledger.ready ? (f.ledger.netLift < 0 ? 'bad' : 'good') : ''}`} style={{ textAlign: 'right' }}>{f.ledger.ready ? usd(f.ledger.netLift, true) : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {f.ledger.ready ? <span className={f.ledger.burnPerHour > f.settings.budgetPerHour ? 'bad' : ''}>{usd(f.ledger.burnPerHour)}</span> : '—'}
                    <span style={{ color: 'var(--faint)' }}> / ${f.settings.budgetPerHour}</span>
                  </td>
                  <td><HealthChip status={f.health.status} /></td>
                  <td style={{ fontSize: 12.5 }}>{f.guardrail.active ? <span className="pill pill-ok" style={{ color: 'var(--lime)', height: 24 }}>live</span> : <span className="muted">—</span>}</td>
                </tr>
              ))}
              {other.map((f: any) => (
                <tr key={f.id}>
                  <td><span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="mono" style={{ fontSize: 13.5, color: 'var(--fg2)' }}>{f.name}</span><span style={{ fontSize: 12, color: 'var(--faint)' }}>{f.description}</span></span></td>
                  {f.name === 'ai_analyst' ? (<>
                    <td className="muted" style={{ fontSize: 12.5 }}>FlagLedger’s own Claude usage (analyst + price checks)</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{analyst.calls} calls</td>
                    <td className={`mono ${analyst.total ? 'bad' : 'muted'}`} style={{ textAlign: 'right' }}>{analyst.total ? `−${usd(analyst.total)}` : '$0.00'}</td>
                    <td className="mono muted" style={{ textAlign: 'right' }}>spend to date</td>
                    <td colSpan={2}><Link href="/app/settings#analyst" style={{ fontSize: 12.5 }}>Manage</Link></td>
                  </>) : (<>
                    <td className="muted" style={{ fontSize: 12.5 }}>{f.type === 'MULTIVARIATE' ? 'multivariate' : 'on/off flag'}</td>
                    <td colSpan={4} className="muted" style={{ fontSize: 12.5 }}>No cost events yet</td>
                    <td><Link href="/app/connect" style={{ fontSize: 12.5 }}>Instrument →</Link></td>
                  </>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!measured.length && (
        <div className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', borderColor: 'var(--lime-line)' }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <strong style={{ fontSize: 14 }}>No traffic measured yet</strong>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>Open a flag and stream a week of NoteFlow sessions. Each one is a real Flagsmith SDK call that sends exposure, cost and revenue events.</p>
          </div>
          <Link className="btn btn-lime btn-sm" href="/app/flags/search_bar_mode">Open search_bar_mode</Link>
        </div>
      )}
    </main>
  );
}

function Tile({ label, value, sub, tone, mono }: { label: string; value: string; sub: string; tone?: 'good' | 'bad'; mono?: boolean }) {
  return (
    <div className="card" style={{ padding: '14px 16px', borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</span>
      <span className={`${mono ? 'mono' : ''} ${tone ?? ''}`} style={{ fontSize: 26, fontWeight: mono ? 500 : 600, letterSpacing: '-0.02em' }}>{value}</span>
      <span style={{ fontSize: 12, color: 'var(--faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
    </div>
  );
}
