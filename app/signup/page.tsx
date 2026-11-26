import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { config } from '@/lib/config';
import { AuthForm } from '../AuthForm';
import { AuthShell } from '../AuthShell';

export const dynamic = 'force-dynamic';

const STEPS = [
  ['Join your team’s workspace', 'Your Flagsmith admin adds you to the organisation. Projects, flags and experiments show up automatically.'],
  ['Stream a week of traffic', 'Real SDK calls evaluate the flag and send exposure, cost and revenue events to Flagsmith.'],
  ['Read the margin, approve the fix', 'Net profit per variant and cohort, with a segment override you approve yourself.'],
];

export default async function SignUp() {
  if (await getSession()) redirect('/app');
  return (
    <AuthShell host={config.publicFlagsmithHost} aside={
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <h2 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.02em', fontWeight: 600 }}>What happens next</h2>
        <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 24 }}>
          {STEPS.map(([t, d], i) => (
            <li key={t} style={{ display: 'flex', gap: 16 }}>
              <span className="mono" style={{ flex: 'none', width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>{i + 1}</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span style={{ fontWeight: 500 }}>{t}</span><span style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>{d}</span></div>
            </li>
          ))}
        </ol>
      </div>
    }>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
