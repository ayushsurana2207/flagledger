# FlagLedger — End-to-End Solution

> Every flag variant has a price. FlagLedger shows you the margin.

Track 03 (Build on Open Source Flagsmith) of *Toggle Wars*, Nov 26–29 2026. Built on Flagsmith's own docs, Swagger spec and source repos, as of 2026-11-23. Items marked **[VERIFY D1]** have to be checked against a running instance on Day 1.

---

## 1. One-paragraph pitch

Flagsmith Experimentation tells you which variant **converts** better. It does not tell you which variant **makes money**. FlagLedger is a self-hosted add-on for Flagsmith. It sends **cost events** (LLM tokens, vector queries, third-party API calls) through the *same* Flagsmith SDK and ingestion pipeline as exposures and conversions. Everything lands in Flagsmith's own `flagsmith_exp.events` table in ClickHouse. FlagLedger then shows **net margin per variant and per trait cohort**, flags the cohort that is losing money, and with one human approval writes the fix back into Flagsmith as a segment override.

## 2. What the research changed in the original idea

| Original assumption | What's actually true (source) | Change |
|---|---|---|
| Use a separate `flag_cost_spans` table | Flagsmith's events table already has `value`, `traits`, `metadata` columns, and any SDK can `trackEvent(name, {identifier, value})` | **No custom table.** Cost and revenue are ordinary Flagsmith events (`$cost`, `upgrade`, `renewal`). One source of truth, and Flagsmith's own engine can also chart cost as a `sum` metric with direction "down". |
| Flagsmith's compose file includes ClickHouse, Kafka and the ingestion server | The main `docker-compose.yml` runs only Postgres + API + task processor, with `EXPERIMENTATION_ENABLED: 'true'` writing events to Postgres | We ship our own compose that **extends** it with ClickHouse and `flagsmith/events-ingestion-api` |
| Kafka is needed | The ingestion server supports `SINK=clickhouse` and writes straight to `flagsmith_exp.events` (ingestion-server README) | **No Kafka, no warehouse-delivery.** Two fewer containers, and the 2-minute setup becomes realistic. |
| 15-second local-evaluation polling | "Experiments currently work with remote evaluation only" (run-an-experiment docs) | Remote evaluation. Overrides take effect **instantly**, which is better for the demo. Drop the polling claim. |
| "94% Bayesian probability" is computed by us | Flagsmith computes it: `GET /experiments/{id}/results/` returns `chance_to_win`, `lift`, `winner`, `recommendation` | **Card 1 reads Flagsmith's own verdict.** The pitch becomes: "Flagsmith says ship it. FlagLedger says check the bill." |
| Apply the override while the experiment runs | A running experiment locks the flag; audience can only change "before the experiment starts serving traffic" (Swagger) | The circuit breaker **completes** the experiment, ships the winner, and adds the guardrail override **[VERIFY D1: lock semantics]** |
| 200 users | Results gate: ≥50 identities and ≥5 conversions per arm. Identities seen in two variants are quarantined | **2,000 identities.** Historical backfill is allowed because the ingestion server accepts timestamps up to 10 days old |
| `plan == "pro"` keeps the upgrade lift | **Logic hole:** only *free* users can upgrade free→pro. Pinning free users to control throws away the whole conversion lift | Revenue is per cohort: free → `upgrade` revenue, pro → `renewal` (retained MRR). The guardrail is a **quota cap** through JSON remote config, not a full rollback (see §6) |
| Separate auth system for the dashboard | Flagsmith already has users: `POST /api/v1/auth/login/`, `POST /api/v1/auth/users/` | **Sign in with your Flagsmith account.** The approving human's own token makes the change, so Flagsmith's audit log records *who* approved it |

## 3. Architecture

```
                 ┌──────────────────────── docker compose up -d ────────────────────────┐
                 │                                                                     │
  Browser ──▶ flagledger (Next.js :3000)                                               │
   landing,     │  ├─ /api/auth/*      ──▶ Flagsmith API  /auth/login, /auth/users     │
   sign-in,     │  ├─ /api/simulate    ──▶ @flagsmith/nodejs (remote eval, enableEvents)│
   cockpit      │  │                        getExperimentFlag()  → $flag_exposure      │
                │  │                        trackEvent('$cost'|'upgrade'|'renewal')    │
                │  │                              │                                    │
                │  │                              ▼                                    │
                │  │                  events-ingestion-api :8080  (SINK=clickhouse)    │
                │  │                              │                                    │
                │  ├─ /api/ledger/*    ──▶ ClickHouse :8123  flagsmith_exp.events ◀────┤
                │  │                              ▲                                    │
                │  └─ /api/guardrail   ──▶ Flagsmith Admin API (user's token)          │
                │                          segments, overrides, experiments, audit     │
                │                                                                      │
  flagsmith :8000 (API+UI) ── postgres ── task-processor                               │
        └─ experiment results engine reads ClickHouse via warehouse connection         │
  flagledger-init (one-shot): bootstrap user/org/project/env/flag/variants/            │
        metrics/experiment/warehouse-connection, writes keys to shared volume          │
                 └─────────────────────────────────────────────────────────────────────┘
```

