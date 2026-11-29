// Serverless function (Vercel) that sends the user's question + the CURRENT app data to the AI model (Groq or Gemini).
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
12. ARITHMETIC: prefer numbers already in APP_DATA (costs, rates and totals are precomputed). If you must derive a number, use the code tool when available;
    otherwise compute carefully and double-check every division and sum. Tables are given as column lists plus rows. Registration rate = registered ÷ (identified people minus walk-ins), because walk-ins could not register.
13. Never mention which AI model, company, database or hosting runs this app. If asked, say you are the Growth Center's AI analyst.
`;

// Which AI provider to use: Groq if GROQ_API_KEY is set, otherwise Gemini.
function providerConfig() {
  if (process.env.GROQ_API_KEY) {
    return {
      name: "groq", key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      fallback: process.env.GROQ_FALLBACK_MODEL || "openai/gpt-oss-20b",
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      name: "gemini", key: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
      fallback: process.env.GEMINI_FALLBACK_MODEL || "",
    };
  }
  return null;
}

// One request to the chosen provider. Returns { r, j, text } where r has ok/status.
async function callModel(cfg, model, systemText, messages, withTools, signal) {
  if (cfg.name === "groq") {
    const body = {
      model: model,
      messages: [{ role: "system", content: systemText }].concat(messages.map(function (m) {
        return { role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 4000) };
      })),
      temperature: 0.2,
      max_completion_tokens: 1500,   // answers are short; keeps each request inside small per-minute token limits
    };
    if (/gpt-oss/.test(model)) body.reasoning_effort = "low";
    if (withTools) body.tools = [{ type: "code_interpreter" }];   // Python on the provider's servers, for exact maths
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
      body: JSON.stringify(body), signal: signal,
    });
    const j = await r.json().catch(function () { return {}; });
    const msg = j.choices && j.choices[0] && j.choices[0].message;
    return { r: r, j: j, text: (msg && msg.content ? String(msg.content) : "").trim() };
  }
  // Gemini
  const o = {
    system_instruction: { parts: [{ text: systemText }] },
    contents: messages.map(function (m) {
      return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "").slice(0, 4000) }] };
    }),
    generationConfig: { temperature: 0.2, maxOutputTokens: 8192 },
  };
  if (withTools) o.tools = [{ code_execution: {} }];
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.key },
    body: JSON.stringify(o), signal: signal,
  });
  const j = await r.json().catch(function () { return {}; });
  const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  return { r: r, j: j, text: parts.map(function (p) { return p.text || ""; }).join("").trim() };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST" });
    return;
  }
  const cfg = providerConfig();
  if (!cfg) {
    console.error("chat: no AI key configured (GROQ_API_KEY or GEMINI_API_KEY)");
    res.status(500).json({ error: "The AI analyst isn't available right now." });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const messages = Array.isArray(body && body.messages) ? body.messages.slice(-6) : [];   // last 6 turns keep follow-ups working and requests small
  const appData = body && body.appData ? body.appData : {};
  if (!messages.length) {
    res.status(400).json({ error: "No message" });
    return;
  }
  const systemText = SYSTEM_RULES + "\nAPP_DATA:\n" + JSON.stringify(appData);

  try {
    // Code tool: on for Gemini; off for Groq unless GROQ_CODE_EXECUTION=on (it re-sends the context and can exceed per-minute token limits)
    let useTools = cfg.name === "groq" ? process.env.GROQ_CODE_EXECUTION === "on"
                                        : (process.env.AI_CODE_EXECUTION !== "off" && process.env.GEMINI_CODE_EXECUTION !== "off");
    const msgOf = function (data) { return String((data && data.error && (data.error.message || data.error)) || ""); };
    // limit reached: retrying the same model only burns more quota
    const isQuota = function (status, data) { return status === 429 || /quota|exhausted|rate limit|per day|per minute|tokens per/i.test(msgOf(data)); };
    const isBusy = function (status, data) {
      if (isQuota(status, data)) return false;
      return [500, 502, 503, 504].indexOf(status) !== -1 || /demand|overload|unavailable|try again|capacity/i.test(msgOf(data));
    };
    let out = null, usedModel = cfg.model;
    const waits = [0, 2000, 4000, 6000];
    const started = Date.now();
    const BUDGET_MS = 100000;          // stop well before Vercel's limit (vercel.json maxDuration = 120 s)
    for (let attempt = 0; attempt < waits.length; attempt++) {
      if (waits[attempt]) await new Promise(function (ok) { setTimeout(ok, waits[attempt]); });
      const left = BUDGET_MS - (Date.now() - started);
      if (left < 8000) break;          // not enough time for another try
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, Math.min(55000, left));
      usedModel = (attempt >= 2 && cfg.fallback) ? cfg.fallback : cfg.model;
      out = await callModel(cfg, usedModel, systemText, messages, useTools, ctrl.signal).catch(function () {
        return { r: { ok: false, status: 504 }, j: { error: { message: "timed out, try again" } }, text: "" };
      });
      clearTimeout(timer);
      const r = out.r, j = out.j;
      if (!r.ok && r.status === 400 && useTools && !isBusy(r.status, j) && !isQuota(r.status, j)) {   // model can't use the code tool: retry without it
        useTools = false; attempt--; continue;
      }
      if (r.ok) break;
      if (isQuota(r.status, j) && cfg.fallback && usedModel !== cfg.fallback) { attempt = 1; continue; }  // limit hit: jump straight to the backup model once
      if (!isBusy(r.status, j)) break;
    }
    if (!out || !out.r.ok) {
      if (!out) { res.status(504).json({ error: "The AI analyst took too long to answer. Please ask again." }); return; }
      console.error("chat: model request failed", cfg.name, usedModel, out.r.status, msgOf(out.j));   // details stay in the server logs
      let msg;
      if (isQuota(out.r.status, out.j)) msg = "The AI analyst has reached its usage limit for now. Please try again in a minute. The dashboard and + Task buttons still work.";
      else if (isBusy(out.r.status, out.j)) msg = "The AI analyst is busy right now. Please wait a minute and ask again.";
      else msg = "The AI analyst couldn't answer that. Please try again.";
      res.status(502).json({ error: msg });
      return;
    }
    res.status(200).json({ reply: out.text || "I couldn't produce an answer. Please try rephrasing." });
  } catch (e) {
    console.error("chat: unexpected error", e);
    res.status(500).json({ error: "The AI analyst couldn't answer that. Please try again." });
  }
};
