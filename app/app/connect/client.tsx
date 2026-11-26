'use client';
import { useState } from 'react';

export function FallbackTest() {
  const [out, setOut] = useState<{ value?: unknown; isDefault?: boolean; ms?: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const res = await fetch('/api/fallback-test?flag=search_bar_mode');
    setOut(await res.json().catch(() => ({ error: 'Test failed.' })));
    setBusy(false);
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <button className="btn btn-ghost btn-sm" onClick={run} disabled={busy}>{busy ? 'Calling an offline Flagsmith…' : 'Test fallback'}</button>
      {out && (out.error
        ? <span role="alert" className="bad" style={{ fontSize: 12.5 }}>{out.error}</span>
        : <span role="status" className="mono" style={{ fontSize: 12.5 }}>
            <span className={out.isDefault ? 'good' : 'bad'}>{out.isDefault ? '✓ default handler answered' : 'live value (not the fallback)'}</span>
            <span className="muted"> · value {String(out.value)} · {out.ms} ms</span>
          </span>)}
    </div>
  );
}

export function CopyBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* user can select the text */ }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, color: 'var(--fg2)' }}>{title}</span>
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', height: 28 }} onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre className="code mono">{code}</pre>
    </div>
  );
}
