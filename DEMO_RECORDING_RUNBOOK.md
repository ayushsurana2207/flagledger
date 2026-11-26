# Demo recording runbook (hard limit 3:00)

Judges score the video on whether it "clearly show[s] the problem, what you built and how Flagsmith fits in". Every scene below names the Flagsmith feature doing the work.

Record at **1440×900**, browser zoom 100%, on the deployed HTTPS URL. Record scene by scene and **jump-cut every wait** (streams, the price check, page loads); the times below are *after* cuts. About 2.5 spoken words per second; each line is written to fit its slot.

## Before the take (about 5 minutes)

1. Sign in. **Settings → Reset sandbox** (enter the reset token if the deploy sets one). `login_code_channel` (Loginly) is not touched by a reset; if it's missing, run `docker compose exec flagledger node scripts/example-app.ts` once.
2. Wait **5 minutes** after any earlier stream: Flagsmith rate-limits result refreshes.
3. Open `search_bar_mode`, turn on **Recording mode** (hides the key, shows REC).
4. Second tab: the Flagsmith dashboard, signed in, on `search_bar_mode` → *Segment overrides* (via **Self-hosted Flagsmith ↗**).

The seeded traffic gives the same numbers every take, except the price check (±1%).

## Script

The narration, scene by scene with timings, is in **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** (2:49, checked to fit even when read slowly).

**Flagsmith features shown:** self-hosted open source · SDK with identities and traits · events and the Postgres warehouse · Experimentation verdict · segments, overrides and priorities · Feature Health · environment webhooks · Flagsmith sign-in. The AI analyst and remote config (the analyst's model is the `ai_analyst` flag's value) are in the README, not the video.

## Before uploading

- Check the length: `ffprobe -v error -show_entries format=duration -of csv=p=0 demo.mp4` must print **less than 180**. If it's over, use the cut order at the end of DEMO_SCRIPT.md.
- Watch it once with the sound off: the numbers on screen should tell the story alone.

## If something goes wrong

- **"A traffic stream is already running"**: wait for it to finish; one stream at a time.
- **Flagsmith verdict stuck on "refreshing"**: a refresh ran less than 5 minutes ago. Wait; the page polls and fills it in.
- **Approve fails with 403**: the signed-in user isn't in the NoteFlow Labs organisation. Use the admin account.
- **Price check fails or is slow**: needs `ANTHROPIC_API_KEY`; a run takes ~12 s and ~$0.20.
- **No row in "Changes made in Flagsmith"**: the webhook isn't registered. Check the flagledger logs for `registered Flagsmith webhook`; on Railway set `FLAGLEDGER_INTERNAL_URL` to FlagLedger's public URL.
