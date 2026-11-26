'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function RevertButton({ flag }: { flag: string }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [error, setError] = useState('');
  async function revert() {
    setState('busy'); setError('');
    const res = await fetch(`/api/guardrail?flag=${flag}`, { method: 'DELETE' });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? 'Revert failed.');
    setState('idle'); router.refresh();
  }
  if (state === 'confirm') return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>Free users go back into the experiment.</span>
      <button className="btn btn-ghost btn-sm" style={{ height: 30, borderColor: 'var(--pink-line)' }} onClick={revert}>Revert</button>
      <button className="btn btn-ghost btn-sm" style={{ height: 30 }} onClick={() => setState('idle')}>Cancel</button>
    </span>
  );
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <button className="btn btn-ghost btn-sm" style={{ height: 30 }} disabled={state === 'busy'} onClick={() => setState('confirm')}>{state === 'busy' ? 'Reverting…' : 'Revert'}</button>
      {error && <span role="alert" className="bad" style={{ fontSize: 12 }}>{error}</span>}
    </span>
  );
}
