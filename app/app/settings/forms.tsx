'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function FlagSettingsForm({ flag, title, budget, alerts, keeps, sample, updated }: { flag: string; title: string; budget: number; alerts: boolean; keeps: number | null; sample: boolean; updated: React.ReactNode }) {
  const router = useRouter();
  const [b, setB] = useState(String(budget));
  const [a, setA] = useState(alerts);
  const [k, setK] = useState(keeps == null ? '' : String(Math.round(keeps * 100)));
  const [msg, setMsg] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg('');
    const res = await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ flag, budgetPerHour: Number(b), healthAlerts: a, quotaKeeps: k === '' ? null : Number(k) / 100 }) });
    const body = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'Saved' : body.error ?? 'Could not save.');
    router.refresh();
  }
  return (
    <form onSubmit={save} style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', padding: '12px 0', borderTop: '1px solid #1a1a1a' }}>
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div className="mono" style={{ fontSize: 13.5 }}>{flag}</div>
        <div style={{ fontSize: 12, color: 'var(--faint)' }}>{title} · {updated}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor={`b-${flag}`} className="label" style={{ fontSize: 12 }}>Budget cap ($/hour)</label>
        <input id={`b-${flag}`} className="input mono" style={{ height: 36, width: 140 }} type="number" min="0.5" step="0.5" value={b} onChange={(e) => setB(e.target.value)} required />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor={`k-${flag}`} className="label" style={{ fontSize: 12 }} title="Assumption used to project a quota: the share of the upgrade lift a capped variant keeps">Quota keeps lift (%)</label>
        <input id={`k-${flag}`} className="input mono" style={{ height: 36, width: 140 }} type="number" min="10" max="100" step="1" placeholder={sample ? 'model' : '95'} value={k} onChange={(e) => setK(e.target.value)} />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, height: 36 }}>
        <input type="checkbox" checked={a} onChange={(e) => setA(e.target.checked)} style={{ accentColor: 'var(--lime)', width: 16, height: 16 }} />
        Report health to Flagsmith
      </label>
      <button className="btn btn-ghost btn-sm">Save</button>
      {msg && <span role="status" style={{ fontSize: 12, color: msg === 'Saved' ? 'var(--lime)' : 'var(--pink)' }}>{msg}</span>}
    </form>
  );
}

export function AnalystToggle({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function toggle() {
    setBusy(true); setErr('');
    const res = await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ analystEnabled: !on }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) setOn(!on); else setErr(body.error ?? 'Flagsmith rejected the change.');
    setBusy(false); router.refresh();
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <button type="button" role="switch" aria-checked={on} onClick={toggle} disabled={busy} aria-label="AI analyst"
        style={{ width: 44, height: 26, borderRadius: 999, border: '1px solid var(--line2)', background: on ? 'var(--lime)' : '#222', position: 'relative', cursor: 'pointer', flex: 'none' }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 20 : 2, width: 20, height: 20, borderRadius: '50%', background: on ? '#0a0a0a' : 'var(--muted)', transition: 'left .15s' }} />
      </button>
      <span style={{ fontSize: 13.5 }}>{on ? 'On' : 'Off'} <span className="muted">· Flagsmith flag <span className="mono">ai_analyst</span></span></span>
      {err && <span role="alert" className="bad" style={{ fontSize: 12 }}>{err}</span>}
    </div>
  );
}

export function ResetAll({ needsToken }: { needsToken: boolean }) {
  const router = useRouter();
  const [stage, setStage] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState('');
  async function reset() {
    setStage('busy'); setMsg('');
    const res = await fetch('/api/reset', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-reset-token': token } : {}) }, body: '{}' });
    const body = await res.json().catch(() => ({}));
    setMsg(res.ok ? `Done. Deleted ${body.deletedEvents.toLocaleString()} events.` : body.error ?? 'Reset failed.');
    setStage('idle'); router.refresh();
  }
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      {needsToken && <input aria-label="Reset token" className="input mono" style={{ height: 36, width: 180 }} type="password" placeholder="reset token" value={token} onChange={(e) => setToken(e.target.value)} />}
      {stage === 'confirm'
        ? <><button className="btn btn-ghost btn-sm" style={{ borderColor: 'var(--pink-line)', color: 'var(--pink)' }} onClick={reset}>Yes, reset everything</button><button className="btn btn-ghost btn-sm" onClick={() => setStage('idle')}>Cancel</button></>
        : <button className="btn btn-ghost btn-sm" disabled={stage === 'busy'} onClick={() => setStage('confirm')}>{stage === 'busy' ? 'Resetting…' : 'Reset sandbox'}</button>}
      {msg && <span role="status" style={{ fontSize: 12.5 }} className="muted">{msg}</span>}
    </div>
  );
}
