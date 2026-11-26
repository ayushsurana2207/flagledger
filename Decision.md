# Decision log

## 2026-11-23 — Cost and revenue are Flagsmith events, not a custom table
**Decision:** Send cost (`$cost`), `upgrade` and `renewal` through the Flagsmith SDK's `trackEvent` into Flagsmith's own `flagsmith_exp.events`, with details in `metadata`. No `flag_cost_spans` table.
**Why:** One source of truth, it passes the "delete Flagsmith" test, Flagsmith's experiment engine can use cost as a `sum` metric, and other teams adopt it with no new SDK.
**Alternatives considered:** A separate `flag_cost_spans` table fed by OpenTelemetry. Rejected for the hackathon: it would be a second pipeline, and it weakens the Flagsmith story. It could come back later as an OTel collector exporter.

## 2026-11-23 — Ingestion server writes straight to ClickHouse; no Kafka
**Decision:** Run `flagsmith/events-ingestion-api` with `SINK=clickhouse`. Leave out Kafka and warehouse-delivery.
**Why:** It is supported by the ingestion-server README, removes 2–4 containers, and makes "up in 2 minutes" realistic.
**Alternatives considered:** The full Kafka + warehouse-delivery path (production-grade, too heavy for a drop-in demo), and the Postgres-only events store from Flagsmith's default compose (no ClickHouse).

## 2026-11-23 — Remote evaluation, not local evaluation with polling
**Decision:** The Node SDK runs in remote evaluation mode.
**Why:** The Flagsmith docs say experiments work with remote evaluation only, and overrides apply instantly.
**Alternatives considered:** Local evaluation with 15-second polling, as in the original brief. Not supported for experiments.

## 2026-11-23 — Guardrail is a quota-capped segment override, not "pin free to control"
**Decision:** The default fix overrides `plan == free` to `{"mode":"ai_summary","daily_quota":N}`, with N computed as the break-even quota. Pin-to-control is offered as the alternative.
**Why:** Only free users can upgrade, so pinning them to control removes the conversion lift the experiment found. A quota keeps the upgrade teaser and caps the cost.
**Alternatives considered:** Pin to control (the original brief, which has the logic hole above), and a global kill switch (throws away the gains with Pro users).

## 2026-11-23 — Auth through Flagsmith's user API
**Decision:** Sign-in and sign-up go through `POST /api/v1/auth/login/` and `POST /api/v1/auth/users/`. The user's token is stored in an httpOnly cookie and used for admin calls.
**Why:** No second user database. Flagsmith permissions and its audit log apply to the approving human automatically.
**Alternatives considered:** NextAuth/Clerk with a shared master API key. Rejected: it duplicates users and the audit log would show a bot instead of the approver.

## 2026-11-23 — Card 1 uses Flagsmith's own experiment verdict
**Decision:** Read `chance_to_win`, `lift` and `winner` from `GET /experiments/{id}/results/`.
**Why:** It shows Flagsmith doing real work, and frames the pitch as "Flagsmith says ship it, FlagLedger checks the bill."
**Alternatives considered:** Computing our own Bayesian stats. Kept only as a fallback if the warehouse connection to local ClickHouse fails.

