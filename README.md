# CampusFest Growth Center — RISA Labs Growth APM Assignment

**Pradyumn Kokate, IIT Bombay** · Challenge A: Attendee Growth · City: Mumbai

- **Live app:** https://campusfest-growth-center-rust.vercel.app
- **Slides:** `RISA_Growth_Slides_Pradyumn_Kokate.pdf` (3 slides)

The Growth Center is a working dashboard, campaign and task manager, and an embedded AI analyst. Everything runs on the
provided CampusFest 2025 attendee dataset, cleaned inside the app, and every number can be viewed **as of any date** from 15 January to 20 April 2025.

---

## 1. What the app does

| Requirement | Where it is in the app |
|---|---|
| **Measure**: funnel, campaign KPIs, targets vs actuals, conversion rates, budgets, projections | **Overview** tab (KPI cards with goal %, pace marker, funnel, trend vs target pace, cost chart) and **Campaigns** tab (per-campaign funnel, rates, ₹ per identified / registration / attendee, budget used) |
| **Diagnose**: who is doing well or badly, bottlenecks, drivers | Health flag per campaign (green / amber / red, Slide 3 thresholds), bottleneck stage per campaign, "What needs attention" list, data quality panel |
| **Support decisions**: scale / change / stop | Each campaign gets a Scale / Change / Stop-or-shrink recommendation from its thresholds, plus a **+ Task** button on every amber or red campaign that creates a pre-filled task (owner, due date, reason with the numbers) after you confirm. The AI analyst explains and ranks with numbers |
| **Manage execution**: campaigns, tasks, owners, deadlines | Editable owner, status, budget and notes per campaign; add new (simulated) campaigns; task tracker with owner, due date, priority, status |
| **Changes update analytics** | Edit daily spend and activity, targets, or a registration's status in the **Data editor**: every chart, KPI and AI answer recalculates instantly |
| **Persistent changes** | Saved automatically to a **Supabase** database through `api/state.js`, so edits and tasks survive reloads and are shared across browsers and devices. A label in the header shows "Saved to cloud". If the cloud is unreachable, the app keeps working and saves in the browser instead. `?workspace=name` in the link gives a separate copy. Export / import as JSON. "Reset to original data" restores the source dataset |
| **AI analyst** | Slide-out panel (arrow tab on the right edge; closed by default). Reads the live app data on every question, shows calculations, separates evidence from assumptions, says when the data can't answer, and proposes tasks that are saved **only after you click "Add to tasks"** |

### Demonstrated workflow (insight → action)
**Without the AI** (always works): set the date to **1 Mar** → Campaigns tab → Creator Partners is red (₹220 per registration) → click **+ Task** → confirm → the task appears in Tasks with source "Dashboard flag (confirmed)" and the button changes to "✓ Task open".

**With the AI analyst:**
1. Set the date to **1 Mar**. Overview shows registrations behind pace and Creator Partners flagged red (₹220 per registration).
2. Ask the analyst: *"Which campaigns should we scale, change or stop?"* → it compares cost per registration and registration rates, with calculations.
3. Follow-up: *"Turn the stop recommendation into a task for its owner."* → a task card appears; click **Add to tasks**.
4. The task appears in the **Tasks** tab (source: "AI analyst (confirmed)") and is saved.
5. Ask *"Which college brought the most attendees?"* → the analyst says the dataset has no college data and offers what it can show instead.

---

## 2. How the numbers are calculated (data rules)

Taken from the dataset's "Read me" and applied in `public/metrics.js`:

