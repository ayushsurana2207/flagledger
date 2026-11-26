'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { External, Logo } from '../icons';

type Props = {
  user: { email: string; name: string; initials: string };
  flags: { name: string; title: string; health: string }[];
  flagsmith: { host: string | null; url: string };
  children: React.ReactNode;
};

const healthColor = (h: string) => (h === 'unhealthy' ? 'var(--pink)' : h === 'healthy' ? 'var(--lime)' : 'var(--ghost)');

export function Shell({ user, flags, flagsmith, children }: Props) {
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const item = (href: string, label: string, icon: React.ReactNode, exact = false) => {
    const on = exact ? path === href : path.startsWith(href);
    return (
      <Link href={href} aria-current={on ? 'page' : undefined} className="nav-item" style={{ background: on ? 'rgba(255,255,255,0.06)' : undefined, color: on ? 'var(--fg)' : 'var(--muted)' }}>
        {icon}{label}
      </Link>
    );
  };
  async function signOut() { await fetch('/api/auth/logout', { method: 'POST' }); router.push('/'); }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap' }}>
      <aside aria-label="Navigation" style={{ flex: '0 0 228px', minWidth: 0, borderRight: '1px solid var(--line)', background: '#0c0c0c', display: 'flex', flexDirection: 'column', padding: '14px 12px', gap: 18 }}>
        <div style={{ padding: '4px 8px' }}><Logo href="/app" /></div>
        <div style={{ padding: '10px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>NoteFlow Labs</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>NoteFlow Search · Production</span>
        </div>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {item('/app', 'Overview', <Ico d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 9h8V3h-8z" />, true)}
          {item('/app/guardrails', 'Guardrails', <Ico d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z" />)}
          {item('/app/settings', 'Settings', <Ico d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />)}
          {item('/app/connect', 'Connect', <Ico d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />)}
        </nav>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="mono" style={{ fontSize: 10.5, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ghost)', padding: '0 10px 6px' }}>Instrumented flags</span>
          {flags.map((f) => {
            const href = `/app/flags/${f.name}`;
            const on = path === href;
            return (
              <Link key={f.name} href={href} aria-current={on ? 'page' : undefined} className="nav-item" style={{ background: on ? 'rgba(255,255,255,0.06)' : undefined, color: on ? 'var(--fg)' : 'var(--muted)' }}>
                <span aria-label={f.health} title={`Health: ${f.health}`} style={{ width: 7, height: 7, borderRadius: '50%', background: healthColor(f.health), flex: 'none' }} />
                <span className="mono" style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
              </Link>
            );
          })}
        </div>
        <div style={{ marginTop: 'auto', position: 'relative' }}>
          {menu && (
            <div className="card" role="menu" style={{ position: 'absolute', bottom: 52, left: 0, right: 0, padding: 6, background: '#161616', zIndex: 20 }}>
              <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--faint)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
              <a role="menuitem" className="nav-item" href={flagsmith.url} target="_blank" rel="noreferrer" style={{ color: 'var(--fg2)' }}>Open Flagsmith <External /></a>
              <button role="menuitem" className="nav-item" onClick={signOut} style={{ width: '100%', border: 0, background: 'transparent', color: 'var(--fg2)', cursor: 'pointer', textAlign: 'left' }}>Sign out</button>
            </div>
          )}
          <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu" className="nav-item" style={{ width: '100%', border: '1px solid var(--line)', background: 'var(--surface)', cursor: 'pointer', padding: '8px 10px' }}>
            <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(163,230,53,0.15)', color: '#c5f57a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600, flex: 'none' }}>{user.initials}</span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0 }}>
              <span style={{ fontSize: 13, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }} data-private>{user.name}</span>
              <span style={{ fontSize: 11, color: 'var(--faint)' }}>Flagsmith account</span>
            </span>
          </button>
        </div>
      </aside>

      <div style={{ flex: '999 1 600px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header style={{ borderBottom: '1px solid var(--line)', padding: '0 20px', minHeight: 52, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <a className="pill pill-ok" href={flagsmith.url} target="_blank" rel="noreferrer" title="Open the Flagsmith dashboard"><span className="dot" />Self-hosted Flagsmith{flagsmith.host && <span className="mono" style={{ color: 'var(--faint)' }}>{flagsmith.host}</span>}<External /></a>
            <Link className="pill pill-ok" href="/app/connect#warehouse" title="Event pipeline status"><span className="dot" />Postgres warehouse</Link>
            <Link className="pill pill-ok" href="/app/connect#health" title="FlagLedger reports into Flagsmith Feature Health"><span className="dot" />Feature Health linked</Link>
            <Link className="pill" href="/app/connect#fallback" title="Test the offline fallback"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="2" aria-hidden><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z" /></svg>Fallback armed</Link>
          </div>
        </header>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}

function Ico({ d }: { d: string }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
}
