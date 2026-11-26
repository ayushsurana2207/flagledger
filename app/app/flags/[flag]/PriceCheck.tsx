'use client';
import { useState } from 'react';
import type { FlagView } from '@/lib/flagview';
import { usd0, when } from '../../../format';

type Call = { i: number; label: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; ms: number };
const MODEL_LABEL: Record<string, string> = { 'claude-opus-5-5': 'Opus 5.5', 'claude-sonnet-5-5': 'Sonnet 5.5', 'claude-haiku-5-5': 'Haiku 5.5' };
const label = (m: string) => MODEL_LABEL[m] ?? m;
const price = (x: number) => `$${x < 0.001 ? x.toFixed(5) : x.toFixed(4)}`;

// "Is the cost assumption even right?" Runs the feature through Claude on sample inputs and prices it from real usage.
export function PriceCheck({ data, flag, busy, onDone }: { data: FlagView; flag: string; busy: boolean; onDone: () => void }) {
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [err, setErr] = useState('');
  const [answers, setAnswers] = useState(false);
  const { rate, flag: f, ledger: L } = data;
  if (!rate.probe) return null;
  const card = rate.card, s = card?.summary;
  const running = calls !== null;

  async function measure() {
    setErr(''); setCalls([]);
    try {
      const res = await fetch('/api/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ flag }) });
      if (!res.ok || !res.body) { setErr((await res.json().catch(() => ({}))).error ?? 'The probe failed.'); return; }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const m = JSON.parse(line);
          if (m.type === 'call') setCalls((c) => [...(c ?? []), m.call]);
          if (m.type === 'fail') setErr(m.error);
        }
      }
    } catch { setErr('Lost the connection to the probe.'); }
    finally { setCalls(null); onDone(); }
  }

  // Same lift, cheaper model: scale the measured extra cost by the price ratio.
  const pc = L.prices.control;
  const rev = L.cohorts.reduce((a, c) => a + (c.variant?.revenue ?? 0), 0);
  const cost = L.cohorts.reduce((a, c) => a + (c.variant?.cost ?? 0), 0);
  const altNet = L.ready && s?.alternative && card!.price > pc ? rev - cost * Math.max(0, s.alternative.price - pc) / (card!.price - pc) : null;
  const delta = card ? card.price / card.assumed - 1 : 0;
  const live = calls ?? [];
  const spent = live.reduce((a, c) => a + c.costUsd, 0);

  return (
    <section aria-labelledby="price-title" className="card fade" style={{ borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, ...(card ? { borderColor: 'var(--lime-line)' } : {}) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 id="price-title" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Price check · cost per AI {f.unit}</h2>
        <span className={`pill ${card ? 'pill-ok' : ''}`} style={{ height: 22, color: card ? 'var(--lime)' : undefined }}>{card ? `measured · ${card.samples} real Claude calls` : 'assumed · planning sheet'}</span>
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={measure} disabled={running || busy}>
          {running ? `Calling Claude… ${live.length} / ${2 * 12}` : card ? 'Re-measure' : `Measure with real Claude calls`}
        </button>
      </div>

      {!card && !running && (
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
          The ledger prices each {f.unit} at <span className="mono" style={{ color: 'var(--fg)' }}>{price(rate.assumed ?? 0)}</span>, a guess from the experiment plan.
          Measuring runs the real <span className="mono">{f.variant.key}</span> feature on 12 sample {f.unit}es from a NoteFlow workspace through {label(rate.probe.model)} (what it ships on) and {label(rate.probe.alternative)}, and prices every call from the tokens Claude reports. About $0.20.
        </p>
      )}

      {running && (
        <div className="mono" role="log" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11.5, maxHeight: 168, overflowY: 'auto' }}>
          {live.length === 0 && <span style={{ color: 'var(--faint)' }}>Sending {f.unit}es to Claude…</span>}
          {live.map((c, k) => (
            <div key={k} className="fade" style={{ display: 'grid', gridTemplateColumns: '78px 1fr auto auto', gap: 10, color: 'var(--muted)' }}>
              <span style={{ color: c.model === rate.probe!.model ? 'var(--pink)' : 'var(--lime)' }}>{label(c.model)}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--fg2)' }}>“{c.label}”</span>
              <span>{c.inputTokens.toLocaleString()} in · {c.outputTokens.toLocaleString()} out</span>
              <span style={{ color: 'var(--fg)', textAlign: 'right', minWidth: 64 }}>{price(c.costUsd)}</span>
            </div>
          ))}
          {live.length > 0 && <span style={{ color: 'var(--faint)', marginTop: 4 }}>spent so far {price(spent)} · tracked as Flagsmith cost events</span>}
        </div>
      )}

      {card && s && !running && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <Stat title={`Plan assumed`} value={price(card.assumed)} sub="planning sheet" muted />
            <Stat title={`Measured · ${s.primary.label}`} value={price(card.price)} sub={`${Math.round(s.primary.inputTokens).toLocaleString()} in · ${Math.round(s.primary.outputTokens)} out · ${delta >= 0 ? '+' : '−'}${Math.abs(delta * 100).toFixed(0)}% vs plan`} tone={card.price > pc ? 'bad' : undefined} />
            {s.alternative && (
              <Stat title={`Same ${f.unit}es · ${s.alternative.label}`} value={price(s.alternative.price)} tone="good"
                sub={`${Math.round(card.price / s.alternative.price)}× cheaper${altNet != null ? ` · net ${usd0(altNet, true)}/wk if the lift holds` : ''}`} />
            )}
          </div>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            {L.sessions ? `The ledger re-priced ${L.sessions.toLocaleString()} recorded sessions from their usage at the measured rate; new traffic is recorded at it too.` : 'New traffic is recorded at the measured rate.'}
            {s.alternative && <> A cheaper model may not keep the upgrade lift, so it’s a projection to test as the next Flagsmith variant, not a fix to ship.</>}
          </p>
          {s.example && (
            <div>
              <button className="btn btn-ghost btn-sm" style={{ height: 28 }} onClick={() => setAnswers((a) => !a)} aria-expanded={answers}>{answers ? 'Hide' : 'Compare'} answers for “{s.example.label}”</button>
              {answers && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10, marginTop: 8 }}>
                  {[[s.primary, s.example.primary], [s.alternative, s.example.alternative]].filter(([st, t]) => st && t).map(([st, t]) => (
                    <div key={(st as any).model} style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--faint)', marginBottom: 4 }}>{(st as any).label} · {price((st as any).price)}/{f.unit}</div>
                      <pre className="code" style={{ whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.5, fontFamily: 'var(--font-sans)', margin: 0 }}>{t as string}</pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>measured by {card.by ?? '—'} · {when(card.at)} · list prices per million tokens</span>
        </>
      )}
      {err && <p role="alert" className="bad" style={{ margin: 0, fontSize: 12.5 }}>{err}</p>}
    </section>
  );
}

function Stat({ title, value, sub, tone, muted }: { title: string; value: string; sub: string; tone?: 'good' | 'bad'; muted?: boolean }) {
  return (
    <div style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line2)', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{title}</span>
      <span className={`mono ${tone ?? ''}`} style={{ fontSize: 22, fontWeight: 500, color: muted ? 'var(--faint)' : undefined, textDecoration: muted ? 'line-through' : undefined }}>{value}</span>
      <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>{sub}</span>
    </div>
  );
}
