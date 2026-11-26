import { Logo } from './icons';

export function AuthShell({ children, host, aside }: { children: React.ReactNode; host: string | null; aside: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap' }}>
      <main style={{ flex: '1 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', paddingInline: 'max(16px, 5vw)', paddingBlock: 32 }}>
        <Logo />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18, paddingBlock: 40 }}>
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)', border: '1px solid var(--line)', background: 'var(--surface)', borderRadius: 8, padding: '10px 12px', maxWidth: 400 }}>
            <span className="dot" /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{host ? `Self-hosted Flagsmith · ${host}` : 'Self-hosted Flagsmith'} · connected</span>
          </div>
          {children}
        </div>
        <p className="mono" style={{ margin: 0, fontSize: 12, color: 'var(--ghost)' }}>Your Flagsmith token stays in an httpOnly cookie on this server.</p>
      </main>
      <aside style={{ flex: '1 1 480px', minWidth: 0, borderLeft: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingInline: 'max(16px, 5vw)', paddingBlock: 48,
        background: 'radial-gradient(circle at 70% 25%, rgba(163,230,53,0.13), transparent 50%), radial-gradient(circle at 15% 90%, rgba(232,70,124,0.11), transparent 45%), radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px) 0 0/22px 22px, #0d0d0d' }}>
        <div style={{ width: '100%', maxWidth: 440 }}>{aside}</div>
      </aside>
    </div>
  );
}
