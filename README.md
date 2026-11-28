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
| **Support decisions**: scale / change / stop | Each campaign gets a Scale / Change / Stop-or-shrink recommendation from its thresholds; the AI analyst explains and ranks with numbers |
| **Manage execution**: campaigns, tasks, owners, deadlines | Editable owner, status, budget and notes per campaign; add new (simulated) campaigns; task tracker with owner, due date, priority, status |
| **Changes update analytics** | Edit daily spend and activity, targets, or a registration's status in the **Data editor**: every chart, KPI and AI answer recalculates instantly |
| **Persistent changes** | Saved automatically in the browser (localStorage). Export / import as JSON. "Reset to original data" restores the source dataset |
| **AI analyst** | Right-hand panel. Reads the live app data on every question, shows calculations, separates evidence from assumptions, says when the data can't answer, and proposes tasks that are saved **only after you click "Add to tasks"** |

### Demonstrated workflow (insight → action)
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
- **Spend** = net INR (2 ledger credits of −₹2,000 and −₹500 included). Final: **₹2,74,000** of the ₹3,00,000 revised budget.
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
| Rejected: creator campaigns at scale | | | | ₹337 per attendee, 50% show-up |

Overlap: ambassadors and referrals share people, so attendees are counted once by first source. Show-up nudges multiply every other bet.

---

## 6. The AI analyst — how it works

- The browser builds a JSON snapshot of the **current** app state (after edits, at the selected date): totals, targets in force, per-campaign metrics and health flags, daily totals, weekly spend and registrations per campaign, tasks, assumptions, data-quality counts, and a list of things **not** in the dataset.
- `api/chat.js` (a Vercel serverless function) sends that snapshot plus strict rules to **Google Gemini** (`gemini-3.8-flash`, set with the `GEMINI_MODEL` environment variable). If Gemini is busy, the function retries up to 3 times. The API key stays on the server.
- Rules: answer only from the data, show calculations, label evidence vs assumptions, say "the data can't answer this" when it can't, respect the as-of date (no attendance before the event), and propose tasks in a structured block.
- Task blocks show up as cards with **Add to tasks** / **Dismiss**. Nothing is saved without the user's click.
- The last 12 messages are sent each time, so follow-up questions work.

### Test questions used
- "Which campaigns should we scale, change or stop?" (diagnosis + recommendation)
- "Why did Paid Social cost so much per attendee? Show the calculation." (calculation)
- "And what if we moved half its budget to referrals?" (follow-up, labelled as an estimate)
- "Are we on track for the visitor target?" at 1 Mar vs Final (as-of date handling)
- Change Paid Social spend in the Data editor, then ask again (changed data)
- "Which college brought the most attendees?" / "What was the gender split?" (should say the data can't answer)
- "Create tasks for the two biggest problems." (task creation with confirmation)

---

## 7. Setup

1. Get a free Gemini API key at [Google AI Studio](https://aistudio.google.com).
2. Put this folder in a GitHub repository.
3. On [Vercel](https://vercel.com), **Add New → Project →** import the repository (framework preset: Other; no build command).
4. In the project's **Settings → Environment Variables**, add `GEMINI_API_KEY` and `GEMINI_MODEL` = `gemini-3.8-flash`. Redeploy.

Files: `public/` (static app: `index.html`, `app.js`, `metrics.js`, `styles.css`, `data.json`, bundled Chart.js), `api/chat.js` (serverless AI function), `model/` (Python scripts for the data conversion and the Slide 1 model).
To refresh the data from the Excel file: `python model/prep.py Attendee_Dataset.xlsx public/data.json`.

---

## 8. Tools used

| Tool | Plan | Used for |
|---|---|---|
| Claude (Anthropic), claude.ai | _your plan_ | Helped write the app code, analysis scripts and slide drafts; I reviewed, directed and checked the numbers |
| Python + pandas | Free | Data cleaning check and the Slide 1 model |
| Chart.js 4.4.1 (MIT) | Free, bundled unmodified | Charts |
| Google Gemini API via AI Studio | Free tier | AI analyst |
| Vercel | Free (Hobby) | Hosting and the serverless function |
| GitHub | Free | Code hosting |

No templates were reused; the app is plain HTML, CSS and JavaScript.

---

## 9. Known limitations

- **Saved per browser**: edits and tasks live in the browser's local storage, not a shared database. A reviewer sees their own copy, starting from the original data. Use Export / Import to move data. Next step: Supabase for shared, multi-user storage.
- **Per-campaign budgets are not in the source data**: they default to actual 2025 spend and are editable.
- **New campaigns are simulated**: you can add spend and activity for them, but they have no person-level records, so they show no identified people, registrations or attendees.
- **Projection is simple**: confirmed registrations × one show-up rate. It doesn't model registrations still to come.
- **AI can make mistakes**: it is instructed to show its calculations so they can be checked, and the dashboard numbers are always the source of truth. The free Gemini tier has rate limits.
- **Synthetic data**: the 2025 dataset is fictional, and the Azeotropy numbers are approximate personal knowledge.
