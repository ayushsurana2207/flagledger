'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FlagView } from '@/lib/flagview';
import type { Ledger } from '@/lib/ledger';
import { Check, External, Play, Reset, Shield, Warn } from '../../../icons';
import { pct, usd, usd0, when } from '../../../format';
import { HealthChip } from '../../ui';
import { PriceCheck } from './PriceCheck';

const SESSIONS_PER_STREAM = 2000;
const plural = (unit: string) => (/(s|sh|ch|x)$/.test(unit) ? `${unit}es` : `${unit}s`);
type Tab = 'fix' | 'why' | 'ai';

export function Cockpit({ flag, email, resetNeedsToken }: { flag: string; email: string; resetNeedsToken: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<FlagView | null>(null);
  const [error, setError] = useState('');
  const [stream, setStream] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState<'' | 'approve' | 'reset' | 'revert'>('');
  const [fix, setFix] = useState<'quota' | 'pin'>('quota');
  const [cap, setCap] = useState<number | null>(null);
  const [rec, setRec] = useState(false);
  const [tester, setTester] = useState(false);
  const [tab, setTab] = useState<Tab>('fix');
  const [resetToken, setResetToken] = useState('');
  const es = useRef<EventSource | null>(null);
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/ledger?flag=${flag}`, { cache: 'no-store' });
    if (res.status === 401) return router.push('/signin');
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) return setError(body?.error ?? 'Could not load the ledger.');
    setData(body); setError('');
    setCap((c) => c ?? body.settings.budgetPerHour);
  }, [flag, router]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!stream && !data?.verdict.pending) return;
    const t = setInterval(load, stream ? 1500 : 10000);
    return () => clearInterval(t);
  }, [stream, data?.verdict.pending, load]);
  useEffect(() => () => { es.current?.close(); }, []);

  function startStream() {
    setError('');
    setStream({ done: 0, total: SESSIONS_PER_STREAM });
    const src = new EventSource(`/api/simulate?flag=${flag}&n=${SESSIONS_PER_STREAM}`);
    es.current = src;
    src.addEventListener('batch', (e) => { const n = JSON.parse((e as MessageEvent).data).length; setStream((s) => s && { ...s, done: s.done + n }); });
    // Flagsmith computes results in its task processor, so re-check a few times after the stream.
    const end = (msg?: string) => { src.close(); setStream(null); if (msg) setError(msg); load().then(() => router.refresh()); [4000, 10000, 20000].forEach((t) => setTimeout(load, t)); };
    src.addEventListener('done', () => end());
    src.addEventListener('fail', (e) => end(JSON.parse((e as MessageEvent).data).error));
    src.onerror = () => end('The traffic stream stopped. Is another stream running?');
  }

  async function call(kind: 'approve' | 'revert' | 'reset', init: RequestInit & { url: string }) {
    setBusy(kind); setError('');
    const res = await fetch(init.url, init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) setError(body.error ?? 'Something went wrong.');
    await load(); router.refresh(); setBusy('');
  }
  const approve = () => call('approve', { url: '/api/guardrail', method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fixChoice === 'pin' ? { flag, kind: 'pin' } : { flag, kind: 'quota', quota }) });
  const revert = () => call('revert', { url: `/api/guardrail?flag=${flag}`, method: 'DELETE' });
  const reset = () => call('reset', { url: '/api/reset', method: 'POST', headers: { 'content-type': 'application/json', ...(resetToken ? { 'x-reset-token': resetToken } : {}) }, body: JSON.stringify({ flag }) });

  function changeCap(v: number) {
    setCap(v);
    if (capTimer.current) clearTimeout(capTimer.current);
    capTimer.current = setTimeout(async () => {
      await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ flag, budgetPerHour: v, healthAlerts: data?.settings.healthAlerts ?? true }) });
      load(); router.refresh();
    }, 600);
  }

  const L = data?.ledger;
  const g = data?.guardrail;
  const v = data?.verdict;
  const f = data?.flag;
  const ready = !!L?.ready;
  const loss = ready && L!.netLift < 0;
  const leaking = ready && L!.leak < 0 && !g?.active;
  const quota = L?.recommendation.quota ?? null;
  const fixChoice = quota ? fix : 'pin';
  const diffValue = !f ? '' : fixChoice === 'pin' ? f.control.value : (f.quotaTemplate ?? '').replace('-1', String(quota));
  const cohort = L?.target ?? 'free';
  const burn = L?.burnPerHour ?? 0;
  const capNow = cap ?? data?.settings.budgetPerHour ?? 5;
  const capMax = Math.max(capNow * 2, Math.ceil(burn * 1.5), 2);
  const variantKey = f?.variant.key ?? 'variant';

  return (
    <main style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 20px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
          <h1 className="mono" style={{ margin: 0, fontSize: 19, fontWeight: 500 }}>{flag}</h1>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{f ? `${f.title} · ${f.control.label} vs ${f.variant.label} · ${L!.sessions.toLocaleString()} sessions` : '…'}</span>
          {data && <HealthChip status={data.health.status} />}
          {data?.healthSync && 'sent' in data.healthSync && data.health.status !== 'unknown' && <a href={data.links.feature} target="_blank" rel="noreferrer" style={{ fontSize: 12 }} title="FlagLedger reports this status to Flagsmith Feature Health">reported to Flagsmith ↗</a>}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {f?.sample && <button className="btn btn-lime btn-sm" onClick={startStream} disabled={!!stream || !!busy || !data}>
            <Play />{stream ? `Streaming ${stream.done.toLocaleString()} / ${stream.total.toLocaleString()}` : `Stream ${SESSIONS_PER_STREAM.toLocaleString()} live sessions`}
          </button>}
          {f && !f.sample && <span className="pill pill-ok" style={{ color: 'var(--lime)' }} title="This flag's events come from your app, not the NoteFlow simulator">Live events from your app</span>}
          <button className="btn btn-ghost btn-sm" onClick={() => setTester((t) => !t)} aria-expanded={tester}>Test a user</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setRec((r) => !r)} aria-pressed={rec} style={rec ? { borderColor: 'var(--pink-line)', background: 'var(--pink-tint)' } : undefined}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: rec ? 'var(--pink)' : 'var(--ghost)' }} />{rec ? 'Recording' : 'Recording mode'}
          </button>
          {f?.sample && resetNeedsToken && <input aria-label="Reset token" className="input mono" style={{ height: 36, width: 120, fontSize: 12 }} type="password" placeholder="reset token" value={resetToken} onChange={(e) => setResetToken(e.target.value)} />}
          {f?.sample && <button className="btn btn-ghost btn-sm" onClick={reset} disabled={!!stream || !!busy}><Reset />{busy === 'reset' ? 'Resetting…' : 'Reset sandbox'}</button>}
        </div>
        {tester && <UserTester flag={flag} plans={(L?.cohorts ?? []).map((c) => c.plan)} onClose={() => setTester(false)} />}
      </div>

      {error && <div role="alert" className="pill pill-bad" style={{ height: 'auto', padding: '8px 12px', borderRadius: 8, whiteSpace: 'normal', color: 'var(--fg)' }}><Warn />{error}</div>}

      <section aria-label="Summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
        <Kpi label="Flagsmith verdict" badge={v?.winProbability != null ? <span className="pill pill-ok" style={{ height: 22, color: 'var(--lime)' }}>Naive winner</span> : null}
          value={v?.available && v.lift != null ? <>{pct(v.lift)} <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--muted)' }}>upgrades</span></> : '—'}
          sub={v?.winProbability != null ? `${Math.round(v.winProbability * 100)}% chance to win · Bayesian` : v?.pending ? 'Flagsmith is refreshing results…' : v?.error?.startsWith('No Flagsmith experiment') ? 'no Flagsmith experiment on this flag' : 'waiting for enough exposures'} />
        <Kpi label="Extra revenue / week at 100%" mono value={ready ? usd(L!.revenueLift, true) : '—'} sub="upgrades + renewals vs control" />
        <Kpi label="Extra cloud + token cost / week" mono value={ready ? usd(L!.costLift) : '—'} sub={ready ? `${L!.costMultiple ? `${L!.costMultiple.toFixed(0)}× control` : `$${(L!.prices.variant ?? 0).toFixed(4)}`} per ${f!.unit} · ${data!.rate.card ? 'measured' : f!.sample ? 'assumed' : 'from events'}` : 'measured per session'}>
          <div style={{ position: 'relative', height: 6, borderRadius: 3, background: '#1f1f1f', marginTop: 2 }}>
            <div className="fade" style={{ position: 'absolute', inset: '0 auto 0 0', borderRadius: 3, width: `${Math.min(100, (burn / capMax) * 100)}%`, background: burn > capNow ? 'var(--pink-deep)' : 'var(--lime-deep)' }} />
            <div aria-hidden style={{ position: 'absolute', top: -3, bottom: -3, width: 2, background: 'var(--fg)', left: `${Math.min(100, (capNow / capMax) * 100)}%` }} />
          </div>
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--muted)' }}>
            <span className={burn > capNow ? 'bad' : ''}>{usd(burn)}/hr burn</span>
            <label htmlFor="cap" style={{ marginLeft: 'auto' }}>cap ${capNow}/hr</label>
            <input id="cap" type="range" min={0.5} max={capMax} step={0.5} value={capNow} onChange={(e) => changeCap(+e.target.value)} style={{ width: 84, accentColor: 'var(--lime)' }} />
          </div>
        </Kpi>
        <div className={`card fade ${loss && !g?.active ? 'pulse' : ''}`} style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6, borderRadius: 12, ...(ready ? (loss ? { borderColor: 'var(--pink-line)', background: 'var(--pink-tint)' } : { borderColor: 'var(--lime-line)', background: 'var(--lime-tint)' }) : {}) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', minHeight: 22, alignItems: 'center' }}>
            <span>True net margin / week</span>
            {ready && <span className={loss ? 'bad' : 'good'} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 11 }}>{loss ? <><Warn size={11} />Net loss</> : <><Check size={11} />Net profit</>}</span>}
          </div>
          <div className={`mono ${ready ? (loss ? 'bad' : 'good') : ''}`} style={{ fontSize: 30, fontWeight: 500, letterSpacing: '-0.02em' }}>{ready ? usd(L!.netLift, true) : '—'}</div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--faint)' }}>{!ready ? (f?.sample ? 'stream traffic to measure' : 'waiting for events from your app') : g?.active ? (L!.guardrail.measured ? `with guardrail on plan = ${cohort}` : 'guardrail on · stream to measure it') : `${variantKey} vs control, all users`}</div>
        </div>
      </section>

      <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {data && <PriceCheck data={data} flag={flag} busy={!!stream || !!busy} onDone={() => { load(); router.refresh(); }} />}
          <section aria-labelledby="chart-title" className="card" style={{ borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <h2 id="chart-title" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Cumulative extra revenue vs extra cost · treated users</h2>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 14, fontSize: 12, color: 'var(--muted)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 2, background: 'var(--lime-deep)' }} />Extra revenue</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 2, background: 'var(--pink-deep)' }} />Extra cloud + token cost</span>
              </div>
            </div>
            <Chart points={L?.chart ?? []} guardrailFrom={L?.guardrail.fromSeq ?? null} />
          </section>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <section aria-labelledby="cohort-title" className="card" style={{ flex: '1 1 320px', minWidth: 0, borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 id="cohort-title" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Net margin vs control by trait cohort <span style={{ color: 'var(--faint)', fontWeight: 400 }}>/ week</span></h2>
              <div style={{ overflowX: 'auto' }}>
                <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead><tr style={{ color: 'var(--faint)', fontSize: 11, textAlign: 'right' }}>
                    <th scope="col" style={{ textAlign: 'left', fontWeight: 500, padding: '6px 0' }}>cohort</th>
                    <th scope="col" style={{ fontWeight: 500, padding: '6px 8px' }}>{variantKey}</th>
                    <th scope="col" style={{ fontWeight: 500, padding: '6px 0' }}>guardrail</th>
                  </tr></thead>
                  <tbody>
                    {(L?.cohorts ?? []).map((c) => (
                      <tr key={c.plan} style={{ borderTop: '1px solid #1f1f1f' }}>
                        <th scope="row" style={{ textAlign: 'left', fontWeight: 400, padding: '10px 0', color: 'var(--fg2)' }}>plan = {c.plan} <span style={{ color: 'var(--ghost)' }}>· {c.users.toLocaleString()}</span></th>
                        <Money v={ready ? c.variant?.net : undefined} pad="10px 8px" />
                        <Money v={c.guardrail && c.guardrail.sessions >= 30 ? c.guardrail.net : undefined} pad="10px 0" empty={c.plan === 'pro' ? 'n/a' : '—'} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--faint)', lineHeight: 1.5 }}>
                {!ready ? 'Each cell: (variant − control) per user × users in the cohort.' : leaking ? `plan = ${cohort} runs the paid ${f!.unit} more than its upgrades pay for. That is the leak.` : g?.active ? `plan = ${cohort} is on the guardrail; other cohorts keep the full variant.` : 'Every cohort covers its cost.'}
              </p>
            </section>

            <section aria-labelledby="prec-title" className="card" style={{ flex: '1 1 280px', minWidth: 0, borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 id="prec-title" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>How Flagsmith picks a value</h2>
              <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                <Rule n={1} name="Identity overrides" value="none" />
                {[...(g?.precedence ?? [])].sort((a, b) => a.priority - b.priority).map((p, i) => (
                  <Rule key={p.name} n={i + 2} name={p.name.startsWith('experiment-') ? 'Experiment rollout (system segment)' : `Segment · ${p.name}`} value={p.name.startsWith('experiment-') ? 'split' : p.name === g?.segment ? `plan = ${g.cohort}` : ''} on={p.name === g?.segment || (!g?.active && p.name.startsWith('experiment-'))} />
                ))}
                <Rule n={(g?.precedence.length ?? 0) + 2} name="Environment default" value="control" />
              </ol>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--faint)' }}>First match wins, top to bottom.</p>
            </section>
          </div>
        </div>

        <aside aria-label="Margin circuit breaker" className="card" style={{ flex: '1 1 380px', minWidth: 0, borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, background: '#0f0f0f', borderColor: 'var(--line2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Margin circuit breaker</h2>
            <span className={`pill ${g?.active ? 'pill-ok' : leaking ? 'pill-bad' : ''}`} style={{ marginLeft: 'auto', height: 24, color: g?.active ? 'var(--lime)' : leaking ? 'var(--pink)' : undefined }}>
              {g?.active ? 'Guardrail live' : leaking ? 'Leak detected' : ready ? 'No leak' : 'Waiting for data'}
            </span>
          </div>
          <div role="tablist" aria-label="Circuit breaker views" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 9, background: 'var(--bg)', border: '1px solid var(--line)', alignSelf: 'flex-start' }}>
            {([['fix', g?.active ? 'Guardrail' : 'Fix'], ['why', 'Why this fix?'], ['ai', 'AI analyst']] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className="tab" onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>

          {tab === 'fix' && <FixPanel data={data} ready={ready} leaking={leaking} quota={quota} fixChoice={fixChoice} setFix={setFix} diffValue={diffValue} busy={busy} streaming={!!stream} approve={approve} revert={revert} rec={rec} email={email} burn={burn} />}
          {tab === 'why' && <WhyPanel data={data} />}
          {tab === 'ai' && <AnalystPanel flag={flag} ready={ready} />}
        </aside>
      </div>
    </main>
  );
}

function FixPanel({ data, ready, leaking, quota, fixChoice, setFix, diffValue, busy, streaming, approve, revert, rec, email, burn }: {
  data: FlagView | null; ready: boolean; leaking: boolean; quota: number | null; fixChoice: 'quota' | 'pin'; setFix: (f: 'quota' | 'pin') => void;
  diffValue: string; busy: string; streaming: boolean; approve: () => void; revert: () => void; rec: boolean; email: string; burn: number;
}) {
  if (!data) return null;
  const L = data.ledger, g = data.guardrail, v = data.verdict, f = data.flag;
  if (!ready && !f.sample) return <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>Waiting for events from your app. The breaker needs 30+ sessions per variant in every <span className="mono">plan</span> cohort; it has {L.sessions.toLocaleString()} so far. See Connect for the event contract.</p>;
  if (!ready) return <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>Stream a week of NoteFlow traffic. Each session evaluates <span className="mono">{f.name}</span> through the Flagsmith SDK and sends exposure, cost and revenue events to Flagsmith. The breaker needs 30+ sessions per variant and plan.</p>;
  if (g.active) {
    const by = rec ? 'you' : (g.appliedBy ?? data.lastApplied?.by ?? 'you');
    // Drift: the live override no longer serves what was approved (edited in Flagsmith; reported by its webhook).
    const drift = data.lastApplied?.value != null && g.value != null && g.value !== data.lastApplied.value;
    return (<>
      {drift && <div role="alert" style={{ padding: '8px 12px', borderRadius: 8, fontSize: 12.5, lineHeight: 1.5, border: '1px solid var(--pink-line)', background: 'var(--pink-tint)' }}><Warn size={11} /> Changed in Flagsmith: now serves <span className="mono">{g.value}</span>, approved <span className="mono">{data.lastApplied!.value}</span>. Re-approve or revert.</div>}
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
        plan = {g.cohort} now gets <span className="mono" style={{ color: 'var(--fg)' }}>{g.value}</span>. Other cohorts stay in the experiment on the full variant.
        {L.guardrail.measured ? <> Burn is down to <span className="mono good">{usd(burn)}/hr</span>; measured net <span className={`mono ${L.netLift < 0 ? 'bad' : 'good'}`}>{usd(L.netLift, true)}</span>/wk.</> : f.sample ? ' Stream another week to measure the effect.' : ' The effect shows as new events arrive.'}
      </p>
      {data.lastApplied?.projectedNet != null && <div className="mono" style={{ fontSize: 12, color: 'var(--faint)' }}>Projected at approval {usd0(data.lastApplied.projectedNet, true)}/wk{L.guardrail.measured ? ` · measured ${usd0(L.netLift, true)}/wk` : ''}</div>}
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 8, border: '1px solid var(--lime-line)', background: 'var(--lime-tint)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}><Check />Applied by {by === email && !rec ? 'you' : by}{g.appliedAt ? ` · ${when(g.appliedAt)}` : ''}</div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>Flagsmith audit #{g.auditId ?? '—'} · segment override · priority 0</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="btn btn-ghost btn-sm" style={{ flex: 1 }} href={data.links.feature} target="_blank" rel="noreferrer">Verify in Flagsmith <External /></a>
          <button className="btn btn-ghost btn-sm" onClick={revert} disabled={!!busy || streaming}>{busy === 'revert' ? 'Reverting…' : 'Revert'}</button>
        </div>
      </div>
    </>);
  }
  if (!leaking) return <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>Every cohort covers its cost{L.burnPerHour > data.settings.budgetPerHour ? ', but burn is over the budget cap. Raise the cap or apply a quota from the Why tab numbers.' : '. Nothing to fix.'}</p>;
  return (<>
    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
      <span className="mono" style={{ color: 'var(--fg)' }}>{f.variant.key}</span> wins on upgrades{v.winProbability != null ? ` (${Math.round(v.winProbability * 100)}% chance to win in Flagsmith)` : ''}, but each {f.unit} costs {L.costMultiple ? `${L.costMultiple.toFixed(0)}× the control` : `$${(L.prices.variant ?? 0).toFixed(4)}`}.
      Shipped to everyone, plan = {L.target} loses <span className="bad mono">{usd0(L.leak)}</span>/wk while the other cohorts earn <span className="good mono">{usd0(L.recommendation.projectedPinNet, true)}</span>/wk.
    </p>
    <fieldset style={{ margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <legend style={{ fontSize: 12, color: 'var(--faint)', marginBottom: 6 }}>Fix for plan = {L.target}</legend>
      <Option on={fixChoice === 'quota'} disabled={!quota} onClick={() => setFix('quota')} title={quota ? `Cap at ${quota} paid ${quota > 1 ? plural(f.unit) : f.unit} a day` : 'Cap the paid calls'} net={L.recommendation.projectedQuotaNet}
        text={quota ? `Recommended. Keeps the upgrade teaser. Break-even is ${L.recommendation.breakEvenPerDay.toFixed(1)}/day. See “Why this fix?”.` : f.quota ? 'The measured upgrade lift is too small to pay for even one paid call a day.' : 'Needs your app to read a daily_quota from the flag value. Pinning works for any flag.'} />
      <Option on={fixChoice === 'pin'} onClick={() => setFix('pin')} title={`Pin plan = ${L.target} to control`} net={L.recommendation.projectedPinNet} text="Cheapest, but these users lose the feature that drives upgrades." />
    </fieldset>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 12, color: 'var(--faint)' }}>Change preview · written to Flagsmith</div>
      <pre className="code mono" style={{ fontSize: 12, lineHeight: 1.65, padding: 12 }}>
        <span className="good">+ segment </span> {L.target === 'free' ? 'free_tier_cost_guardrail' : `cost_guardrail_plan_${L.target}`}{'\n'}
        <span style={{ color: 'var(--faint)' }}>    plan EQUAL "{L.target}"</span>{'\n'}
        <span className="good">+ override</span> {f.name}{'\n'}
        {'    '}{diffValue}{'\n'}
        <span className="good">↑ priority</span> above experiment rollout{'\n'}
        <span style={{ color: 'var(--faint)' }}>  other cohorts stay in the experiment</span>
      </pre>
    </div>
    <button className="btn btn-lime" style={{ marginTop: 'auto' }} onClick={approve} disabled={!!busy || streaming || (fixChoice === 'quota' && !quota)}>
      <Check color="#0a0a0a" size={14} />{busy === 'approve' ? 'Writing to Flagsmith…' : 'Approve and apply to Flagsmith'}
    </button>
    <p style={{ margin: 0, fontSize: 11, color: 'var(--faint)', textAlign: 'center' }}>Written with your Flagsmith account. Nothing changes until you approve.</p>
  </>);
}

function WhyPanel({ data }: { data: FlagView | null }) {
  if (!data) return null;
  const L = data.ledger, r = L.reasoning, rec = L.recommendation, f = data.flag, v = data.verdict;
  if (!L.ready) return <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>The reasoning appears once both variants have 30+ measured sessions per plan.</p>;
  const steps: [string, React.ReactNode, string?][] = [
    ['Evidence', <>{v.lift != null ? <>Flagsmith: {pct(v.lift)} upgrades{v.winProbability != null ? `, ${Math.round(v.winProbability * 100)}% chance to win` : ''}</> : 'Flagsmith verdict pending'}</>, `${r.sessions.variant} vs ${r.sessions.control} sessions measured in plan = ${L.target}`],
    ['Revenue lift', <>{usd(r.revLiftPerUser, true)} per user / week</>, `upgrade rate ${(r.upgradeRate.variant * 100).toFixed(1)}% vs ${(r.upgradeRate.control * 100).toFixed(1)}%, from revenue events`],
    ['Cost lift', <>{usd(r.costLiftPerUser, true)} per user / week</>, `${r.paidUnitsPerUser.toFixed(1)} paid ${plural(f.unit)} × $${r.extraPerUnit.toFixed(4)} extra each`],
    ['Net per user', <span className={r.netPerUser < 0 ? 'bad' : 'good'}>{usd(r.netPerUser, true)} / week</span>, `× ${r.targetUsers.toLocaleString()} users in plan = ${L.target} = ${usd0(L.leak, true)}/wk`],
    ['Break-even', <>{rec.breakEvenPerDay.toFixed(1)} paid {plural(f.unit)} / day</>, `${usd(r.revLiftPerUser)} ÷ $${r.extraPerUnit.toFixed(4)} = ${r.breakEvenPerWeek.toFixed(1)}/week`],
    ['Recommended cap', rec.quota ? <>{rec.quota} / day</> : 'none', `break-even ÷ ${r.headroom} headroom, rounded down`],
    ['Projection', rec.projectedQuotaNet != null ? <span className="good">{usd0(rec.projectedQuotaNet, true)} / week</span> : '—', `other cohorts ${usd0(r.othersNet, true)} + capped plan = ${L.target}; pin to control: ${usd0(rec.projectedPinNet, true)}`],
  ];
  if (r.measuredGuardrailNet != null) steps.push(['Measured', <span className={r.measuredGuardrailNet < 0 ? 'bad' : 'good'}>{usd0(r.measuredGuardrailNet, true)} / week</span>, 'after the guardrail, from live sessions']);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0 }}>
        {steps.map(([t, val, sub], i) => (
          <li key={t} style={{ display: 'grid', gridTemplateColumns: '22px 1fr', gap: 10, padding: '8px 0', borderBottom: '1px solid #1a1a1a' }}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--faint)', paddingTop: 2 }}>{i + 1}</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span className="muted">{t}</span><span className="mono" style={{ textAlign: 'right' }}>{val}</span></div>
              {sub && <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>{sub}</span>}
            </div>
          </li>
        ))}
      </ol>
      <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--faint)' }}>
        Assumption: a capped variant keeps {(r.keep * 100).toFixed(0)}% of the upgrade lift (model input, not measured). All other numbers come from events in Flagsmith.
      </p>
    </div>
  );
}

type AnalysisRecord = { model: string; inputTokens: number; outputTokens: number; costUsd: number; at: string; cached?: boolean; result: { headline: string; situation: string; cohorts: { cohort: string; finding: string }[]; recommendation: string; why: string; risks: string[]; confidence: string; team_update: string } };

function AnalystPanel({ flag, ready }: { flag: string; ready: boolean }) {
  const [state, setState] = useState<{ configured: boolean; enabled: boolean; analysis: AnalysisRecord | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { fetch(`/api/analyst?flag=${flag}`).then((r) => r.json()).then(setState).catch(() => setErr('Could not reach the analyst.')); }, [flag]);
  async function run() {
    setBusy(true); setErr('');
    const res = await fetch('/api/analyst', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ flag }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) setErr(body.error ?? 'The analyst failed.');
    setState((s) => ({ configured: body.configured ?? s?.configured ?? false, enabled: body.enabled ?? s?.enabled ?? false, analysis: body.analysis ?? s?.analysis ?? null }));
    setBusy(false);
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr('Copy failed; select the text instead.'); }
  }
  if (!state) return <p className="muted" style={{ margin: 0, fontSize: 13 }}>Loading…</p>;
  const a = state.analysis;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, overflowY: 'auto' }}>
      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
        Claude reads the ledger’s numbers and writes the explanation. It recommends; you approve. It runs behind the <span className="mono">ai_analyst</span> Flagsmith flag, and its own token cost is tracked as a Flagsmith <span className="mono">cost</span> event.
      </p>
      {!state.enabled && <div className="notice">The <span className="mono">ai_analyst</span> flag is off in Flagsmith. Turn it on in Settings.</div>}
      {state.enabled && !state.configured && <div className="notice">Add <span className="mono">ANTHROPIC_API_KEY</span> to FlagLedger’s environment to enable it. Use the Why tab meanwhile; it shows the same math.</div>}
      {err && <p role="alert" className="bad" style={{ margin: 0, fontSize: 12.5 }}>{err}</p>}
      {a && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: 14.5, lineHeight: 1.35 }}>{a.result.headline}</strong>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--fg2)' }}>{a.result.situation}</p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>{a.result.cohorts.map((c) => <li key={c.cohort}><span className="mono" style={{ color: 'var(--fg2)' }}>{c.cohort}</span>: {c.finding}</li>)}</ul>
          <div style={{ padding: 10, borderRadius: 8, border: '1px solid var(--lime-line)', background: 'var(--lime-tint)', fontSize: 13, lineHeight: 1.5 }}><strong>Recommendation · </strong>{a.result.recommendation} <span className="muted">{a.result.why}</span></div>
          <div style={{ fontSize: 12.5 }}><span className="muted">Risks ({a.result.confidence} confidence)</span><ul style={{ margin: '4px 0 0', paddingLeft: 18, color: 'var(--muted)', lineHeight: 1.5 }}>{a.result.risks.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}><span style={{ fontSize: 12, color: 'var(--faint)' }}>Team update</span><button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', height: 28 }} onClick={() => copy(a.result.team_update)}>{copied ? 'Copied' : 'Copy'}</button></div>
            <pre className="code" style={{ whiteSpace: 'pre-wrap', fontSize: 12.5, lineHeight: 1.55, fontFamily: 'var(--font-sans)' }}>{a.result.team_update}</pre>
          </div>
          <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>{a.model} · {a.inputTokens.toLocaleString()} in / {a.outputTokens.toLocaleString()} out · {usd(a.costUsd)} tracked in Flagsmith{a.cached ? ' · cached' : ''} · {when(a.at)}</span>
        </div>
      )}
      <button className="btn btn-ghost btn-sm" style={{ marginTop: 'auto' }} onClick={run} disabled={busy || !ready || !state.enabled || !state.configured}>
        {busy ? 'Claude is reading the ledger…' : a ? 'Re-run on current numbers' : 'Explain with Claude'}
      </button>
    </div>
  );
}

function Kpi({ label, badge, value, sub, mono, children }: { label: string; badge?: React.ReactNode; value: React.ReactNode; sub: string; mono?: boolean; children?: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6, borderRadius: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--muted)', minHeight: 22 }}><span>{label}</span>{badge}</div>
      <div className={mono ? 'mono' : ''} style={{ fontSize: 30, fontWeight: mono ? 500 : 600, letterSpacing: '-0.03em' }}>{value}</div>
      <div className="mono" style={{ fontSize: 12, color: 'var(--faint)' }}>{sub}</div>
      {children}
    </div>
  );
}

function Money({ v, pad, empty = '—' }: { v?: number; pad: string; empty?: string }) {
  return <td className={v === undefined ? '' : v < 0 ? 'bad' : 'good'} style={{ textAlign: 'right', padding: pad, color: v === undefined ? 'var(--ghost)' : undefined }}>{v === undefined ? empty : usd(v, true)}</td>;
}

function Rule({ n, name, value, on }: { n: number; name: string; value: string; on?: boolean }) {
  return (
    <li className="fade" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, border: `1px solid ${on ? 'var(--lime-deep)' : '#1f1f1f'}`, background: on ? 'rgba(163,230,53,0.06)' : 'transparent', color: on ? 'var(--fg)' : 'var(--faint)' }}>
      <span className="mono">{n}</span><span style={{ flex: 1 }}>{name}</span><span className="mono">{value}</span>
    </li>
  );
}

function Option({ on, disabled, onClick, title, net, text }: { on: boolean; disabled?: boolean; onClick: () => void; title: string; net: number | null; text: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on}
      style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 8, fontSize: 13, color: 'var(--fg)', cursor: disabled ? 'not-allowed' : 'pointer', textAlign: 'left', background: on ? 'rgba(163,230,53,0.06)' : 'var(--bg)', border: `1px solid ${on ? 'var(--lime-deep)' : 'var(--line2)'}`, opacity: disabled ? 0.6 : 1 }}>
      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%' }}>
        <span style={{ fontWeight: 500 }}>{title}</span>
        {net != null && <span className={`mono ${net < 0 ? 'bad' : 'good'}`}>{usd0(net, true)}/wk</span>}
      </span>
      <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>{text}</span>
    </button>
  );
}

function Chart({ points, guardrailFrom }: { points: Ledger['chart']; guardrailFrom: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, x0 = 52, x1 = 600, y0 = 18, y1 = 186;
  if (points.length < 2) {
    return <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--faint)' }}>No treated sessions yet. Stream live sessions to draw the curve.</div>;
  }
  const maxX = Math.max(points[points.length - 1].seq + 1, 2000);
  const vals = points.flatMap((p) => [p.revenue, p.cost]);
  const lo = Math.min(0, ...vals), hi = Math.max(1, ...vals) * 1.08;
  const X = (s: number) => x0 + (s / maxX) * (x1 - x0);
  const Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  const path = (k: 'revenue' | 'cost') => points.map((p, i) => `${i ? 'L' : 'M'}${X(p.seq).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join(' ');
  const ticks = niceTicks(lo, hi);
  const last = points[points.length - 1];
  const h = hover === null ? null : points[hover];
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const seq = ((e.clientX - r.left) / r.width) * maxX;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i].seq - seq) < Math.abs(points[best].seq - seq)) best = i;
    setHover(best);
  };
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Extra revenue ${usd0(last.revenue)} against extra cost ${usd0(last.cost)} after ${last.seq + 1} sessions`} style={{ width: '100%', height: 'auto', maxHeight: 240, display: 'block' }}>
        <g className="mono" fontSize="10" fill="var(--faint)">
          {ticks.map((t) => (
            <g key={t}><line x1={x0} x2={x1} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? '#2a2a2a' : '#1a1a1a'} /><text x={x0 - 8} y={Y(t) + 3} textAnchor="end">{usd0(t)}</text></g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((q) => <text key={q} x={X(q * maxX)} y={H - 14} textAnchor="middle">{Math.round(q * maxX).toLocaleString()}</text>)}
          <text x={x1} y={H - 2} textAnchor="end">sessions</text>
        </g>
        {guardrailFrom !== null && (<g>
          <line x1={X(guardrailFrom)} x2={X(guardrailFrom)} y1={y0 - 6} y2={y1} stroke="var(--lime)" strokeDasharray="3 3" />
          <text x={X(guardrailFrom) + 6} y={y0 + 2} fontSize="10" fill="var(--lime)">Guardrail applied</text>
        </g>)}
        <path d={path('cost')} fill="none" stroke="var(--pink-deep)" strokeWidth="2" strokeLinejoin="round" />
        <path d={path('revenue')} fill="none" stroke="var(--lime-deep)" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={X(last.seq)} cy={Y(last.cost)} r="4" fill="var(--pink-deep)" stroke="#111" strokeWidth="2" />
        <circle cx={X(last.seq)} cy={Y(last.revenue)} r="4" fill="var(--lime-deep)" stroke="#111" strokeWidth="2" />
        {h && (<g>
          <line x1={X(h.seq)} x2={X(h.seq)} y1={y0} y2={y1} stroke="var(--line2)" />
          <circle cx={X(h.seq)} cy={Y(h.cost)} r="4" fill="var(--pink-deep)" /><circle cx={X(h.seq)} cy={Y(h.revenue)} r="4" fill="var(--lime-deep)" />
        </g>)}
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div className="mono card" style={{ position: 'absolute', pointerEvents: 'none', top: 8, left: `${Math.min(70, (X(h.seq) / W) * 100)}%`, padding: '8px 10px', borderRadius: 8, fontSize: 11, display: 'flex', flexDirection: 'column', gap: 2, background: '#141414' }}>
          <span style={{ color: 'var(--faint)' }}>session {h.seq.toLocaleString()}</span>
          <span>revenue <span className="good">{usd(h.revenue, true)}</span></span>
          <span>cost <span className="bad">{usd(h.cost)}</span></span>
          <span>net <span className={h.revenue - h.cost < 0 ? 'bad' : 'good'}>{usd(h.revenue - h.cost, true)}</span></span>
        </div>
      )}
    </div>
  );
}

function niceTicks(lo: number, hi: number) {
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(Math.round(t * 100) / 100);
  return out;
}

function UserTester({ flag, plans, onClose }: { flag: string; plans: string[]; onClose: () => void }) {
  const [id, setId] = useState('user_0001');
  const [plan, setPlan] = useState(plans.includes('free') ? 'free' : plans[0] ?? 'free');
  const [out, setOut] = useState<{ value?: unknown; variant?: string; error?: string } | null>(null);
  async function run(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/test-user?flag=${flag}&id=${encodeURIComponent(id)}&plan=${plan}`);
    setOut(await res.json());
  }
  return (
    <form onSubmit={run} className="card" style={{ position: 'absolute', right: 120, top: 44, zIndex: 10, width: 360, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, background: '#141414', boxShadow: '0 20px 50px rgba(0,0,0,0.6)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><strong style={{ fontSize: 13 }}>Evaluate {flag} for one user</strong><button type="button" className="btn btn-ghost btn-sm" style={{ height: 28 }} onClick={onClose} aria-label="Close">×</button></div>
      <div style={{ display: 'flex', gap: 8 }}>
        <label htmlFor="tu-id" style={{ position: 'absolute', left: -9999 }}>Identifier</label>
        <input id="tu-id" className="input mono" style={{ height: 36, fontSize: 13 }} value={id} onChange={(e) => setId(e.target.value)} />
        <label htmlFor="tu-plan" style={{ position: 'absolute', left: -9999 }}>Plan</label>
        <select id="tu-plan" className="input" style={{ height: 36, width: 90, fontSize: 13, padding: '0 8px' }} value={plan} onChange={(e) => setPlan(e.target.value)}>{(plans.length ? plans : ['free']).map((p) => <option key={p} value={p}>{p}</option>)}</select>
        <button className="btn btn-lime btn-sm">Run</button>
      </div>
      {out && (out.error ? <p role="alert" className="bad" style={{ margin: 0, fontSize: 12 }}>{out.error}</p> : (
        <div className="mono" style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>value <span style={{ color: 'var(--fg)' }}>{JSON.stringify(out.value)}</span></span>
          <span>variant <span className={out.variant === 'guardrail' || out.variant === 'control' ? 'good' : 'bad'}>{out.variant}</span> · <span style={{ color: 'var(--faint)' }}>{out.variant === 'guardrail' ? 'via a FlagLedger segment override' : 'via experiment split'}</span></span>
        </div>
      ))}
      <span style={{ fontSize: 11, color: 'var(--faint)' }}>Uses the Flagsmith SDK. No exposure is recorded.</span>
    </form>
  );
}