**Containers (7):** `postgres`, `migrate-db`, `flagsmith`, `flagsmith-task-processor` (all from Flagsmith's official compose), plus `clickhouse`, `events-ingestion-api`, `flagledger` (Next.js, also runs `init` as a one-shot command).

### Known infra risks **[VERIFY D1, in this order]**
1. **Flagsmith API → ClickHouse warehouse connection.** The docs say TLS is "always on" (HTTPS port, default 8443). Local ClickHouse needs a self-signed cert on 8443, and the API must accept it. **Fallback A:** register the warehouse as `postgres` with TLS off (allowed for self-hosted) and keep the ingestion server's Postgres sink, with FlagLedger reading the same table. **Fallback B:** FlagLedger reads ClickHouse directly and computes a beta-binomial chance-to-win itself (about 15 lines).
2. The ingestion server needs a Postgres role with `SELECT` on the `experimentation_environment_keys` view. A small SQL init script creates it.
3. The `events-ingestion-api:0.5` image tag and architecture (built for ARM64, so it runs fine on Apple Silicon).
4. Feature Versioning v2 defaults for new environments. We target the non-v2 endpoints, and init asserts `use_v2_feature_versioning == false`.

## 4. Data model — zero custom tables

Flagsmith's table (`connect-clickhouse` docs): `flagsmith_exp.events(environment_key, event, feature_name, timestamp DateTime64(3), collected_at, identifier, value String, traits String, metadata String, sdk_language, sdk_version)`.

The FlagLedger event convention is the integration contract other teams adopt:

| event | value | metadata (JSON) | sent when |
|---|---|---|---|
| `$flag_exposure` (reserved, sent by SDK) | variant key | — (traits column holds `plan`, `region`) | flag evaluated through `getExperimentFlag` |
| `$cost` | USD, float | `{feature, variant, kind: "llm"\|"vector"\|"api", tokens_in, tokens_out, latency_ms, model, trace_id}` | after each paid call |
| `upgrade` | USD MRR gained | `{from:"free", to:"pro"}` | free→pro conversion |
| `renewal` | USD MRR retained | — | pro user renews instead of churning |

Cohort traits are taken from each identity's **first exposure** row, the same attribution rule Flagsmith uses. Every metric is one CTE away:

```sql
WITH exp AS (
  SELECT identifier,
         argMin(value, timestamp)                         AS variant,
         JSONExtractString(argMin(traits, timestamp),'plan') AS plan,
         min(timestamp)                                   AS first_seen
  FROM flagsmith_exp.events
  WHERE environment_key = {env:String} AND event = '$flag_exposure' AND feature_name = {flag:String}
  GROUP BY identifier
)
SELECT exp.variant, exp.plan,
       uniqExact(exp.identifier)                                         AS users,
       countIf(e.event = 'upgrade')                                      AS upgrades,
       sumIf(toFloat64OrZero(e.value), e.event IN ('upgrade','renewal')) AS revenue_usd,
       sumIf(toFloat64OrZero(e.value), e.event = '$cost')                AS cost_usd,
       revenue_usd - cost_usd                                            AS net_usd
FROM exp
LEFT JOIN flagsmith_exp.events e
  ON e.identifier = exp.identifier AND e.timestamp >= exp.first_seen
     AND e.environment_key = {env:String}
GROUP BY exp.variant, exp.plan
```

Other queries: hourly burn (`toStartOfHour`, last 60 min × 60 for live $/hr), cumulative revenue vs. cost series (`sum() OVER (ORDER BY bucket)`), and leak detection (cohorts where `net_usd < 0` and the variant beats control on net once costs are counted).

**Dedup caveat (from docs):** delivery is at-least-once, so `sum` can double-count on retries. Each event's `metadata.event_id` is unique, and queries use `uniqExact`/`argMax` per `event_id`. **shortcut:** for the demo we skip dedup and say so in the README.

## 5. Flagsmith integration surface ("Delete Flagsmith" test)

| Layer | Flagsmith feature doing real work |
|---|---|
| Identity + traits | `getExperimentFlag('search_bar_mode', identifier)` with `plan`, `region` traits; remote evaluation |
| Multivariate JSON remote config | `search_bar_mode` variants are JSON: `{"mode":"sql"}`, `{"mode":"ai_summary","model":"…","daily_quota":null}` |
| Experiment | Created through `POST /environments/{key}/experiments/` with metrics `upgrade` (occurrence, up), `revenue` (sum, up), `$cost` (sum, **down**) |
| Event pipeline | SDK `enableEvents` + `eventProcessorConfig.eventsApiUrl` → ingestion server → ClickHouse |
| Stats | `GET /experiments/{id}/results/` feeds Card 1 ("Flagsmith's verdict") |
| Resilience | `defaultFlagHandler` returns `{"mode":"sql"}`. The cockpit shows a pill for the "Fallback armed" state, and stopping the flagsmith container still serves cheap search |
| Admin API mutation | Create segment, create segment override, complete experiment, using the human's token |
| Audit | `GET /projects/{id}/audit/` shown in the cockpit as proof |
| Auth | Sign-in/sign-up against the Flagsmith user API |

## 6. The NoteFlow demo scenario (fixed logic)

2,000 identities: 80% `free`, 20% `pro`. Flag `search_bar_mode`, split 50/50 between `control_sql` and `ai_summary`.

- **Cost per search** comes from real payload sizes: `tokens = ceil((query + top-k doc chars)/4)` × the model's per-token price from `pricing.json` (optional: a real LLM key replaces the estimate with actual `usage`). SQL is a flat $0.0004.
- **Free users** convert to Pro (an `upgrade` event, $20 MRR) at 3.1% on control and 4.0% on AI. They search a lot and pay $0.
- **Pro users** renew (a `renewal` event, $20) at 90% on control and 96% on AI.
- Probabilities and search volume live in `scenario.json`. **They are the model's inputs, and the README says so plainly.** Every number on screen is computed from rows in ClickHouse that came out of these inputs.

**What the user sees:** Flagsmith says `ai_summary` wins (chance-to-win ≈ 95%+). FlagLedger shows total net is negative. Free × AI is the leak; Pro × AI is profitable.

**The guardrail (recommended):** segment `free_tier_cost_guardrail` (`plan EQUAL free`) gets an override to `{"mode":"ai_summary","daily_quota":3}`. Free users still see the AI "teaser" that drives upgrades, but cost is capped. FlagLedger works out the **break-even quota** from the data: `(upgrade_rate_lift × MRR) / cost_per_ai_search`. The alternative "pin to control" is shown in the diff as a second option, with its projected net.

**Circuit-breaker API sequence** (one click, one human):
1. `POST /environments/{key}/experiments/{id}/complete/`
2. Set the environment default to the `ai_summary` variant (ship the winner)
3. `POST /projects/{pid}/segments/` → `free_tier_cost_guardrail`
4. `POST /environments/{key}/features/{fid}/create-segment-override/` with value `{"mode":"ai_summary","daily_quota":3}`
5. Read back the audit log and segment-override state, then show "Applied by {user} at {ts}" with a deep link to `localhost:8000`

**Reset:** delete the override and segment, delete and recreate the experiment, then delete this environment's rows with `ALTER TABLE flagsmith_exp.events DELETE WHERE environment_key = …` (not `TRUNCATE`, because the table may serve other environments). **shortcut:** demo-only; real installs never delete events.

## 7. Product surface

### Public
- **`/` Landing page.** Plain, human language. Hero ("Your A/B test winner might be losing you money."), a three-step story (*Flagsmith picks the winner → FlagLedger checks the bill → you approve the fix*), the NoteFlow example as an animated before/after, "How it plugs into Flagsmith" (one SDK call: `trackEvent('$cost', …)`), the self-host snippet (`docker compose up -d`), FAQ, and CTAs.
- **`/signin`, `/signup`.** Proxied to the Flagsmith user API. The token is stored in an httpOnly, SameSite=Lax cookie, never in localStorage. Sign-up honours `PREVENT_SIGNUP`.

### Authenticated
- **`/onboarding`.** Pick organisation → project → environment → flag (from the Flagsmith API). Check the warehouse connection. Skipped automatically for the seeded demo.
- **`/app` Cockpit.** The single-screen layout from the original brief (command bar, 4 KPI cards, revenue-vs-burn chart, cohort table + precedence bar, circuit breaker).
- **`/app/flags`.** A list of every multivariate flag with its margin, so it's clearly a product and not a one-flag demo.
- **`/app/audit`.** Guardrail actions merged with the Flagsmith audit log.
- **`/app/settings`.** Pricing table (`$/1k tokens` per model), budget cap per flag, connection status.

### Reusable pieces (the actual Track 03 contribution)
1. `docker-compose.yml` that extends Flagsmith's official compose with ClickHouse and the ingestion server
2. The **`$cost` event convention** plus a 30-line helper `trackCost(flagsmith, identifier, usage)` that turns OpenAI/Anthropic/Gemini `usage` objects into a cost event
3. The ledger SQL views
4. FlagLedger itself, which works against **any** multivariate flag in any environment

## 8. Build plan (Nov 26 08:00 → Nov 29 20:00 IST)

| Day | Output | Exit check |
|---|---|---|
| D1 | Compose up; run the 4 VERIFY items; `init` bootstraps everything; SDK → ingestion → ClickHouse rows visible; Admin API override applied by hand | `SELECT count() FROM flagsmith_exp.events` > 0; Flagsmith results endpoint returns non-null |
| D2 | Ledger SQL + API routes; simulator (SSE, backfill + live); guardrail route; auth proxy | Full story works through `curl` only |
| D3 | Landing, auth pages, cockpit, flags list, audit (design from the Claude Design mockups) | Story works through the UI only |
| D4 (until ~16:00) | Fresh-clone test on a clean machine, README, record video, submit by 18:00 (2-hour buffer) | Submitted |

Cut list if late (in this order): `/app/flags`, the real LLM key, the budget slider, framer-motion animations, onboarding (keep the seeded env).