- **As-of date**: only records up to 23:59 IST on the selected day. Registration status = latest status version on or before that day. Targets = version in force that day (launch plan from 15 Jan, revised plan from 15 Mar).
- **Duplicates**: repeated source IDs removed once (20 check-ins, 4 status-history rows, 2 marketing rows).
- **External people only**: 40 internal, 10 staff and 10 test people are excluded everywhere.
- **Identified** = distinct external people first seen by the date (3,500 via campaigns + 125 walk-ins = 3,625 final).
- **Registered** = distinct external people with a registration, any current status (2,800 final).
- **Attended** = distinct external people with an **admitted and verified** check-in. Denied (50), pending/unverified (30), non-external (40) and repeat admissions (1,200, e.g. people coming on both days) are not counted again. Final: **2,050**.
- **Spend** = net INR: 4 negative rows (credits or refunds of −₹1,000, −₹3,000, −₹2,000 and −₹500) are netted in. Final: **₹2,74,000** of the ₹3,00,000 revised budget.
- **Registration rate** = registered ÷ campaign-identified people (walk-ins could not register online).
- **Projection before the event** = confirmed registrations × expected show-up rate (default 0.73 = 2025 actual 2,050 ÷ 2,800; editable in "How it works").
- **Pace** = straight line from 15 Jan to event day (assumption).
- **Health thresholds** (same as Slide 3): before the event, cost per registration green ≤ ₹80, amber ≤ ₹150, red above; after the event starts, cost per attendee green ≤ ₹110, amber ≤ ₹150, red above.

These match an independent check done in Python with pandas on the same file.

---

## 3. Research, facts and assumptions