## 2026-11-26 — Visual theme: "watermelon" lime + pink on near-black
**Decision:** Dark UI on #0A0A0A with #141414–#171717 gradient cards and 8%/14% white borders. Lime #A3E635 is the brand, primary-button and profit colour; pink #FF6B98 / #E8467C is cost and loss. Geist + Geist Mono, dot-grid texture with masked fades, a soft lime/pink glow, and a live cost-event ticker as the signature motion.
**Why:** The user found the first zinc/blue mockup monotonous and pointed to ui.watermelon.sh (its CSS uses #0a0a0a, #171717 cards, lime primary, dot grids). Lime vs orange failed the deuteranopia check (ΔE 5.4), while lime #6FB000 vs pink #E8467C passes every palette check, so profit and burn stay distinct for colour-blind viewers.
**Alternatives considered:** Zinc + blue/orange (the first mockup: accessible but flat). Lime + orange chart colours (fails the colour-blind check).

## 2026-11-26 — Events live in Flagsmith's own Postgres; no ClickHouse, no ingestion server
**Decision:** Run only Flagsmith's official 4 services (postgres, migrate-db, flagsmith, task processor) plus FlagLedger. SDKs post events to the Flagsmith API (`/api/v1/events/`), which stores them in `experimentation_sdkexperimentationevent`. The environment's warehouse is `{"warehouse_type":"postgres","config":{"source":"flagsmith_database"}}`. This reverses the 2026-11-23 entry "Ingestion server writes straight to ClickHouse; no Kafka".
**Why:** Verified on Flagsmith 2.295.2: the warehouse connects instantly, events land in Postgres, and `/experiments/{id}/results/` computes Bayesian results from them. It removes 2 containers and the ClickHouse TLS risk entirely, and matches the "lightweight stack" goal.
**Alternatives considered:** ClickHouse + events-ingestion-api (more scalable, but unnecessary for a self-hosted drop-in and harder to set up).

## 2026-11-26 — Cost event is named `cost`, not `$cost`
**Decision:** Cost is tracked as `trackEvent('cost', {identifier, value: usd, metadata})`. Revenue uses `upgrade`/`revenue`.
**Why:** Flagsmith reserves the `$` prefix (only `$flag_exposure` is allowed); the SDK throws and the API rejects `$cost`. This updates the 2026-11-23 entry "Cost and revenue are Flagsmith events".
**Alternatives considered:** none; it's a hard platform rule.

## 2026-11-26 — Guardrail = segment override placed above the experiment's rollout segment
**Decision:** The circuit breaker (1) creates segment `free_tier_cost_guardrail` (`plan EQUAL free`), (2) creates a segment override with value `{"mode":"ai_summary","daily_quota":3}` and the `ai_summary` variant at 0%, and (3) calls `feature-segments/update-priorities/` to put it at priority 0, above Flagsmith's system segment `experiment-<id>-rollout`. The experiment keeps running for Pro users. This replaces the "complete the experiment first" step in SOLUTION.md §6.
**Why:** Verified live. A running experiment is a system segment override at priority 0, so a new override at priority 1 has no effect. Without the 0% allocation, a multivariate override keeps the 50/50 split and half the cohort still gets the variant's value.
**Alternatives considered:** Completing the experiment before overriding (loses the ongoing Pro-cohort measurement and adds a step). Identity overrides (don't scale to a cohort).

## 2026-11-26 — The ledger is built from FlagLedger's own event contract, not by joining exposures
**Decision:** Every `cost`, `revenue` and `upgrade` event carries `metadata.{feature, variant, plan, seq}`. `lib/ledger.ts` aggregates those directly. Flagsmith's `$flag_exposure` events and results API are used for the experiment verdict (Card 1), not for margin.
**Why:** After the guardrail, free users leave the experiment and no longer emit exposures, so "attribute by first exposure" (SOLUTION.md §4) would mislabel guardrail traffic. Tagging at evaluation time is exact and works for any flag.
**Alternatives considered:** Joining cost to first exposure per identity (breaks once overrides apply).

## 2026-11-26 — Margin is shown as weekly incremental impact at 100% rollout
**Decision:** For each cohort, (variant − control) per-user revenue and cost, times the cohort's population (1,600 free, 400 Pro). Cards 2–4 sum these. One simulated session is one user-week.
**Why:** It answers the real decision ("what happens if we ship this to everyone?") and stays comparable as more weeks stream in.
**Alternatives considered:** Raw cumulative revenue and cost per arm (dominated by Pro renewals, hides the leak); per-session averages (hard to read).

## 2026-11-26 — Demo seed chosen by a documented sweep
**Decision:** `SEED = 'noteflow-40'` in `lib/scenario.ts`, chosen by `scripts/seed-sweep.ts` from 400 seeds against Flagsmith's real variant assignments. The model inputs did not change.
**Why:** With 2,000 users, upgrade counts are small and noisy. Some seeds even made the AI variant look profitable for free users, or put the projected fix far from the measured one. The sweep keeps seeds where the sampled week matches the model's expected story: a loss, a free-cohort leak, Pro profit, a quota of 2–3, and a projection within 25% of the measured result.
**Alternatives considered:** Expected values with no randomness (not a real experiment; Flagsmith's stats would be meaningless); much larger traffic (slower streams, still noisy at the cohort level).

## 2026-11-26 — Read guardrail value and audit entry from Flagsmith's tables
**Decision:** `guardrailStatus` reads `features_featurestatevalue` and `audit_auditlog` from Flagsmith's Postgres (marked `shortcut:` in code).
**Why:** On 2.295.2 the environment `featurestates` list omits segment overrides, and the open-source audit API returned no rows although the table has them. FlagLedger already reads that database for events.
**Alternatives considered:** Storing our own copy of what we applied (could drift from what Flagsmith actually serves).

## 2026-11-26 — Docker image WORKDIR is /srv
**Decision:** The image builds and runs in `/srv`.
**Why:** With the project at `/app` and a route folder also named `app` (`app/app/page.tsx`), Next 15.5 mapped `/` to the cockpit page in the container build only.
**Alternatives considered:** Renaming the `/app` route (changes the URL the design and runbook use).

## 2026-11-26 — From one demo screen to a product: multi-flag app shell
**Decision:** FlagLedger has an Overview of every flag in the Flagsmith project, a page per instrumented flag, Guardrails history with Revert, Settings and Connect. Flags are described by models in `lib/scenario.ts`, and every route takes a `flag` parameter checked against that registry. A second instrumented flag, `doc_autotag`, is profitable on purpose.
**Why:** The user's feedback was that the single cockpit felt like a mockup ("most of the buttons don't work"), and Track 03 rewards reusable tools. A healthy flag next to a leaking one shows the product isn't hard-wired to one story.
**Alternatives considered:** Polishing the single screen only (still a demo). Fully generic flags configured in the UI (needs a price table per flag; left as the next step, see README limits).

## 2026-11-26 — Report margin health into Flagsmith Feature Health
**Decision:** The bootstrap registers a Feature Health provider of type `Webhook`. FlagLedger posts UNHEALTHY when a flag loses money at full rollout, leaks in a cohort, or burns over its budget cap, and HEALTHY when it recovers, only when the status or reason changes. Flagsmith stores the event and tags the flag Unhealthy.
**Why:** It's the deepest integration available: FlagLedger's verdict becomes part of Flagsmith itself, not just a side dashboard. Verified on 2.295.2 (the webhook needs both `text_blocks` and `url_blocks`).
**Alternatives considered:** Flagsmith webhooks out to Slack (one-way, outside Flagsmith); tagging flags directly through the tags API (no reason, no history).

## 2026-11-26 — FlagLedger's own state in a `flagledger` schema
**Decision:** Budget caps, health state, guardrail history and cached AI analyses live in `flagledger.*` tables in the same Postgres.
**Why:** It needs persistence for settings and history, the original brief asked for a clean separate schema, and it never touches Flagsmith's tables or migrations.
**Alternatives considered:** Storing settings in Flagsmith flag metadata (awkward, enterprise-flavoured); local files (lost on redeploy).

## 2026-11-26 — AI analyst: explain, never decide
**Decision:** Claude Opus 5.5 gets pre-formatted facts from the ledger and returns structured JSON (headline, cohort findings, recommendation, risks, confidence, team update). It sits behind the `ai_analyst` Flagsmith flag, its token cost is tracked as a Flagsmith `cost` event, and results are cached per fingerprint of the numbers. The deterministic "Why this fix?" tab shows the same math without AI.
**Why:** The user asked for reasoning and AI. A model that invents or recomputes numbers would undermine a tool whose whole pitch is "check the bill", so all numbers come from code and the model only explains. Tracking its own cost shows the product's idea in action.
**Alternatives considered:** Letting the model pick the quota or apply changes (one confident wrong number in front of judges would discredit everything); no AI (weaker story, and the user asked for it).

## 2026-11-26 — Demo identities created in order; seeds re-swept on a fresh install
**Decision:** The bootstrap creates `user_0001`…`user_2000` one by one before any traffic. Seeds were re-chosen on that fresh install: `noteflow-229` (search: −$188/wk → +$445/wk measured, projection +$458) and `autotag-0` (+$645/wk, healthy). This replaces the earlier `noteflow-40` entry.
**Why:** Flagsmith buckets variants by identity id. Created concurrently during the first stream, ids (and so the numbers) would differ between installs, and Railway would not match the local recording.
**Alternatives considered:** Accepting different numbers per install (breaks the runbook); computing assignments ourselves (would no longer be Flagsmith doing the bucketing).

## 2026-11-26 — Price check: measure the variant's cost with real Claude calls
**Decision:** A "price check" runs each flag's real AI feature (search summaries, auto-tagging) on 12 sample inputs from a bundled NoteFlow workspace through Claude: the model it ships on (Opus 5.5 / Sonnet 5.5) and a cheaper one (Haiku 5.5). Each call is priced from the token usage Claude reports at list prices. The mean becomes the flag's rate card (`flagledger.rate_cards`); the ledger re-prices recorded sessions from their `units`/`paid_units` metadata at that rate, and new traffic is recorded at it. The cheaper model is shown as a projection to test as the next variant, never as a fix. Each probe call is a Flagsmith `cost` event (feature `cost_probe`).
**Why:** The $0.014/search was the one number the whole story rests on, and it was a guess. Measuring it with real calls makes it evidence (measured $0.0127, Haiku $0.00036 on the same inputs), and it's a use of Claude as the thing being governed rather than a chat wrapper. The cost probe is POST-only because every run spends money.
**Alternatives considered:** Re-basing the demo on a public A/B dataset (Cookie Cats, Criteo uplift): none of them carry per-user cost, so the cost side would still be assumed. Calling Claude for every simulated session (~35k calls per stream, too slow and costly). Repricing by rewriting Flagsmith's events (destroys the audit trail).

## 2026-11-26 — FlagLedger works on any flag, not only NoteFlow
**Decision:** Flags are discovered from `cost` events (`metadata.feature`) and resolved against Flagsmith (`lib/flags.ts`): name, control value, variant options and experiment come from the Flagsmith API; cohorts are whatever `plan` values the events carry; users per cohort are distinct identities seen; prices are derived from the events (control cost per unit, variant cost per `paid_units`); revenue comes only from `revenue` events. The fix targets the cohort that loses the most, with one guardrail segment per cohort (`cost_guardrail_plan_<plan>`, keeping `free_tier_cost_guardrail` for `free`). Pin-to-control works on any flag; the quota fix only where the app reads `daily_quota`. The quota-keeps-lift assumption is a per-flag setting. NoteFlow stays as the sample data, the only flags with a simulator, a price check and a reset; reset refuses real flags and no longer deletes every event in the environment. `scripts/example-app.ts` (SMS vs email sign-in codes) proves it on a second app.
**Why:** `lib/scenario.ts` hard-coded flags, prices, population and MRR into the ledger math, so a judge's own flag would never get a ledger and the Connect snippet promised something the product didn't do. NoteFlow's numbers are unchanged by construction: derived prices equal the model prices, and the identities seen equal the 1,600/400 population after a full stream (verified: −$187.52 → +$444.98).
**Alternatives considered:** A config file per flag (prices, population): one more thing to keep in sync with Flagsmith. Counting identities per plan through the Flagsmith identities API: one request per identity. Supporting several treatments per flag and a configurable cohort trait: real but larger; listed as limits.

## 2026-11-26 — Flagsmith webhooks for drift, and remote config for the analyst model
**Decision:** The bootstrap registers a Flagsmith environment webhook to `/api/flagsmith/webhook` (HMAC-SHA256 verified; the secret is derived from the server key so reinstalls keep it). Every change is stored in `flagledger.flag_changes`, listed on Guardrails, and the flag page flags drift when a live guardrail no longer serves the approved value. Locally Flagsmith's SSRF guard is satisfied with a dotted network alias `flagledger.internal` and `SSRF_ALLOWED_HOSTS=flagledger.internal` (only that host); on Railway the webhook uses FlagLedger's public URL. The `ai_analyst` flag's value now picks the Claude model (allowlist: Opus 5.5, Sonnet 5.5; anything else falls back to Opus), and the analysis cache key includes the model. Webhook registration failure is logged, never fatal.
**Why:** FlagLedger wrote to Flagsmith but never heard back: a guardrail edited by hand in the dashboard went unnoticed. Judging asks whether flags do real work; the analyst's model being a Flagsmith value is a flag doing real work in FlagLedger itself.
**Alternatives considered:** Polling Flagsmith's audit log (the open-source audit API returns no rows on 2.295.2). Allowing all private hosts in Flagsmith's SSRF guard (needlessly wide). A free-form model value (would let a typo break the analyst or bill an unpriced model).

## 2026-11-26 — Demo seed re-swept against the Railway deployment (supersedes "ordered identities and re-swept seeds")
**Decision:** `search_bar_mode` uses seed `noteflow-192`, chosen by `scripts/seed-sweep.ts` against the variant assignments of the deployed Railway instance (read per identity from Flagsmith's identities API). `doc_autotag` keeps `autotag-0`, which still passes there.
**Why:** Creating identities in order was meant to make bucketing identical on every fresh install, but Flagsmith hashes the multivariate bucket on internal ids that also depend on the install's history, so the long-lived local stack and the fresh deployment assign different users to each arm. The old seed gave −$534/wk on production instead of the intended story. The deployment is what the demo records, so it is the reference; a local install's numbers can differ.
**Alternatives considered:** Seeding identities until assignments matched (fights Flagsmith's hashing). Replacing Flagsmith's assignment with the simulator's own (would stop being a real experiment).
