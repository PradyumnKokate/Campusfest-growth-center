// Serverless function (Vercel) that sends the user's question + the CURRENT app data to Gemini.
// The API key stays on the server (environment variable), never in the browser.

const SYSTEM_RULES = `
You are the AI Growth Analyst inside "CampusFest Growth Center", the command center for growing ATTENDANCE at CampusFest
(a fictional 2-day college festival, 12-13 April 2025; plan for the next edition in Mumbai).

You receive a JSON snapshot called APP_DATA, computed by the app from the live (possibly user-edited) data, "as of" a selected date.
Rules:
1. Answer ONLY from APP_DATA. Never use outside or generic marketing knowledge as if it were data. If you add general advice, label it "General advice, not from our data".
2. Show calculations for every number you derive, e.g. "₹93,000 ÷ 340 = ₹274". Round sensibly. Use ₹ and Indian number formatting.
3. Separate EVIDENCE (numbers in APP_DATA) from ASSUMPTIONS (anything in APP_DATA.assumptions, or your own reasoning). Say which is which.
4. If the data cannot answer the question (e.g. age, gender, college names, city, satisfaction, revenue, anything not in APP_DATA), say clearly
   "The data can't answer this", say what data would be needed, and offer the closest thing the data CAN show.
5. Respect the as-of date: before the event starts (12 April 2025), attendance is not known yet; use projections and say they are projections.
6. Definitions (already applied in APP_DATA): duplicates removed by ID; only external people count; an attendee is a distinct external person
   with an admitted AND verified check-in; registered = distinct external people with a registration (any current status);
   status = latest status version on or before the as-of date; spend = net (credits are negative); targets = version in force at the as-of date.
7. When diagnosing, compare campaigns on cost per identified person, cost per registration, cost per attendee, registration rate and show-up rate,
   and use the health flags and thresholds in APP_DATA (green = scale, amber = change, red = stop/shrink).
8. Recommendations must cite the numbers behind them. At most 3 actions.
9. To turn a recommendation into a trackable task, add one block per task at the END of your answer, exactly like:
\`\`\`task
{"title": "...", "campaign": "<campaign name or General>", "owner": "<owner name from APP_DATA or Unassigned>", "due": "YYYY-MM-DD", "priority": "High|Medium|Low", "reason": "one line with the supporting numbers"}
\`\`\`
   Only propose tasks when the user asks for actions/tasks or when an action is clearly useful. The user must confirm before tasks are saved — say so.
   Never claim a task was created.
10. BE SHORT: under 120 words unless the user asks for detail. Start with a one-line direct answer, then at most 4 bullets.
    Show only the key calculation for each number (one line each). No headings, no horizontal rules, no long "Evidence vs Assumptions" section:
    instead end with one short line starting "Assumption:" only if you used one. Plain English.
11. FORMAT: never use LaTeX or $ signs for maths. Write maths as plain text, e.g. "1,410 ÷ 1,770 = 79.7%", "→", "×". Use **bold** sparingly.
12. ARITHMETIC: use the code execution tool (Python) to compute any number you derive, and double-check every division and sum before answering.
    Prefer numbers already in APP_DATA. Registration rate = registered ÷ (identified people minus walk-ins), because walk-ins could not register.
13. Never mention which AI model, company, database or hosting runs this app. If asked, say you are the Growth Center's AI analyst.
`;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST" });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.error("chat: GEMINI_API_KEY is missing");
    res.status(500).json({ error: "The AI analyst isn't available right now." });
    return;
  }
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const messages = Array.isArray(body && body.messages) ? body.messages.slice(-12) : [];
  const appData = body && body.appData ? body.appData : {};
  if (!messages.length) {
    res.status(400).json({ error: "No message" });
    return;
  }

  const systemText = SYSTEM_RULES + "\nAPP_DATA:\n" + JSON.stringify(appData);
  const contents = messages.map(function (m) {
    return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "").slice(0, 4000) }] };
  });

  try {
    const body = function (withTools) {
      const o = {
        system_instruction: { parts: [{ text: systemText }] },
        contents: contents,
        generationConfig: { temperature: 0.2, maxOutputTokens: 8192 },
      };
      if (withTools) o.tools = [{ code_execution: {} }];   // lets the model run Python for exact calculations
      return JSON.stringify(o);
    };
    let useTools = process.env.GEMINI_CODE_EXECUTION !== "off";
    // Retry when Gemini is busy. After two tries on the main model, switch to the backup model if one is set.
    const fallback = process.env.GEMINI_FALLBACK_MODEL || "";
    const msgOf = function (data) { return String((data && data.error && data.error.message) || ""); };
    // quota used up: retrying only burns more quota, so stop immediately
    const isQuota = function (status, data) { return /quota|exhausted|rate limit|per day|per minute/i.test(msgOf(data)); };
    const isBusy = function (status, data) {
      if (isQuota(status, data)) return false;
      return [500, 502, 503, 504].indexOf(status) !== -1 || /demand|overload|unavailable|try again/i.test(msgOf(data));
    };
    let r, j, usedModel = model;
    const waits = [0, 2000, 4000, 6000];
    const started = Date.now();
    const BUDGET_MS = 100000;          // stop well before Vercel's limit (vercel.json maxDuration = 120 s)
    for (let attempt = 0; attempt < waits.length; attempt++) {
      if (waits[attempt]) await new Promise(function (ok) { setTimeout(ok, waits[attempt]); });
      const left = BUDGET_MS - (Date.now() - started);
      if (left < 8000) break;          // not enough time for another try
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, Math.min(55000, left));
      usedModel = (attempt >= 2 && fallback) ? fallback : model;
      const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(usedModel) + ":generateContent";
      r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: body(useTools),
        signal: ctrl.signal,
      }).catch(function (e) {
        return { ok: false, status: 504, json: async function () { return { error: { message: "timed out, try again" } }; } };
      });
      clearTimeout(timer);
      j = await r.json().catch(function () { return {}; });
      if (!r.ok && r.status === 400 && useTools && !isBusy(r.status, j)) {   // model doesn't support code execution: retry without it
        useTools = false; attempt--; continue;
      }
      if (r.ok) break;
      if (isQuota(r.status, j) && fallback && usedModel !== fallback) { attempt = 1; continue; }  // quota hit: jump straight to the backup model once
      if (!isBusy(r.status, j)) break;
    }
    if (!r || !r.ok) {
      if (!r) { res.status(504).json({ error: "The AI took too long to answer. Please ask again." }); return; }
      console.error("chat: model request failed", usedModel, r.status, msgOf(j));   // details stay in the server logs
      let msg;
      if (isQuota(r.status, j)) msg = "The AI analyst has reached its usage limit for now. Please try again later. The dashboard and + Task buttons still work.";
      else if (isBusy(r.status, j)) msg = "The AI analyst is busy right now. Please wait a minute and ask again.";
      else msg = "The AI analyst couldn't answer that. Please try again.";
      res.status(502).json({ error: msg });
      return;
    }
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    const text = parts.map(function (p) { return p.text || ""; }).join("").trim();
    res.status(200).json({ reply: text || "I couldn't produce an answer. Please try rephrasing." });
  } catch (e) {
    console.error("chat: unexpected error", e);
    res.status(500).json({ error: "The AI analyst couldn't answer that. Please try again." });
  }
};