### Sourced facts
| Fact | Source |
|---|---|
| 2025 funnel, spend and per-campaign results (table below) | Provided CampusFest 2025 dataset (synthetic) |
| Techfest IIT Bombay draws about 1.75–1.8 lakh visitors, with families and the public, around attractions like Robowars and drone shows | [Wikipedia: Techfest](https://en.wikipedia.org/wiki/Techfest); [Free Press Journal, Techfest 2025 Day 2](https://www.freepressjournal.in/amp/mumbai/iit-b-techfest-2025-day-2-highlights-isro-chairman-gaganyaan-astronauts-robowars-pokmon-drone-show-steal-the-show); [Free Press Journal, Techfest website launch](https://www.freepressjournal.in/amp/education/website-and-theme-launch-of-iit-bombays-upcoming-techfest) |
| The University of Mumbai has roughly 5.5–7 lakh students across 700+ affiliated colleges, so 3,500 attendees is under 1% of that pool and 60 partner colleges is under a tenth of the colleges | [Wikipedia: University of Mumbai](https://en.wikipedia.org/wiki/University_of_Mumbai) (549,000+ students; 711 colleges as of 2013); [Times Higher Education profile](https://www.timeshighereducation.com/world-university-rankings/university-mumbai) (700,000+ students, about 800 affiliates) |
| Azeotropy (IIT Bombay ChemE fest) gets about 400–600 students a year from 60+ contacted colleges, uses one college ambassador per college, spends nothing on ads or creators, and students pay their own travel and stay | My own experience as an Azeotropy coordinator (approximate, not audited) |

### 2025 results by channel (from the dataset)
| Campaign | Spend | Identified | Registered | Attended | Reg. rate | Show-up | ₹ per attendee |
|---|---:|---:|---:|---:|---:|---:|---:|
| Student Referrals | 19,000 | 410 | 350 | 275 | 85% | 79% | 69 |
| Organic Search | 14,000 | 290 | 250 | 195 | 86% | 78% | 72 |
| College Partnerships | 31,000 | 500 | 450 | 385 | 90% | 86% | 81 |
| Community Groups | 16,000 | 250 | 200 | 165 | 80% | 82% | 97 |
| Campus Ambassadors | 42,000 | 600 | 520 | 390 | 87% | 75% | 108 |
| Paid Social | 93,000 | 960 | 680 | 340 | 71% | 50% | 274 |
| Creator Partners | 59,000 | 490 | 350 | 175 | 71% | 50% | 337 |
| Walk-ins | 0 | 125 | – | 125 | – | – | – |
| **Total** | **2,74,000** | **3,625** | **2,800** | **2,050** | | **73%** | **134** |

### Assumptions (not in the data)
| Assumption | Value | Why |
|---|---|---|
| City | Mumbai | Hundreds of colleges within commuting distance by local train, so no travel/stay barrier (the main barrier seen at Azeotropy) |
| Budget | ₹3,00,000 (₹2.9L channels + ₹10k reminders) | Same as the revised 2025 plan |
| Venue capacity | ~4,000 unique visitors over 2 days | Must sit above the stretch target |
| Channel ceilings (base) | 1.5× 2025 reach for peer channels | Peer channels can't scale forever |
| Partner colleges in 2025 | ~25 (≈20 people reached each) | Not in data; used to size the 60-college stretch |
| Stretch show-up lift | +4 to +10 percentage points per channel | Reminders, group check-in, ambassador turnout targets |
| Walk-ins | 125 base, 200 stretch | 2025 had 125 |
| Bet 5 cost | ~₹15k from the event budget | Not marketing spend |

---

## 4. Detailed calculations (Slide 1)

For each channel:

```
people reached = min(budget ÷ cost per identified person, ceiling)
registrations  = people reached × registration rate
attendees      = registrations × show-up rate
```

2025 cost per identified person: referrals ₹46, organic ₹48, college ₹62, community ₹64, ambassadors ₹70, paid ₹97, creators ₹120.

**Base case** (2025 rates, new budget split):

| Channel | Budget | Reached | Registered | Attended |
|---|---:|---:|---:|---:|
| College Partnerships | 46,500 | 750 | 675 | 580 |
| Student Referrals | 28,500 | 615 | 523 | 413 |
| Campus Ambassadors | 63,000 | 900 | 783 | 587 |
| Community Groups | 24,000 | 375 | 300 | 246 |
| Organic Search | 18,000 | 373 | 320 | 250 |
| Paid Social | 90,000 | 928 | 659 | 329 |
| Creator Partners | 20,000 | 167 | 118 | 59 |
| Walk-ins | – | | | 125 |
| **Total** | **2,90,000** | **≈4,100** | **≈3,380** | **≈2,590** |

**Stretch** (higher ceilings for college/referral/ambassador channels, show-up lifts, creators cut, paid ₹36.2k): **≈3,494** attendees (4,600 reached, 3,940 registered, 200 walk-ins).
Cost per attendee: ₹134 (2025) → ₹112 (base) → ₹83 (stretch).

**Range (if the stretch only half works):** half the college-network gain (+313 instead of +626) and no show-up lift (−216): 3,494 − 313 − 216 ≈ **3,000** attendees. So the realistic outcomes are about 2,600 (base), about 3,000 (half the stretch) and about 3,500 (full stretch).

**Bet contributions (Slide 2)**, adding one change at a time from base to stretch:
college network +626, show-up nudges +216, referral rewards +191, organic +51, paid shrink and creator cut −256, extra walk-ins +75 → total +903 (2,590 → ≈3,494).

The model script is in `model/model.py`.

---

## 5. Prioritization framework (Slide 2)

ICE: Impact, Confidence, Ease, each 1–10, averaged.

| Bet | Impact | Confidence | Ease | ICE |
|---|---:|---:|---:|---:|
| 1. College network (60 colleges + ambassadors) | 9 | 8 | 6 | 7.7 |
| 2. Show-up nudges (WhatsApp reminders, group check-in) | 5 | 8 | 9 | 7.3 |
| 3. Referral rewards | 5 | 7 | 8 | 6.7 |
| 4. Smaller, smarter ads (retargeting only) | 4 | 7 | 8 | 6.3 |
| 5. Family evening pilot (Techfest lesson) | 6 | 3 | 4 | 4.3 |

**Rejected alternatives, and why:**
- **Creator campaigns at scale:** ₹337 per attendee in 2025, and half of their registrants never came.
- **Free meals to lift turnout:** at ₹500–700 a plate (Azeotropy's caterer cost), a free meal costs more than bringing a person in through any peer channel (₹70–110). Better: food brands pay for stall space and sell at subsidised student prices, which turns a cost into income.
- **Celebrity headliner:** a large fee and a crowd-safety risk without a tested venue. Revisit only if the family evening pilot (bet 5) proves demand and space.

Overlap: ambassadors and referrals share people, so attendees are counted once by first source. Show-up nudges multiply every other bet.

---

## 6. The AI analyst — how it works

- The browser builds a JSON snapshot of the **current** app state (after edits, at the selected date): totals, targets in force, per-campaign metrics and health flags, daily totals, weekly spend and registrations per campaign, tasks, assumptions, data-quality counts, and a list of things **not** in the dataset.
- `api/chat.js` (a Vercel serverless function) sends that snapshot plus strict rules to **Groq**. Main model: `GROQ_MODEL` (`openai/gpt-oss-120b`). Backup: `GROQ_FALLBACK_MODEL` (`openai/gpt-oss-20b`). If no Groq key is set it uses Google Gemini instead (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`). API keys stay on the server.
- **Exact arithmetic:** costs, rates and totals are precomputed by the app and sent in the snapshot, so the model rarely has to calculate. With Gemini it can also run Python (code execution), added after testing showed one division slip. On Groq the code tool is off by default (`GROQ_CODE_EXECUTION=on` enables it), because it re-sends the context and the free tier has small per-minute token limits.
- **Rules:** answer only from the data, show the key calculation, say "the data can't answer this" when it can't, respect the as-of date (no attendance before the event), keep answers under about 120 words, and propose tasks in a structured block.
- **Insight to action:** task blocks appear as cards with **Add to tasks** / **Dismiss**. Nothing is saved without the user's click.
- **Reliability:** if the model is busy it retries and switches to the backup model; if a rate limit is hit it goes straight to the backup once, then stops and shows a plain message. Technical details go only to the server logs, so no infrastructure details are shown to users. The analyst is also told never to name its model or provider. The whole request has a 100-second budget inside Vercel's 120-second limit, so the user always gets a clear message rather than a broken page.
- **Small requests:** the snapshot is sent as compact tables (about 7,000 characters, less than half the first version), replies are capped at 1,500 tokens with low reasoning effort, and only the last 6 messages are sent. This keeps each request inside free-tier per-minute token limits while follow-up questions still work.

---

## 7. Testing, and what it changed

| Test | Result | What I changed |
|---|---|---|
| Dashboard numbers vs an independent pandas calculation (final and 1 March) | Exact match: 3,625 identified, 2,800 registered, 2,050 attended, ₹2,74,000 spent; per-campaign figures match | – |
| "Which campaigns should we scale, change or stop?" at 1 March | Correct for all 7 campaigns, e.g. Creator Partners ₹24,400 ÷ 111 = ₹220 (red); used the targets in force that day | – |
| Same question at Final | Correct: 5 green, 2 red, e.g. Paid Social ₹93,000 ÷ 340 = ₹274 | – |
| "Where is the biggest bottleneck?" | Right conclusion (paid channels' show-up), but one division was wrong (said 81.4%, true 1,410 ÷ 1,770 = 79.7%) and it used LaTeX symbols | Added code execution for arithmetic, a plain-text rule, and a LaTeX clean-up in the page |
| "Which college brought the most attendees?" | Said the data can't answer, named the missing field, offered the closest campaign-level view (correct numbers) | – |
| Suggested task → **Add to tasks** | Saved in Tasks as "AI analyst (confirmed)" | Added the **+ Task** button so the same flow works without AI |
| Repeated questions on the free tier | Some requests failed with "high demand" / quota errors, and one long answer most likely hit the time limit (Safari showed a cryptic error) | Retries, a backup model, quota detection, a 100 s time budget, clear error messages, shorter answers, and a switch to Groq |
| Changing spend, targets and a registration status in the Data editor | Every card, chart and campaign flag updates; reset restores the original | – |
| Cloud saving: edit in one browser, open in a different browser | The edit appears in the second browser; a separate workspace starts fresh; with Supabase switched off the app falls back to browser saving | Moved from browser-only saving to Supabase |
| Switched the AI analyst to Groq (GPT-OSS 120B) with a compact snapshot | College, bottleneck and scale/stop questions all answered correctly (e.g. 340 ÷ 680 = 50%, ₹93,000 ÷ 340 = ₹274), each within the free per-minute token limit | Snapshot cut from about 16,000 to 7,200 characters, replies capped, code tool off on Groq |

---

## 8. Setup

1. Get a free Groq API key at [GroqCloud](https://console.groq.com) (or a Gemini key at [Google AI Studio](https://aistudio.google.com)).
2. Put this folder in a GitHub repository.
3. On [Vercel](https://vercel.com), **Add New → Project →** import the repository (framework preset: Other; no build command).
4. In the project's **Settings → Environment Variables**, add `GROQ_API_KEY` (optional: `GROQ_MODEL`, `GROQ_FALLBACK_MODEL`; defaults `openai/gpt-oss-120b` and `openai/gpt-oss-20b`). Gemini is used only if no Groq key is set.
5. For cloud saving, create a free [Supabase](https://supabase.com) project and run this in its SQL editor:
   ```sql
   create table if not exists app_state (
     workspace text primary key,
     state jsonb not null,
     updated_at timestamptz not null default now()
   );
   alter table app_state enable row level security;
   grant usage on schema public to service_role;
   grant select, insert, update, delete on table public.app_state to service_role;
   ```
   (No policies are added, so only the server, using the service key, can read or write. Newer Supabase projects also need the two grant lines; without them the app shows "Saved in this browser only".) Then add `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (the secret key: `sb_secret_…`, or the legacy `service_role` key) to Vercel's environment variables and redeploy.

Files: `public/` (static app: `index.html`, `app.js`, `metrics.js`, `styles.css`, `data.json`, bundled Chart.js), `api/chat.js` (serverless AI function), `api/state.js` (serverless save/load to Supabase), `model/` (Python scripts for the data conversion and the Slide 1 model).
To refresh the data from the Excel file: `python model/prep.py Attendee_Dataset.xlsx public/data.json`.

---

## 9. Tools used

| Tool | Plan | Used for |
|---|---|---|
| Claude (Anthropic), claude.ai | Pro | Helped write the app code, analysis scripts and slide drafts; I reviewed, directed and checked the numbers |
| Python + pandas | Free | Data cleaning check and the Slide 1 model |
| Chart.js 4.4.1 (MIT) | Free, bundled unmodified | Charts |
| Groq API (GPT-OSS 120B / 20B) | Free tier | AI analyst |
| Google Gemini API via AI Studio | Free tier | Earlier AI analyst; kept as a fallback |
| Vercel | Free (Hobby) | Hosting and the serverless functions |
| Supabase | Free | Database for saved edits and tasks |
| GitHub | Free | Code hosting |

No templates were reused; the app is plain HTML, CSS and JavaScript.

---

## 10. Known limitations

- **One shared copy per workspace**: everyone using the same link edits the same data, and the last save wins (no live merging of simultaneous edits). Use `?workspace=yourname` for a private copy, or "Reset to original data" to start over. The app re-reads the cloud copy when you return to the tab.
- **Per-campaign budgets are not in the source data**: they default to actual 2025 spend and are editable.
- **New campaigns are simulated**: you can add spend and activity for them, but they have no person-level records, so they show no identified people, registrations or attendees.
- **Projection is simple**: confirmed registrations × one show-up rate. It doesn't model registrations still to come.
- **Free AI quota**: the analyst runs on Groq's free tier, which limits requests and tokens per minute and per day. When the quota is used up, the chat says so; the dashboard, flags and **+ Task** button keep working. A paid key would remove this limit.
- **AI can make mistakes**: it shows its calculations so they can be checked, and the dashboard numbers are always the source of truth.
- **Synthetic data**: the 2025 dataset is fictional, and the Azeotropy numbers are approximate personal knowledge.
