// Serverless function (Vercel): loads and saves the dashboard's editable state in Supabase.
// The Supabase service key stays on the server (environment variables), never in the browser.
//
// Table (create once in Supabase → SQL editor):
//   create table if not exists app_state (
//     workspace text primary key,
//     state jsonb not null,
//     updated_at timestamptz not null default now()
//   );
//   alter table app_state enable row level security;   -- no policies: only this server can read/write

const MAX_BYTES = 3 * 1024 * 1024;

module.exports = async function handler(req, res) {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_KEY || "";
  if (!url || !key) {
    console.error("state: SUPABASE_URL or SUPABASE_SERVICE_KEY is missing");
    res.status(501).json({ error: "Cloud saving is not available." });
    return;
  }
  // Older "service_role" keys are JWTs (start with "eyJ") and also go in the Authorization header.
  // Newer "sb_secret_..." keys go only in the apikey header.
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.indexOf("eyJ") === 0) headers.Authorization = "Bearer " + key;

  const pickWorkspace = function (w) {
    w = String(w || "main").toLowerCase();
    return /^[a-z0-9-]{1,40}$/.test(w) ? w : null;
  };

  try {
    if (req.method === "GET") {
      const ws = pickWorkspace(req.query && req.query.workspace);
      if (!ws) { res.status(400).json({ error: "Bad workspace name" }); return; }
      const r = await fetch(url + "/rest/v1/app_state?workspace=eq." + encodeURIComponent(ws) + "&select=state,updated_at", { headers: headers });
      const rows = await r.json().catch(function () { return null; });
      if (!r.ok || !Array.isArray(rows)) {
        console.error("state: read failed", r.status, rows && rows.message);
        res.status(502).json({ error: "Couldn't load saved data. Please try again." });
        return;
      }
      res.status(200).json(rows.length ? { state: rows[0].state, updated_at: rows[0].updated_at } : { state: null });
      return;
    }

    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const ws = pickWorkspace(body && body.workspace);
      const state = body && body.state;
      if (!ws || !state || typeof state !== "object" || state.version !== 1) {
        res.status(400).json({ error: "Bad request" });
        return;
      }
      const payload = JSON.stringify([{ workspace: ws, state: state, updated_at: new Date().toISOString() }]);
      if (payload.length > MAX_BYTES) { res.status(413).json({ error: "Data too large to save" }); return; }
      const r = await fetch(url + "/rest/v1/app_state?on_conflict=workspace", {
        method: "POST",
        headers: Object.assign({ Prefer: "resolution=merge-duplicates,return=representation" }, headers),
        body: payload,
      });
      const rows = await r.json().catch(function () { return null; });
      if (!r.ok) {
        console.error("state: write failed", r.status, rows && rows.message);
        res.status(502).json({ error: "Couldn't save. Please try again." });
        return;
      }
      res.status(200).json({ ok: true, updated_at: Array.isArray(rows) && rows[0] ? rows[0].updated_at : null });
      return;
    }

    res.status(405).json({ error: "Use GET or POST" });
  } catch (e) {
    console.error("state: unexpected error", e);
    res.status(500).json({ error: "Something went wrong while saving. Please try again." });
  }
};
