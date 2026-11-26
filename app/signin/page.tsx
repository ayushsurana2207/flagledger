import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { config } from '@/lib/config';
import { AuthForm } from '../AuthForm';
import { AuthShell } from '../AuthShell';

export const dynamic = 'force-dynamic';

export default async function SignIn() {
  if (await getSession()) redirect('/app');
  return (
    <AuthShell host={config.publicFlagsmithHost} aside={
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <p style={{ margin: 0, fontSize: 26, lineHeight: 1.3, letterSpacing: '-0.02em', fontWeight: 500, textWrap: 'balance' }}>Every flag variant has a price. FlagLedger shows you the margin.</p>
        <div className="card mono" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--faint)', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }}><span>search_bar_mode · example week</span><span>net</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><span>ai_summary · pro</span><span className="leader" /><span className="good">+$223</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><span>ai_summary · free</span><span className="leader" /><span className="bad">−$410</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><span>with guardrail</span><span className="leader" /><span className="good">+$445</span></div>
        </div>
      </div>
    }>
      <AuthForm mode="signin" />
    </AuthShell>
  );
}
