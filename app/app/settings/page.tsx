import { analystConfigured, analystFlag } from '@/lib/analyst';
import { spendFor } from '@/lib/ledger';
import { listFlagNames } from '@/lib/flags';
import { FLAG_MODELS } from '@/lib/scenario';
import { getSettings } from '@/lib/store';
import { usd } from '../../format';
import { Time } from '../Time';
import { AnalystToggle, FlagSettingsForm, ResetAll } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FlagLedger · Settings' };

export default async function Settings() {
  const [settings, analyst, spend] = await Promise.all([
    listFlagNames().then((names) => Promise.all(names.map(async (name) => ({ model: { name, title: FLAG_MODELS[name]?.title ?? name, sample: !!FLAG_MODELS[name] }, s: await getSettings(name) })))),
    analystFlag(),
    spendFor('ai_analyst').catch(() => ({ calls: 0, total: 0, last: null })),
  ]);
  return (
    <main className="page" style={{ maxWidth: 980 }}>
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Budgets and alerts per flag, the AI analyst, and the sandbox.</p>
      </div>

      <section className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }} aria-labelledby="budgets">
        <div>
          <h2 id="budgets" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Budget caps and health alerts</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>A flag is marked <strong>Unhealthy</strong> in Flagsmith when it loses money at full rollout or its burn rate passes the cap. FlagLedger reports it through Flagsmith’s Feature Health API: Flagsmith records a health event and tags the flag Unhealthy until FlagLedger reports it healthy again.</p>
        </div>
        {settings.map(({ model, s }) => (
          <FlagSettingsForm key={model.name} flag={model.name} title={model.title} budget={s.budgetPerHour} alerts={s.healthAlerts} keeps={s.quotaKeeps} sample={model.sample} updated={s.updatedBy ? <>Updated by {s.updatedBy} · <Time iso={s.updatedAt} /></> : 'Default'} />
        ))}
      </section>

      <section id="analyst" className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }} aria-labelledby="analyst-title">
        <div>
          <h2 id="analyst-title" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>AI analyst</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>Claude explains a flag’s economics and drafts a team update. It never changes flags. The switch below is the <span className="mono">ai_analyst</span> flag in Flagsmith, so turning it off there turns it off here.</p>
        </div>
        <AnalystToggle enabled={analyst.enabled} />
        <dl className="mono" style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', fontSize: 12.5 }}>
          <dt className="muted">API key</dt><dd style={{ margin: 0 }}>{analystConfigured() ? <span className="good">configured</span> : <span className="bad">missing: set ANTHROPIC_API_KEY</span>}</dd>
          <dt className="muted">Model</dt><dd style={{ margin: 0 }}>{analyst.model} <span className="muted">· the ai_analyst flag’s value in Flagsmith (remote config): change it there to switch models, no redeploy</span></dd>
          <dt className="muted">Spend so far</dt><dd style={{ margin: 0 }}>{usd(spend.total)} over {spend.calls} call{spend.calls === 1 ? '' : 's'} · tracked as Flagsmith cost events{spend.last ? <> · last <Time iso={spend.last} /></> : ''}</dd>
        </dl>
      </section>

      <section className="card" style={{ borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, borderColor: 'var(--pink-line)' }} aria-labelledby="danger">
        <div>
          <h2 id="danger" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Sandbox</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>Removes every guardrail from Flagsmith, deletes this environment’s simulated events, and clears FlagLedger’s history. Experiments and identities stay.</p>
        </div>
        <ResetAll needsToken={!!process.env.DEMO_RESET_TOKEN} />
      </section>
    </main>
  );
}
