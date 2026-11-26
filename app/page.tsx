import Link from 'next/link';
import { Logo, Check, Arrow, Shield } from './icons';

const TICKER = [
  ['cost', 'user_0412 · ai_summary', '$0.0140', 'p'], ['$flag_exposure', 'user_1180', 'control', 'n'],
  ['upgrade', 'user_0733 · free→pro', '+$20.00', 'g'], ['cost', 'user_1544 · ai_summary', '$0.0162', 'p'],
  ['revenue', 'user_0081 · renewal', '+$20.00', 'g'], ['cost', 'user_0968 · control', '$0.0004', 'n'],
  ['$flag_exposure', 'user_1902', 'ai_summary', 'n'], ['cost', 'user_0207 · ai_summary', '$0.0131', 'p'],
] as const;
const tone = { p: 'var(--pink)', g: 'var(--lime)', n: 'var(--muted)' };

export default function Landing() {
  return (
    <div style={{ minHeight: '100vh', overflowX: 'hidden' }}>
      <header className="band" style={{ position: 'sticky', top: 0, zIndex: 5, borderBottom: '1px solid var(--line)', background: 'rgba(10,10,10,0.75)', backdropFilter: 'blur(10px)' }}>
        <nav className="wrap" aria-label="Main" style={{ minHeight: 64, display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
          <Logo />
          <div style={{ display: 'flex', gap: 22, fontSize: 14, flexWrap: 'wrap' }}>
            {[['#problem', 'Problem'], ['#estimate', 'Why not a spreadsheet'], ['#how', 'How it works'], ['#selfhost', 'Self-host'], ['#faq', 'FAQ']].map(([h, t]) => (
              <a key={h} href={h} style={{ color: 'var(--muted)' }}>{t}</a>
            ))}
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <Link href="/signin" className="btn btn-ghost btn-sm">Sign in</Link>
            <Link href="/signup" className="btn btn-lime btn-sm">Get started</Link>
          </div>
        </nav>
      </header>

      <section className="band" style={{ position: 'relative', paddingBlock: '88px 56px' }}>
        <div className="dots" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
        <div aria-hidden style={{ position: 'absolute', right: '-10%', top: '-20%', width: 720, height: 720, maxWidth: '100%', background: 'radial-gradient(circle, rgba(163,230,53,0.14), transparent 62%)', pointerEvents: 'none' }} />
        <div aria-hidden style={{ position: 'absolute', right: '20%', top: '30%', width: 520, height: 520, maxWidth: '100%', background: 'radial-gradient(circle, rgba(232,70,124,0.12), transparent 62%)', pointerEvents: 'none' }} />
        <div className="wrap" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 56, alignItems: 'center' }}>
          <div style={{ flex: '1 1 500px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 26 }}>
            <a href="#how" style={{ display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--fg)', border: '1px solid var(--line2)', background: 'rgba(255,255,255,0.03)', borderRadius: 999, padding: '5px 14px 5px 5px' }}>
              <span className="mono" style={{ fontSize: 11, fontWeight: 500, background: 'var(--lime)', color: '#0a0a0a', borderRadius: 999, padding: '3px 9px' }}>NEW</span>
              Cost-aware experiments for self-hosted Flagsmith <Arrow size={12} />
            </a>
            <h1 style={{ margin: 0, fontSize: 'clamp(44px, 6vw, 72px)', lineHeight: 0.98, letterSpacing: '-0.045em', fontWeight: 600, textWrap: 'balance' }}>
              Your A/B test winner might be <span className="shimmer">losing you money.</span>
            </h1>
            <p style={{ margin: 0, fontSize: 19, lineHeight: 1.55, color: 'var(--muted)', maxWidth: '33em' }}>
              Flagsmith tells you which variant converts. FlagLedger tells you which one pays for itself: net margin per flag variant and per user cohort, plus a fix you approve in one click.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <Link href="/signup" className="btn btn-lime">Start with your Flagsmith login <Arrow size={14} /></Link>
              <code className="mono" style={{ display: 'flex', alignItems: 'center', gap: 10, height: 44, padding: '0 16px', border: '1px solid var(--line2)', borderRadius: 10, fontSize: 14, color: 'var(--fg2)', background: 'rgba(20,20,20,0.8)' }}>
                <span style={{ color: 'var(--lime)' }}>$</span>docker compose up -d
              </code>
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 13, color: 'var(--faint)' }}>
              {['MIT licensed', 'No new SDK', 'Human approves every change'].map((t) => (
                <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Check /> {t}</span>
              ))}
            </div>
          </div>

          <div style={{ flex: '1 1 430px', minWidth: 0, position: 'relative' }}>
            <div className="card" style={{ overflow: 'hidden', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 40px 80px -30px rgba(0,0,0,0.8)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--line)', background: 'rgba(255,255,255,0.02)' }}>
                <span className="mono" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><span className="dot live" />search_bar_mode</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--faint)' }}>example · one week</span>
              </div>
              <div style={{ padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px dashed var(--line2)' }}>
                <div className="mono" style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--faint)' }}>What the experiment says</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1 }}>+71%</span>
                  <span style={{ fontSize: 14, color: 'var(--muted)' }}>upgrades on <span className="mono" style={{ color: 'var(--fg)' }}>ai_summary</span></span>
                  <span className="pill pill-ok" style={{ marginLeft: 'auto', color: 'var(--lime)' }}><Check /> 93% chance to win</span>
                </div>
              </div>
              <div className="mono" style={{ padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
                <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--faint)' }}>What the ledger says</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span style={{ color: 'var(--fg2)' }}>Extra upgrade revenue</span><span className="leader" /><span className="good">+$927</span></div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span style={{ color: 'var(--fg2)' }}>Extra LLM + compute</span><span className="leader" /><span className="bad">−$1,115</span></div>
                <div style={{ fontSize: 12, color: 'var(--faint)' }}>$0.014 per AI search · 35× the SQL search</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, background: 'var(--pink-tint)', border: '1px solid var(--pink-line)' }}>
                  <span style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}>Net margin / week</span>
                  <span className="bad" style={{ marginLeft: 'auto', fontSize: 26, fontWeight: 500 }}>−$188</span>
                </div>
              </div>
            </div>
            <div className="card mono" style={{ position: 'absolute', left: -20, bottom: -24, padding: '10px 14px', borderRadius: 12, fontSize: 12, display: 'flex', alignItems: 'center', gap: 10, background: '#141414', borderColor: 'var(--lime-line)' }}>
              <Shield /> Fix ready · <span className="good">+$445/wk</span>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Example event stream" style={{ borderBlock: '1px solid var(--line)', background: 'var(--sunk)', paddingBlock: 14 }}>
        <div className="tickmask">
          <div className="ticker mono" style={{ fontSize: 12 }}>
            {[...TICKER, ...TICKER].map(([name, who, val, k], i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '7px 12px', borderRadius: 999, border: '1px solid var(--line)', background: 'var(--surface)', whiteSpace: 'nowrap' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: tone[k] }} />
                <span style={{ color: 'var(--fg2)' }}>{name}</span><span style={{ color: 'var(--faint)' }}>{who}</span><span style={{ color: tone[k] }}>{val}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      <section id="problem" className="band" style={{ paddingBlock: 96 }}>
        <div className="wrap" style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 740 }}>
            <div className="eyebrow">The blind spot</div>
            <h2 className="h2">Experiments measure clicks. The bill arrives three weeks later.</h2>
            <p className="lead">Every new AI feature ships behind a flag. Flagsmith knows who saw which variant and whether they converted. Your LLM and cloud costs live somewhere else, as one unlabelled number on an invoice.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
            {[
              ['Cost and conversions never meet', 'Nobody can open a flag and see what it burns per hour, or whether its winning variant earns more than it costs.'],
              ['The winner can be a loss', 'Free users search the most and pay nothing. A variant that lifts upgrades by 71% can still lose money on their token bill.'],
              ['A kill switch throws away the gains', 'Turning the feature off for everyone loses the Pro users who renew because of it. The fix belongs to one cohort, not the whole flag.'],
            ].map(([t, d]) => (
              <div key={t} className="card" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t}</h3>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--muted)' }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band" style={{ paddingBlock: '0 96px' }}>
        <div className="wrap card" style={{ padding: 'clamp(20px, 4vw, 48px)', display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center' }}>
          <div style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="eyebrow">Example · NoteFlow search</div>
            <h2 className="h2" style={{ fontSize: 38 }}>Split the result by who pays.</h2>
            <p className="lead">FlagLedger breaks every variant down by the traits you already send to Flagsmith. Here the AI search pays for itself with Pro users and leaks money on the free plan.</p>
            <p className="mono" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.7, color: 'var(--faint)' }}>2,000 identities · 80% free · 20% pro<br />control $0.0004/search · ai_summary $0.014/search</p>
          </div>
          <div style={{ flex: '1 1 520px', minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div style={{ padding: 20, borderRadius: 14, background: 'var(--lime-tint)', border: '1px solid var(--lime-line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>plan = pro · ai_summary</span>
              <span className="mono good" style={{ fontSize: 34, fontWeight: 500 }}>+$223<span style={{ fontSize: 14, color: 'var(--muted)' }}>/wk</span></span>
            </div>
            <div style={{ padding: 20, borderRadius: 14, background: 'var(--pink-tint)', border: '1px solid var(--pink-line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>plan = free · ai_summary</span>
              <span className="mono bad" style={{ fontSize: 34, fontWeight: 500 }}>−$410<span style={{ fontSize: 14, color: 'var(--muted)' }}>/wk</span></span>
            </div>
          </div>
        </div>
      </section>

      <section id="estimate" className="band" style={{ paddingBlock: 96, borderTop: '1px solid var(--line)' }}>
        <div className="wrap" style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 780 }}>
            <div className="eyebrow">Estimate vs actual</div>
            <h2 className="h2">Everyone estimates. FlagLedger checks the estimate against what users actually did.</h2>
            <p className="lead">Every launch has a cost spreadsheet: price per call × calls per user. The price is easy to look up. The usage is a guess, and the better the feature works, the more people use it, so the better the A/B result, the more wrong the estimate.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            {([
              ['The launch spreadsheet', false, ['Written once, three weeks before launch', 'One average user', 'Guessed calls per user × list price', 'Lives in a doc nobody opens on ship day']],
              ['FlagLedger', true, ['Updates with every session Flagsmith records', 'Split by plan, the cohort that pays or doesn’t', 'Measured usage, priced from real Claude token bills', 'Next to Flagsmith’s verdict, with a fix to approve']],
            ] as const).map(([t, on, rows]) => (
              <div key={t} className="card" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 14, ...(on ? { borderColor: 'var(--lime-line)', background: 'var(--lime-tint)' } : {}) }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t}</h3>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {rows.map((r) => (
                    <li key={r} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 15, lineHeight: 1.5, color: on ? 'var(--fg2)' : 'var(--muted)' }}>
                      <span aria-hidden className="mono" style={{ color: on ? 'var(--lime)' : 'var(--faint)' }}>{on ? '✓' : '–'}</span>{r}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 'clamp(18px, 3vw, 28px)', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Price check: the cost per AI search, measured</h3>
              <span className="mono" style={{ fontSize: 12.5, color: 'var(--faint)' }}>12 real searches through Claude · priced from the token usage it reports</span>
            </div>
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              {([
                ['Spreadsheet said', '$0.0140', 'a guess', 'var(--faint)', true],
                ['Measured · Claude Opus 5.5', '$0.0127', '~1,540 tokens in · ~330 out', 'var(--pink)', false],
                ['Same searches · Claude Haiku 5.5', '$0.00036', '35× cheaper · the next variant to test', 'var(--lime)', false],
              ] as const).map(([k, v, sub, c, strike]) => (
                <div key={k} style={{ padding: '14px 16px', borderRadius: 12, border: '1px solid var(--line2)', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)', fontFamily: 'var(--font-sans)' }}>{k}</span>
                  <span style={{ fontSize: 28, fontWeight: 500, color: c, textDecoration: strike ? 'line-through' : undefined }}>{v}</span>
                  <span style={{ fontSize: 12, color: 'var(--faint)' }}>{sub}</span>
                </div>
              ))}
            </div>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--muted)', maxWidth: '62em' }}>
              The price was close. The loss came from usage: free users run about 45 AI searches a week and pay nothing. The spreadsheet’s average hid it; the per-cohort ledger shows it on the screen where you decide to ship.
            </p>
          </div>
        </div>
      </section>

      <section id="how" className="band" style={{ paddingBlock: 96, borderTop: '1px solid var(--line)' }}>
        <div className="wrap" style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}>
            <div className="eyebrow">How it works</div>
            <h2 className="h2">Flagsmith picks the winner. FlagLedger checks the bill. You approve the fix.</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            <Step n="Step 1" title="Send cost as a Flagsmith event" text="One extra call after each paid request, through the same SDK and pipeline as your exposures and conversions.">
              <pre className="code mono">{`// after the LLM call
flagsmith.trackEvent('cost', {
  identifier: user.id,
  value: usage.costUsd,
  metadata: { feature, variant, plan },
})`}</pre>
            </Step>
            <Step n="Step 2" title="See net margin per cohort" text="Exposures, conversions and cost are joined by identity and trait, so you see which variant and which cohort earn or burn.">
              <div className="code mono" style={{ whiteSpace: 'normal', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>pro · ai_summary</span><span className="good">+$223</span></div>
                <div style={{ height: 8, borderRadius: 4, background: '#1a1a1a' }}><div style={{ width: '54%', height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, #6fb000, #a3e635)' }} /></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>free · ai_summary</span><span className="bad">−$410</span></div>
                <div style={{ height: 8, borderRadius: 4, background: '#1a1a1a' }}><div style={{ width: '100%', height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, #e8467c, #ff6b98)' }} /></div>
              </div>
            </Step>
            <Step n="Step 3" title="Approve a segment override" text="FlagLedger drafts the rule. You approve it with your own Flagsmith account, so the audit log shows who changed what." accent>
              <pre className="code mono">{`+ segment  free_tier_cost_guardrail
    plan EQUAL "free"
+ override search_bar_mode
    {"mode":"ai_summary","daily_quota":2}`}</pre>
            </Step>
          </div>
        </div>
      </section>

      <section id="selfhost" className="band" style={{ paddingBlock: 96, borderTop: '1px solid var(--line)', position: 'relative' }}>
        <div className="dots" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
        <div className="wrap" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center' }}>
          <div style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="eyebrow">Self-host</div>
            <h2 className="h2" style={{ fontSize: 38 }}>Running next to Flagsmith in minutes.</h2>
            <p className="lead">One Compose file starts Flagsmith, its task processor, Postgres and FlagLedger. A one-shot setup creates the project, flag, metrics, warehouse connection and experiment for you. No ClickHouse, no Kafka.</p>
          </div>
          <div className="card" style={{ flex: '1 1 520px', minWidth: 0, overflow: 'hidden', background: '#0c0c0c' }}>
            <pre className="mono" style={{ padding: 20, fontSize: 13.5, lineHeight: 1.85, color: 'var(--fg2)', overflowX: 'auto' }}>{`$ git clone <this repo> && cd flagledger
$ cp .env.example .env    # set secrets
$ docker compose up -d
  flagsmith          healthy   :8000
  flagledger-init    done      experiment running
  flagledger         ready     :3000`}</pre>
          </div>
        </div>
      </section>

      <section id="faq" className="band" style={{ paddingBlock: 96, borderTop: '1px solid var(--line)' }}>
        <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 48 }}>
          <div style={{ flex: '1 1 280px' }}><div className="eyebrow">FAQ</div><h2 className="h2" style={{ fontSize: 38, marginTop: 16 }}>Questions</h2></div>
          <div style={{ flex: '2 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ['Do I need Flagsmith Cloud?', 'No. FlagLedger is built for open-source, self-hosted Flagsmith with Experimentation enabled. Events stay in Flagsmith’s own Postgres.'],
              ['Where do cost numbers come from?', 'Your app sends them as a `cost` event after each paid call, using the token usage and your price table. The NoteFlow example uses simulated traffic, but its price per AI search is measured: FlagLedger runs the real feature through Claude and prices each call from the token bill ($0.0127 on Opus 5.5, $0.00036 on Haiku 5.5).'],
              ['Will it change my flags without asking?', 'Never. FlagLedger only drafts the override. Nothing is written to Flagsmith until a signed-in person approves it, using their own account.'],
              ['Does it work with any flag?', 'Any multivariate flag whose events carry the feature, variant and plan in metadata. NoteFlow search is the sample.'],
            ].map(([q, a], i) => (
              <details key={q} open={i === 0} className="card" style={{ padding: '18px 20px' }}>
                <summary style={{ fontSize: 16, fontWeight: 500 }}>{q}</summary>
                <p style={{ margin: '10px 0 0', fontSize: 15, lineHeight: 1.6, color: 'var(--muted)' }}>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="band" style={{ paddingBlock: '24px 96px' }}>
        <div className="wrap card" style={{ position: 'relative', overflow: 'hidden', padding: 'clamp(28px, 6vw, 72px)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 24, borderColor: 'rgba(163,230,53,0.22)' }}>
          <div className="dots" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
          <h2 style={{ position: 'relative', margin: 0, fontSize: 'clamp(34px, 5vw, 52px)', lineHeight: 1.02, letterSpacing: '-0.04em', fontWeight: 600, maxWidth: '15em', textWrap: 'balance' }}>Before you ship the winner, check the bill.</h2>
          <div style={{ position: 'relative', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href="/signup" className="btn btn-lime">Get started</Link>
            <Link href="/signin" className="btn btn-ghost">Sign in</Link>
          </div>
        </div>
      </section>
      <footer className="band" style={{ paddingBlock: 28, borderTop: '1px solid var(--line)' }}>
        <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', fontSize: 13, color: 'var(--faint)' }}>
          <span>© 2026 FlagLedger · MIT licensed</span><span>Built on open-source Flagsmith · runs in your infrastructure</span>
        </div>
      </footer>
    </div>
  );
}

function Step({ n, title, text, accent, children }: { n: string; title: string; text: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14, borderColor: accent ? 'rgba(163,230,53,0.25)' : undefined }}>
      <span className="mono" style={{ alignSelf: 'flex-start', fontSize: 12, borderRadius: 999, padding: '3px 10px', ...(accent ? { background: 'var(--lime)', color: '#0a0a0a' } : { color: 'var(--lime)', border: '1px solid var(--lime-line)' }) }}>{n}</span>
      <h3 style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>{title}</h3>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--muted)' }}>{text}</p>
      {children}
    </div>
  );
}
