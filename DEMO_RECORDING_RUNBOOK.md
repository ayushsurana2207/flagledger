# Demo recording runbook (hard limit 3:00, target 2:45)

Judges score the video on whether it "clearly show[s] the problem, what you built and how Flagsmith fits in". Every scene below names the Flagsmith feature doing the work.

Record at **1440×900**, browser zoom 100%, on the deployed HTTPS URL. Record scene by scene and **jump-cut every wait** (streams, the price check, page loads); the times below are *after* cuts. About 2.5 spoken words per second; each line is written to fit its slot.

## Before the take (about 5 minutes)

1. Sign in. **Settings → Reset sandbox** (enter the reset token if the deploy sets one). `login_code_channel` (Loginly) is not touched by a reset; if it's missing, run `docker compose exec flagledger node scripts/example-app.ts` once.
2. Wait **5 minutes** after any earlier stream: Flagsmith rate-limits result refreshes.
3. Open `search_bar_mode`, turn on **Recording mode** (hides the key, shows REC).
4. Second tab: the Flagsmith dashboard, signed in, on `search_bar_mode` → *Segment overrides* (via **Self-hosted Flagsmith ↗**).

The seeded traffic gives the same numbers every take, except the price check (±1%).

## Script (2:45)

| # | Time | Do | Say |
|---|---|---|---|
| 1 | 0:00–0:14 | Landing hero, slow scroll to "Everyone estimates" | "Teams A/B test AI features with Flagsmith. The experiment measures conversions. Nobody checks the token bill until the invoice arrives." |
| 2 | 0:14–0:24 | Sign in → **Overview** | "FlagLedger runs next to self-hosted Flagsmith. You sign in with your Flagsmith account, and every flag gets its true margin." |
| 3 | 0:24–0:42 | `search_bar_mode` → **Stream 2,000 live sessions** *(cut the wait)* → point at the verdict card | "Each session is a real Flagsmith SDK call with user traits, sending cost and revenue events into Flagsmith's own warehouse. Flagsmith's experiment says AI search wins: plus 77 percent, 98 percent chance to win." |
| 4 | 0:42–0:58 | Point at **≈ −$237**, the cohort table, the **Unhealthy** chip | "But it loses 237 dollars a week. Free users search a lot and pay nothing. FlagLedger reports that to Flagsmith Feature Health, so the flag shows Unhealthy there too." |
| 5 | 0:58–1:18 | **Measure with real Claude calls** *(cut to the result)* → $0.0127, Haiku $0.00036 | "Is the cost guess even right? FlagLedger runs the real feature through Claude and prices each call from the token bill. The guess was close, so the loss is real. Haiku does the same searches 35 times cheaper: the next variant to test." |
| 6 | 1:18–1:28 | **Why this fix?** | "The fix: break-even is about three AI searches a day, so cap free users at two." |
| 7 | 1:28–1:44 | **Fix → Approve and apply to Flagsmith** → Flagsmith tab, show the override | "I approve it with my own account. FlagLedger writes a segment override for plan equals free, above the experiment. Pro users stay in the test." |
| 8 | 1:44–1:58 | Back → **Stream** again *(cut)* → the profit, **Healthy** | "Another week of traffic, and the same feature now makes money. Healthy in Flagsmith again." |
| 9 | 1:58–2:16 | **Overview** → `login_code_channel` | "It's not tied to this demo. Loginly, a second app, just sent events for its own flag. FlagLedger found it: SMS codes win overall, but starter users lose money." |
| 10 | 2:16–2:36 | Flagsmith tab: edit the `search_bar_mode` free override to `"daily_quota":10`, save → FlagLedger **Guardrails** → *Changes made in Flagsmith* → flag page drift alert | "And it listens. If someone edits a guardrail in the Flagsmith dashboard, Flagsmith's webhook tells FlagLedger, and it flags the drift." |
| 11 | 2:36–2:45 | Landing CTA | "Flagsmith picks the winner. FlagLedger checks the bill." |

**Flagsmith features shown:** self-hosted open source · SDK with identities and traits · events and the Postgres warehouse · Experimentation verdict · segments, overrides and priorities · Feature Health · environment webhooks · Flagsmith sign-in. The AI analyst and remote config (the analyst's model is the `ai_analyst` flag's value) are in the README, not the video.

## Before uploading

- Check the length: `ffprobe -v error -show_entries format=duration -of csv=p=0 demo.mp4` must print **less than 180**. If it's over, cut scene 9's second sentence, then scene 6.
- Watch it once with the sound off: the numbers on screen should tell the story alone.

## If something goes wrong

- **"A traffic stream is already running"**: wait for it to finish; one stream at a time.
- **Flagsmith verdict stuck on "refreshing"**: a refresh ran less than 5 minutes ago. Wait; the page polls and fills it in.
- **Approve fails with 403**: the signed-in user isn't in the NoteFlow Labs organisation. Use the admin account.
- **Price check fails or is slow**: needs `ANTHROPIC_API_KEY`; a run takes ~12 s and ~$0.20.
- **No row in "Changes made in Flagsmith"**: the webhook isn't registered. Check the flagledger logs for `registered Flagsmith webhook`; on Railway set `FLAGLEDGER_INTERNAL_URL` to FlagLedger's public URL.
