# FlagLedger demo script (hard limit 3:00, target 2:49)

Narration to read aloud, scene by scene. Setup and troubleshooting are in [DEMO_RECORDING_RUNBOOK.md](DEMO_RECORDING_RUNBOOK.md).

**How to read it:** talk to one person, not an audience, and smile on the first line. Each scene's *Time* already includes the on-screen action, so after a line, let the screen breathe for a second. Record scene by scene and cut every wait (the streams, the price check, page loads).

**Numbers:** the narration rounds on purpose ("more than seventy percent", "over two hundred dollars"). Flagsmith's verdict and the week's totals shift a little between takes, and the price check re-prices everything, so the screen carries the exact figures.

---

### 1 · The hook · 0:00–0:15
**Screen:** landing page, slow scroll from the headline to "Everyone estimates".

> Here's a story you've probably lived. Your team ships a shiny AI feature behind a flag, runs an A/B test, and it wins. Everyone's happy. Then the cloud bill shows up.

### 2 · What it is · 0:15–0:26
**Screen:** sign in → Overview.

> This is FlagLedger. It runs next to self-hosted Flagsmith. I sign in with my Flagsmith account, and every flag gets its real margin.

### 3 · The experiment wins · 0:26–0:49
**Screen:** open `search_bar_mode` → **Stream 2,000 live sessions** *(cut the wait)* → the Flagsmith verdict card.

> Meet NoteFlow, a notes app testing AI search summaries. Here's a week of traffic. Every session is a real Flagsmith SDK call, and the costs and upgrades land in Flagsmith's own database. Flagsmith's verdict? Upgrades are up more than seventy percent, and it's over ninety percent sure the AI version wins. Ship it, right?

### 4 · …but it loses money · 0:49–1:07
**Screen:** True net margin (≈ −$237), the cohort table, the **Unhealthy** chip.

> Not so fast. At full rollout, it loses over two hundred dollars a week. Pro users pay their way. Free users search all day and never pay. So FlagLedger tells Flagsmith this flag is unhealthy.

### 5 · Is the cost even right? · 1:07–1:30
**Screen:** **Measure with real Claude calls** *(cut to the result)* → measured price, then the Haiku card.

> But maybe our cost guess was wrong. FlagLedger runs the real feature through Claude and prices every call from the actual token bill. The guess was close, so the leak is real. And the same searches on Haiku cost about thirty-five times less. That's our next experiment.

### 6 · The fix · 1:30–1:40
**Screen:** **Why this fix?** tab.

> So what's the fix? Free users break even at about three AI searches a day. FlagLedger suggests capping them at two.

### 7 · A human approves it · 1:40–1:56
**Screen:** **Fix** → **Approve and apply to Flagsmith** → Flagsmith tab, the segment override.

> I approve it with my own account. FlagLedger writes a segment override for free users, above the experiment. Here it is, in Flagsmith. Pro users stay in the test.

### 8 · It works · 1:56–2:07
**Screen:** back → **Stream** again *(cut)* → net margin turns green, **Healthy**.

> Another week of traffic… and the same feature now makes money. Flagsmith marks it healthy again.

### 9 · Any flag, any app · 2:07–2:24
**Screen:** Overview → `login_code_channel` → **Approve and apply to Flagsmith** (pins `plan = starter` to email).

> And it's not tied to our demo. Loginly, a completely different app, just started sending events. FlagLedger found its flag on its own. SMS login codes win overall, but starter users lose money. One click pins them to email.

### 10 · It listens back · 2:24–2:40
**Screen:** Flagsmith tab: `login_code_channel` → *Segment overrides* → change `cost_guardrail_plan_starter` from `email` to `sms`, save → FlagLedger **Guardrails** → *Changes made in Flagsmith* → the flag page's drift alert. (Use Loginly, not NoteFlow: Flagsmith locks overrides on a flag with a running experiment.)

> One last thing. Say a teammate quietly edits that guardrail in the Flagsmith dashboard. Flagsmith's webhook tells FlagLedger straight away, and it flags the drift.

### 11 · Close · 2:40–2:49
**Screen:** landing page CTA.

> Flagsmith tells you which variant wins. FlagLedger tells you whether you can afford it.

---

**Budget:** 320 spoken words, about 2:10 of talking at a normal pace and 2:28 at a slow one. Every scene fits its slot even at the slow pace, so the whole video lands at 2:49, with 11 seconds spare.

**If a take runs long,** cut in this order:
1. Scene 9's last sentence (−4 s)
2. Scene 5's last two sentences (−5 s)
3. Scene 2's last sentence (−4 s)

**Before uploading,** check the file: `ffprobe -v error -show_entries format=duration -of csv=p=0 demo.mp4` must print less than **180**.
