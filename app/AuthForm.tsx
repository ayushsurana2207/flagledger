'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function AuthForm({ mode }: { mode: 'signin' | 'signup' }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/auth/${signup ? 'signup' : 'login'}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) router.push('/app');
    else { setError(data.error ?? 'Something went wrong. Try again.'); setBusy(false); }
  }

  return (
    <form onSubmit={onSubmit} style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }} aria-labelledby="auth-title">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 id="auth-title" style={{ margin: 0, fontSize: 32, letterSpacing: '-0.03em', fontWeight: 600 }}>{signup ? 'Create your account' : 'Sign in'}</h1>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--muted)' }}>
          {signup ? 'This creates a user on your self-hosted Flagsmith. One account for both tools.' : 'Use your Flagsmith account. Changes you approve are logged under your name in Flagsmith.'}
        </p>
      </div>
      {signup && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Field id="first_name" label="First name" autoComplete="given-name" />
          <Field id="last_name" label="Last name" autoComplete="family-name" />
        </div>
      )}
      <Field id="email" label={signup ? 'Work email' : 'Email'} type="email" autoComplete="email" placeholder="you@company.com" />
      <Field id="password" label="Password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} hint={signup ? "Flagsmith's password rules apply." : undefined} />
      {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: 'var(--pink)', lineHeight: 1.5 }}>{error}</p>}
      <button className="btn btn-lime" type="submit" disabled={busy}>{busy ? 'Checking with Flagsmith…' : signup ? 'Create account' : 'Sign in'}</button>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
        {signup ? <>Already have a Flagsmith account? <Link href="/signin">Sign in</Link></> : <>New to FlagLedger? <Link href="/signup">Create an account</Link></>}
      </p>
    </form>
  );
}

function Field({ id, label, hint, ...rest }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} name={id} required className="input" aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && <span id={`${id}-hint`} style={{ fontSize: 12, color: 'var(--faint)' }}>{hint}</span>}
    </div>
  );
}
