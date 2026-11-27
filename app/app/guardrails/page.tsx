import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { listFlagNames, resolveFlag } from '@/lib/flags';
import { guardrailStatus } from '@/lib/guardrail';
import { flagChanges, guardrailHistory } from '@/lib/store';
import { usd0 } from '../../format';
import { Time } from '../Time';
import { RevertButton } from './RevertButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FlagLedger · Guardrails' };

export default async function Guardrails() {
  const session = (await getSession())!;
  const [history, live, changes] = await Promise.all([
    guardrailHistory(100),
    listFlagNames().then((names) => Promise.all(names.map(async (name) => {
      const ctx = await resolveFlag(name, session.token).catch(() => null);
      if (!ctx) return { name, title: name, status: null };
      return { name, title: ctx.model.title, status: await guardrailStatus(session.token, ctx.model, ctx.flag).catch(() => null) };
    }))),
    flagChanges(30).catch(() => []),
  ]);
  // FlagLedger's own write: within a minute of an approval on the same flag AND serving the value it approved.
  // An edit right after an approval with a different value is someone else's change (drift), not ours.
  const ours = (c: { flag: string; at: string; value: string | null }) => history.some((h) =>
    h.flag === c.flag && h.action === 'applied' && h.value === c.value && Math.abs(new Date(h.at).getTime() - new Date(c.at).getTime()) < 60_000);
  const active = live.filter((l) => l.status?.active);
  return (
    <main className="page">
      <div>
        <h1 className="page-title">Guardrails</h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Segment overrides FlagLedger wrote to Flagsmith after a person approved them. Revert removes the override in Flagsmith.</p>
      </div>

      <section className="card" style={{ borderRadius: 12, overflow: 'hidden' }} aria-labelledby="live-title">
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)' }}><h2 id="live-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Live now</h2></div>
        {active.length === 0 ? (
          <p className="muted" style={{ margin: 0, padding: 16, fontSize: 13.5 }}>No guardrails are live. When a flag leaks money, approve a fix from its page.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Flag</th><th>Segment</th><th>Value served</th><th>Applied</th><th>Flagsmith audit</th><th /></tr></thead>
              <tbody>
                {active.map((l) => (
                  <tr key={l.name}>
                    <td><Link className="mono" href={`/app/flags/${l.name}`} style={{ color: 'var(--fg)' }}>{l.name}</Link></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{l.status!.segment} <span className="muted">(plan = {l.status!.cohort})</span></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{l.status!.value}</td>
                    <td style={{ fontSize: 12.5 }}>{l.status!.appliedBy ?? '—'}<br /><span className="muted"><Time iso={l.status!.appliedAt} /></span></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>#{l.status!.auditId ?? '—'}</td>
                    <td style={{ textAlign: 'right' }}><RevertButton flag={l.name} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" style={{ borderRadius: 12, overflow: 'hidden' }} aria-labelledby="hist-title">
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)' }}><h2 id="hist-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>History</h2></div>
        {history.length === 0 ? (
          <p className="muted" style={{ margin: 0, padding: 16, fontSize: 13.5 }}>Nothing yet. Every approval and revert will be listed here with who did it.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>When</th><th>Flag</th><th>Action</th><th>Value</th><th style={{ textAlign: 'right' }}>Projected net / week</th><th>By</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}><Time iso={h.at} /></td>
                    <td className="mono"><Link href={`/app/flags/${h.flag}`} style={{ color: 'var(--fg)' }}>{h.flag}</Link></td>
                    <td><span className={`pill ${h.action === 'applied' ? 'pill-ok' : ''}`} style={{ height: 24, color: h.action === 'applied' ? 'var(--lime)' : 'var(--muted)' }}>{h.action}</span></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{h.value ?? '—'}</td>
                    <td className={`mono ${h.projectedNet == null ? 'muted' : h.projectedNet < 0 ? 'bad' : 'good'}`} style={{ textAlign: 'right' }}>{h.projectedNet != null ? usd0(h.projectedNet, true) : '—'}</td>
                    <td style={{ fontSize: 12.5 }}>{h.by ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card" style={{ borderRadius: 12, overflow: 'hidden' }} aria-labelledby="fs-title">
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line)' }}>
          <h2 id="fs-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Changes made in Flagsmith</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>From Flagsmith’s environment webhook: every flag change, wherever it was made. Edits in the Flagsmith dashboard show up here too, so a guardrail someone changed by hand doesn’t go unnoticed.</p>
        </div>
        {changes.length === 0 ? (
          <p className="muted" style={{ margin: 0, padding: 16, fontSize: 13.5 }}>No changes received yet. Change any flag in Flagsmith and it appears here.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>When</th><th>Flag</th><th>Where</th><th>New state</th><th>By</th><th>Source</th></tr></thead>
              <tbody>
                {changes.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}><Time iso={c.at} /></td>
                    <td className="mono"><Link href={`/app/flags/${c.flag}`} style={{ color: 'var(--fg)' }}>{c.flag}</Link></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{c.event === 'FLAG_DELETED' ? 'deleted' : c.segment ? `segment · ${c.segment}` : 'environment default'}</td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{c.enabled == null ? '—' : c.enabled ? 'on' : 'off'}{c.value ? ` · ${c.value}` : ''}</td>
                    <td style={{ fontSize: 12.5 }}>{c.by ?? '—'}</td>
                    <td>{ours(c) ? <span className="pill" style={{ height: 24 }}>via FlagLedger</span> : <span className="pill pill-bad" style={{ height: 24, color: 'var(--pink)' }}>Flagsmith dashboard / API</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
