# FlagLedger

**Every flag variant has a price. FlagLedger shows you the margin.**

Flagsmith Experimentation tells you which variant *converts*. FlagLedger tells you which variant *makes money*. It's a self-hosted add-on for open-source Flagsmith that:

- joins Flagsmith exposures, conversions and per-request **cost** events into **net margin per variant and per trait cohort**
- reports a flag's margin health back into **Flagsmith Feature Health**
- drafts a **segment override** for a leaking cohort, which you approve with your own Flagsmith account
- explains the result with a **Claude analyst** that sits behind its own Flagsmith flag and tracks its own token cost

Built for *Toggle Wars*, Track 03: Build on Open Source Flagsmith.

**Live:** [flagledger-production.up.railway.app](https://flagledger-production.up.railway.app), running on Railway next to self-hosted Flagsmith 2.295.2 ([dashboard](https://flagsmith-production-bd458c50.up.railway.app)). The numbers below are from that deployment.

![FlagLedger flag view](docs/cockpit.png)

## The problem in one example

NoteFlow tests an AI-summarised search (`ai_summary`, $0.014 per search) against plain SQL search (`control`, $0.0004) behind the multivariate flag `search_bar_mode`.

| | Flagsmith's experiment | FlagLedger |
|---|---|---|
| Upgrades | **+77%, 98% chance to win**, so "ship it" | |
| Shipped to everyone | | **−$237 / week** |
| Pro cohort | | +$252 / week |
| Free cohort | | **−$489 / week** (heavy searchers who pay $0) |
| Approved fix: free users capped at 2 AI searches a day | | projected **+$419 / week**, measured **+$464 / week** a week later |

A global kill switch would throw away the Pro gains. The fix is surgical: one Flagsmith segment override for `plan = free`, placed above the experiment.

A second flag, `doc_autotag` (AI tagging at $0.0012 a call), is the counter-example: it pays for itself in every cohort (+$645/week) and stays Healthy.

*All numbers are computed live from events in Flagsmith's own Postgres. In the demo they come from a seeded traffic model ([`lib/scenario.ts`](lib/scenario.ts), inputs listed there); nothing on screen is hardcoded.*

## Quick start

Requirements: Docker with Compose v2 and about 4 GB of memory for Docker.

```bash
git clone <this repo> flagledger && cd flagledger
cp .env.example .env          # replace every "change-me"; optionally add ANTHROPIC_API_KEY
docker compose up -d --build
open http://localhost:3000     # sign in with ADMIN_EMAIL / ADMIN_PASSWORD from .env
```

On first boot the `flagledger` container runs [`scripts/bootstrap.ts`](scripts/bootstrap.ts) (idempotent, Flagsmith's public API only, about a minute):

1. Waits for Flagsmith, then creates the superuser (or logs in).
2. Creates the organisation **NoteFlow Labs**, project **NoteFlow Search** and environment **Production**.
3. Connects the warehouse to Flagsmith's own Postgres: `{"warehouse_type":"postgres","config":{"source":"flagsmith_database"}}` → `connected`.
4. Creates a server-side SDK key and three metrics (`upgrade`, `revenue`, `cost`).
5. Creates the multivariate flags `search_bar_mode` and `doc_autotag`, each with a **running experiment**, plus `editor_v2` (not instrumented) and `ai_analyst` (FlagLedger's own switch).
6. Registers FlagLedger as a **Feature Health** webhook provider.
7. Creates the 2,000 demo identities in a fixed order, so Flagsmith's variant bucketing is the same on every fresh install.

## The product

| Screen | What it does |
|---|---|
| **Overview** | Every flag in the Flagsmith project: net margin per week, burn rate against the budget cap, health, live guardrails. Flags without cost events get an "Instrument" link. FlagLedger's own `ai_analyst` shows its spend. |
| **Flag page** | Flagsmith's verdict next to the true margin; a **Price check** that measures the AI feature's real cost per call with Claude; a revenue-vs-cost chart; net margin per trait cohort; Flagsmith's rule order; the circuit breaker with three tabs: **Fix** (approve or revert), **Why this fix?** (break-even math step by step), **AI analyst** (Claude's write-up and a team update to paste). |
| **Guardrails** | Live overrides with Revert, and the full approve/revert history with who did it and the projected impact. |
| **Settings** | Budget cap and health reporting per flag; the AI analyst switch (it toggles the real `ai_analyst` flag in Flagsmith); sandbox reset. |
| **Connect** | Live status of the Flagsmith API, the event warehouse and Feature Health; a **Test fallback** button; copy-paste instrumentation code. |

### Demo flow

1. Open `search_bar_mode`. Click **Stream 2,000 live sessions**: each session is a real `getExperimentFlag()` call with `plan` and `region` traits, followed by `cost`, `upgrade` and `revenue` events.
2. Flagsmith's verdict says the AI variant wins. FlagLedger shows a net loss; the flag turns **Unhealthy** and FlagLedger reports that to Flagsmith Feature Health.
3. **Measure with real Claude calls** (Price check). Twelve real searches go through Claude Opus 5.5 and Haiku 5.5. The planning sheet said $0.014 a search; Claude's token bill says $0.0127, so the loss is real (−$80/wk, free users −$316/wk), and the ledger re-prices every recorded session at the measured rate. The same searches on Haiku cost $0.00036, 35× cheaper: a projection to test as the next variant.
4. Open **Why this fix?** for the math, and **AI analyst** for the plain-English version.
5. **Approve and apply to Flagsmith.** FlagLedger creates the segment, the override and the priority change, all with *your* token.
6. **Stream again.** Free users get `{"mode":"ai_summary","daily_quota":2}`, Pro users stay in the experiment, net margin flips positive and the flag reports **Healthy**.
7. **Verify in Flagsmith ↗**, **Revert** from Guardrails, **Reset sandbox** to start over.

## How Flagsmith is used (the "delete Flagsmith" test)

Without Flagsmith nothing works. Every part is a Flagsmith feature doing real work:

| Flagsmith feature | Used for |
|---|---|
| **Self-hosted open-source Flagsmith** (official images, `EXPERIMENTATION_ENABLED`) | The whole stack: 4 Flagsmith containers + FlagLedger. No ClickHouse, no Kafka. |
| **Node SDK** `@flagsmith/nodejs` 9.5, remote evaluation, identities + traits | `getExperimentFlag(flag, id, {plan, region})`, sticky deterministic bucketing |
| **SDK events** (`enableEvents`, `trackEvent`) | `$flag_exposure` (automatic) plus `cost`, `upgrade`, `revenue` with `metadata.{feature, variant, plan, seq}` |
| **Experimentation + Postgres warehouse** | Events land in Flagsmith's `experimentation_sdkexperimentationevent` table; FlagLedger's margin SQL runs on that same table |
| **Experiment results API** (Bayesian) | "Flagsmith verdict": lift and chance to win |
| **Multivariate remote config** | JSON variant values, so the fix can be a *quota*, not just on/off |
| **Segments, segment overrides, priorities** (Admin API) | The circuit breaker, and Revert |
| **Feature Health** (Webhook provider) | FlagLedger reports UNHEALTHY / HEALTHY with the reason and a link back; Flagsmith tags the flag Unhealthy |
| **Standard flags + remote config** | `ai_analyst` gates FlagLedger's own Claude feature, and its *value* picks the Claude model (`claude-opus-5-5` / `claude-sonnet-5-5`): change it in Flagsmith, no redeploy. Settings toggles it through the Admin API |
| **Environment webhooks** (signed, HMAC-SHA256) | Flagsmith tells FlagLedger about every flag change made anywhere. **Guardrails → Changes made in Flagsmith** lists them, and the flag page raises a *drift* alert when someone edits an approved guardrail by hand |
| **Flag discovery** (features, feature states, experiments API) | Any flag that sends `cost` events gets a ledger; its variants, control value and experiment are read from Flagsmith |
| **Users and auth** (`/auth/login`, `/auth/users`) | FlagLedger sign-in *is* Flagsmith sign-in; the approver's token makes every change |
| **Audit log** | "Applied by …" and the audit id shown next to each guardrail |
| **`defaultFlagHandler`** | Offline fallback to each flag's cheap control value; provable with **Test fallback** |

### Things we learned about Flagsmith (and handled)

- **A running experiment is a hidden segment override.** Flagsmith adds a system segment `experiment-<id>-rollout` at priority 0, so a new override does nothing until it's moved above it (`feature-segments/update-priorities/`).
- **Overrides on multivariate flags inherit the 50/50 split.** To force the value for the whole segment, the variant is set to 0%.
- **`$` event names are reserved** (only `$flag_exposure`), so cost is tracked as `cost`.
- **Result refreshes are rate-limited** to about one every 5 minutes. FlagLedger queues one retry when Flagsmith says when to come back.
- **Feature Health webhooks** need both `text_blocks` and `url_blocks` in `reason`, even if one is empty.
- **Environment webhooks refuse private addresses** (SSRF guard) unless the host is in `SSRF_ALLOWED_HOSTS`, and Django's URL validator needs a dotted host. The compose file gives FlagLedger the alias `flagledger.internal` and allows only that host. Webhooks fire when a feature state change goes live (toggles, values, override edits); creating or deleting a segment override doesn't fire one, which is fine because FlagLedger makes those itself.
- On 2.295.2, a partial PATCH to `mv-options` returns 500, the environment `featurestates` list omits segment overrides, and the open-source audit API returns no rows. Each is worked around and marked `shortcut:` in the code.

## The price check: Claude as the thing being measured

`lib/probe.ts` runs the flag's real AI feature on 12 sample inputs from a bundled NoteFlow workspace (`lib/workspace.ts`): search summaries over the top matching notes, or tag suggestions for a note. It calls the model the feature ships on (Opus 5.5 for search, Sonnet 5.5 for tags) and Haiku 5.5, exactly as production would, with default thinking and effort, and prices each call from the `usage` Claude returns at list prices.

| Feature | Plan assumed | Measured (ships on) | Haiku 5.5, same inputs |
|---|---|---|---|
| `search_bar_mode` | $0.0140 / search | $0.0127 (Opus 5.5, ~1,540 in / ~330 out) | $0.00036 |
| `doc_autotag` | $0.0012 / run | $0.0012 (Sonnet 5.5) | $0.00007 |

- The mean becomes the flag's **rate card**. Cost events carry `units` and `paid_units`, so the ledger re-prices recorded history at the measured rate instead of trusting the guess, and new traffic is recorded at it.
- The cheaper model is shown as a projection ("if the lift holds") with the two answers side by side. It's a candidate for the next Flagsmith variant, not a fix, because quality can change the lift.
- A run costs about $0.20; every call is a Flagsmith `cost` event (`feature: cost_probe`) and counts in the Overview spend.

## The AI analyst

`lib/analyst.ts` sends **pre-formatted facts** from the ledger (never raw data to compute from) to Claude Opus 5.5, with structured output (`headline`, `situation`, `cohorts`, `recommendation`, `why`, `risks`, `confidence`, `team_update`), adaptive thinking and server-side refusal fallbacks.

- **It explains; it never decides.** Every number comes from the ledger math, which the **Why this fix?** tab shows without any AI. Claude can't write to Flagsmith.
- **It's behind a Flagsmith flag** (`ai_analyst`), so it can be switched off in Flagsmith.
- **It pays its own way in public.** Each call's token cost is sent to Flagsmith as a `cost` event (`feature: ai_analyst`) and appears on the Overview.
- Results are cached per set of numbers, so re-opening the tab is free.

Set `ANTHROPIC_API_KEY` in `.env` to enable it. Without a key, the tab says so and everything else works.

## Instrument your own app

Use the Flagsmith SDK you already have, with events on. After each paid call send one `cost` event:

```ts
const flag = await flagsmith.getExperimentFlag('search_bar_mode', user.id, { plan: user.plan });
const value = JSON.parse(flag.value);
const variant = value.mode === 'sql' ? 'control' : value.daily_quota ? 'guardrail' : 'ai_summary';
// ... run the search / LLM call ...
flagsmith.trackEvent('cost', {
  identifier: user.id,
  value: usage.costUsd,
  metadata: { feature: 'search_bar_mode', variant, plan: user.plan, units: 1, paid_units: 1 },
});
```

Revenue events use the same metadata. The **Connect** page has the full snippet.

**That's all the setup.** FlagLedger discovers any flag that sends `cost` events and reads everything else from Flagsmith and the events (`lib/flags.ts`):

| What | Where it comes from |
|---|---|
| Flag name, control value, variants | the Flagsmith feature and its environment value |
| Flagsmith verdict | the flag's experiment, if it has one |
| Cohorts | the `plan` values in the events, any values (`free`/`pro`, `starter`/`business`, …) |
| Users per cohort | distinct identities seen per plan |
| Price per call | the events: control cost per unit, and the variant's cost per `paid_units` |
| Revenue | `revenue` events (no fixed subscription price) |
| Quota assumption | a per-flag setting (default: a quota keeps 95% of the lift) |

The fix targets whichever cohort loses money. **Pin to control** works for any flag; the **daily quota** fix needs the app to read `daily_quota` from the flag value, as NoteFlow does. NoteFlow's two flags are only the sample data: they add a traffic simulator, a price check and a sandbox reset, and real flags never get a reset button.

**See it on a second app.** `scripts/example-app.ts` is "Loginly", an unrelated app that sends sign-in codes by email (control) or SMS. It creates `login_code_channel` in Flagsmith and plays a week of 2,000 sign-ups through the SDK:

```bash
docker compose exec flagledger node scripts/example-app.ts
```

The flag appears in FlagLedger on its own: on the deployed instance SMS earns **+$277/wk** overall, but `plan = starter` loses **−$296/wk** while `business` earns **+$573/wk**, so FlagLedger recommends pinning starter users to email (segment `cost_guardrail_plan_starter`).

## Architecture

```
browser ─▶ flagledger (Next.js 15, :3000)
             ├─ /api/auth/*         ─▶ Flagsmith /auth/login, /auth/users  (token in an httpOnly cookie)
             ├─ /api/simulate       ─▶ @flagsmith/nodejs getExperimentFlag + trackEvent ─▶ Flagsmith /api/v1/events/
             ├─ /api/ledger         ─▶ SQL on Flagsmith's events table + /experiments/{id}/results/ + Feature Health sync
             ├─ /api/guardrail      ─▶ Admin API: segments, create-segment-override, update-priorities (and revert)
             ├─ /api/analyst        ─▶ Claude (behind the ai_analyst flag) ─▶ its cost back to Flagsmith as an event
             └─ /api/settings|reset|test-user|fallback-test
flagsmith (API + dashboard :8000) ── task processor ── postgres 15  (FlagLedger's own tables live in schema `flagledger`)
```

| Path | What it is |
|---|---|
| `lib/ledger.ts` | Margin SQL and the pure margin math, including the reasoning (`computeLedger`) |
| `lib/guardrail.ts` | The Admin API calls of the circuit breaker and revert |
| `lib/health.ts` | Health rules and the Feature Health webhook |
| `lib/analyst.ts` | Claude analyst: facts, structured output, cost tracking |
| `lib/scenario.ts` | Flag models (prices, traffic) and the seeded simulator |
| `lib/store.ts` | FlagLedger's schema: settings, guardrail history, health state, analyses |
| `scripts/bootstrap.ts` | Idempotent Flagsmith setup |
| `scripts/selfcheck.ts` | Assert-based checks for the money math and health rules (`node scripts/selfcheck.ts`) |
| `scripts/seed-sweep.ts` | How the demo seeds were chosen (see Decision.md) |
| `Decision.md` | Every design decision and why |

## Deploy on Railway

Four services in one Railway project. FlagLedger builds from this repo's `Dockerfile` (`railway.json`); the others use official images.

| Service | Source | Start command | Public domain |
|---|---|---|---|
| **Postgres** | Railway Postgres | – | no |
| **flagsmith** | image `docker.flagsmith.com/flagsmith/flagsmith:latest` | default (`migrate-and-serve`), port 8000 | yes |
| **flagsmith-task-processor** | same image | `run-task-processor` | no |
| **flagledger** | this repo (`railway up`) | default, port 3000 | yes |

```bash
# flagsmith AND flagsmith-task-processor
DATABASE_URL=${{Postgres.DATABASE_URL}}
DJANGO_SECRET_KEY=<random>          WAREHOUSE_CREDENTIALS_SECRET=<random>
EXPERIMENTATION_ENABLED=true        USE_POSTGRES_FOR_ANALYTICS=true
TASK_RUN_METHOD=TASK_PROCESSOR      ENVIRONMENT=production
DJANGO_ALLOWED_HOSTS=*              FLAGSMITH_DOMAIN=<flagsmith-domain>
CSRF_TRUSTED_ORIGINS=https://<flagsmith-domain>
PORT=8000

# flagledger
DATABASE_URL=${{Postgres.DATABASE_URL}}
FLAGSMITH_INTERNAL_API_URL=https://<flagsmith-domain>
FLAGSMITH_DASHBOARD_URL=https://<flagsmith-domain>
FLAGLEDGER_PUBLIC_URL=https://<flagledger-domain>
FLAGLEDGER_INTERNAL_URL=https://<flagledger-domain>   # where Flagsmith's webhook calls FlagLedger (public, so no SSRF exemption)
ADMIN_EMAIL=<you>                   ADMIN_PASSWORD=<strong password>
DEMO_RESET_TOKEN=<random>           INSECURE_COOKIES=false
ANTHROPIC_API_KEY=<optional>        PORT=3000
```

FlagLedger reaches Flagsmith through its public HTTPS domain (Flagsmith's server listens on IPv4 only, and Railway's private network may be IPv6-only).

## Deploy on a single VPS with HTTPS

Point two DNS records at the server (e.g. `flagledger.example.com`, `flagsmith.example.com`), then:

```bash
cp .env.example .env   # secrets, FLAGLEDGER_HOST, FLAGSMITH_HOST, DEMO_RESET_TOKEN
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Caddy gets TLS certificates automatically. Only ports 80/443 are exposed, cookies are `Secure`, and **Reset sandbox** requires `DEMO_RESET_TOKEN`. No URL is hardcoded.

## Local development

```bash
docker compose up -d postgres migrate-db flagsmith flagsmith-task-processor
npm install
npm run bootstrap                      # writes .flagledger/state.json
set -a; . ./.env; set +a; npm run dev  # http://localhost:3000
node scripts/selfcheck.ts
```

## Limits (honest list)

- NoteFlow's traffic is simulated; the price per AI call is measured with real Claude calls (12 samples). Any other flag uses its app's real events, as `scripts/example-app.ts` shows.
- The price check uses a small bundled workspace and keyword retrieval, not your production prompts; point `lib/probe.ts` at your own feature to measure it.
- The quota projection assumes a capped variant keeps 95% of the upgrade lift (a per-flag setting, shown in the Why tab). The *measured* result appears after the next week of traffic.
- FlagLedger reads Flagsmith's Postgres with the owner role. Use a read-only role in production.
- The cohort trait is `plan` (any values); other traits such as `region` are the obvious next step.
- One treatment per flag: with several variants, the one with the most cost events is used. Users per cohort are the identities seen in events, so numbers move while a week's traffic is still arriving.
- Event delivery is at-least-once; the demo doesn't deduplicate retries.

MIT licensed.
