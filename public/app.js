/* CampusFest Growth Center: UI, persistence and chat. Plain JavaScript, no build step. */
(function () {
  "use strict";
  const STORE_KEY = "campusfest_growth_center_v1";
  let RAW, BASE, STATE, RESULT;
  let asOf = "2025-04-20";
  let chatHistory = [];
  const charts = {};

  // ---------- formatting ----------
  const inr = (n) => n == null ? "–" : "₹" + Math.round(n).toLocaleString("en-IN");
  const num = (n) => n == null ? "–" : Math.round(n).toLocaleString("en-IN");
  const pct = (x) => x == null ? "–" : (x * 100).toFixed(1) + "%";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const $ = (id) => document.getElementById(id);

  // ---------- persistence ----------
  // Workspace: "main" by default; "?workspace=name" in the link gives a separate saved copy.
  const WS = (new URLSearchParams(location.search).get("workspace") || "main").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "main";
  const LOCAL_KEY = WS === "main" ? STORE_KEY : STORE_KEY + ":" + WS;
  let cloud = false, saveTimer = null, pending = false, lastSync = null;
  let dataUnlocked = false;   // Data editor starts locked on every visit

  function setSync(text, cls) {
    const el = $("syncStatus"); if (!el) return;
    el.textContent = text; el.className = "sync small " + (cls || "");
  }
  function cloudLabel() { return "☁ Saved to cloud" + (WS !== "main" ? " (workspace: " + WS + ")" : ""); }
  function saveLocal() {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(STATE)); } catch (e) { console.warn("Could not save", e); }
  }
  function save() {
    saveLocal();
    if (!cloud) return;
    pending = true;
    setSync("Saving…", "");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(pushCloud, 800);   // wait for a pause in edits, then save once
  }
  async function pushCloud() {
    try {
      const r = await fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace: WS, state: STATE }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || r.status);
      lastSync = j.updated_at || lastSync;
      setSync(cloudLabel(), "ok");
    } catch (e) {
      setSync("⚠ Cloud save failed, saved in this browser", "warn");
      console.warn("Cloud save failed", e);
    } finally { pending = false; }
  }
  async function loadCloud() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch("/api/state?workspace=" + encodeURIComponent(WS), { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) return null;
      const j = await r.json();
      return { state: j.state, updated_at: j.updated_at };
    } catch (e) { return null; }
  }
  function load() {
    try {
      const s = localStorage.getItem(LOCAL_KEY);
      if (s) return JSON.parse(s);
    } catch (e) { /* ignore */ }
    return null;
  }
  function seedTasks() {
    return [
      { id: "T1", title: "Pilot college network with 10 partner colleges and one ambassador each", campaign: "College Partnerships", owner: "Meera Iyer", due: "2027-01-31", priority: "High", status: "To do", source: "Plan (Slide 2)", reason: "Bet 1: needs 20+ people reached per college in 2 weeks" },
      { id: "T2", title: "Set up WhatsApp reminders (T-7, T-1, morning of) and split test on half of registrants", campaign: "General", owner: "Dev Malhotra", due: "2027-02-15", priority: "High", status: "To do", source: "Plan (Slide 2)", reason: "Bet 2: 875 of 2,800 registrants did not attend in 2025" },
      { id: "T3", title: "Cut creator spend and move paid social to retargeting only", campaign: "Paid Social", owner: "Arjun Verma", due: "2027-02-01", priority: "Medium", status: "To do", source: "Plan (Slide 2)", reason: "Paid ₹274 and creators ₹337 per attendee in 2025" },
    ];
  }

  // ---------- startup ----------
  async function init() {
    RAW = await (await fetch("data.json")).json();
    BASE = Metrics.prepare(RAW);
    setSync("Loading…", "");
    const fromCloud = await loadCloud();
    if (fromCloud) {
      cloud = true;
      if (fromCloud.state && fromCloud.state.version === 1) {
        STATE = fromCloud.state; lastSync = fromCloud.updated_at; saveLocal();
        setSync(cloudLabel(), "ok");
      } else {
        STATE = load();
        if (!STATE || STATE.version !== 1) { STATE = Metrics.initialState(RAW, BASE); STATE.tasks = seedTasks(); }
        save();   // first save creates this workspace in the cloud
      }
    } else {
      STATE = load();
      if (!STATE || STATE.version !== 1) { STATE = Metrics.initialState(RAW, BASE); STATE.tasks = seedTasks(); }
      saveLocal();
      setSync("Saved in this browser only", "warn");
    }
    // pick up changes made by someone else when you come back to the tab
    window.addEventListener("focus", async () => {
      if (!cloud || pending) return;
      const r = await loadCloud();
      if (r && r.state && r.state.version === 1 && r.updated_at && r.updated_at !== lastSync) {
        STATE = r.state; lastSync = r.updated_at; saveLocal(); render();
        setSync(cloudLabel() + ", refreshed", "ok");
      }
    });
    $("asof").min = RAW.event.history_start;
    $("asof").max = RAW.event.history_end;
    $("asof").value = asOf;
    Chart.defaults.color = "#5d6f88";
    Chart.defaults.borderColor = "rgba(27,42,65,0.08)";
    Chart.defaults.font.family = '"Segoe UI", -apple-system, Roboto, Arial, sans-serif';
    bindUI();
    render();
  }

  function setChat(open) {
    document.body.classList.toggle("chat-open", open);
    $("chatToggle").setAttribute("aria-label", open ? "Close AI analyst" : "Open AI analyst");
    if (open) setTimeout(() => $("chatInput").focus(), 260);
  }

  function bindUI() {
    document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.classList.remove("active"));
      document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      $("tab-" + b.dataset.tab).classList.add("active");
    }));
    $("asof").addEventListener("change", (e) => { if (e.target.value) { asOf = e.target.value; render(); } });
    document.querySelectorAll(".asof .chip").forEach((b) => b.addEventListener("click", () => {
      asOf = b.dataset.date; $("asof").value = asOf; render();
    }));
    $("addCampaign").addEventListener("click", openAddCampaign);
    $("taskForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      addTask({ title: f.get("title"), campaign: f.get("campaign"), owner: f.get("owner") || "Unassigned",
                due: f.get("due") || "", priority: f.get("priority"), source: "Manual", reason: "" });
      e.target.reset();
    });
    $("taskFilter").addEventListener("change", renderTasks);
    $("lockToggle").addEventListener("click", () => { dataUnlocked = !dataUnlocked; applyLock(); });
    $("mktFilter").addEventListener("change", renderMarketing);
    $("addMkt").addEventListener("click", () => {
      const camp = $("mktFilter").value !== "all" ? $("mktFilter").value : STATE.campaigns[0].id;
      STATE.marketing.unshift({ id: "USER-" + Date.now(), campaign: camp, date: asOf, impressions: 0, clicks: 0, reach: 0,
                                sessions: 0, regStarts: 0, spend: 0, platform: "manual entry", edited: true });
      save(); render();
    });
    $("statusForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const reg = String(f.get("reg")).trim().toUpperCase();
      const exists = BASE.registrations.some((r) => r[0] === reg);
      if (!exists) { $("statusMsg").innerHTML = '<span class="red">No registration with ID ' + esc(reg) + ".</span>"; return; }
      STATE.statusChanges.push({ id: "USR" + Date.now(), reg: reg, at: f.get("date") + " 12:00:00", status: f.get("status") });
      save(); render();
      $("statusMsg").innerHTML = '<span class="green">Saved: ' + esc(reg) + " is " + esc(f.get("status")) + " from " + esc(f.get("date")) + ".</span>";
    });
    $("exportBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(STATE, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "growth-center-data.json"; a.click();
    });
    $("importFile").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { const s = JSON.parse(await file.text()); if (s.version !== 1) throw new Error("wrong file"); STATE = s; save(); render(); alert("Imported."); }
      catch (err) { alert("Could not import this file."); }
    });
    $("resetBtn").addEventListener("click", () => {
      if (!confirm("Reset campaigns, targets, marketing data and status changes to the original dataset? Tasks are kept.")) return;
      const tasks = STATE.tasks;
      STATE = Metrics.initialState(RAW, BASE); STATE.tasks = tasks; save(); render();
    });
    $("showRateInput").addEventListener("change", (e) => {
      const v = parseFloat(e.target.value);
      if (v >= 0 && v <= 1) { STATE.assumptions.showRate = v; save(); render(); }
    });
    // chat
    $("chatForm").addEventListener("submit", (e) => { e.preventDefault(); sendChat(); });
    $("chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); } });
    document.querySelectorAll("#suggest .chip").forEach((b) => b.addEventListener("click", () => { $("chatInput").value = b.textContent; sendChat(); }));
    $("chatToggle").addEventListener("click", () => setChat(!document.body.classList.contains("chat-open")));
    $("clearChat").addEventListener("click", () => { chatHistory = []; $("chatLog").innerHTML = ""; greet(); });
    greet();
  }

  // ---------- render ----------
  function render() {
    RESULT = Metrics.compute(BASE, STATE, asOf);
    $("chatAsOf").textContent = fmtDate(asOf);
    document.querySelectorAll(".asof .chip").forEach((b) => b.classList.toggle("on", b.dataset.date === asOf));
    $("showRateInput").value = STATE.assumptions.showRate;
    renderOverview(); renderCampaigns(); renderTasks(); renderData();
  }
  function fmtDate(d) {
    return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function healthClass(ratio, pace) {
    if (ratio == null) return "grey";
    if (ratio >= pace * 0.97) return "green";
    if (ratio >= pace * 0.9) return "amber";
    return "red";
  }
  const colourVar = { green: "#16a34a", amber: "#eab308", red: "#dc2626", grey: "#aaa" };

  function renderOverview() {
    const r = RESULT, t = r.totals, g = r.target, p = r.progress;
    $("targetLine").textContent = "Targets: " + g.version.replace("Attendee ", "") + (r.eventStarted ? ", actual attendance" : ", attendance projected");
    const pace = p.expectedByPace;
    const ICON = {
      people: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.4c2.4.2 4.2 1.8 4.8 4.4"/></svg>',
      reg: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16l2 2 4-4"/></svg>',
      ticket: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5V6h17v2.5a2.5 2.5 0 0 0 0 5V16h-17v-2.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 6v10" stroke-dasharray="2 2"/></svg>',
      rupee: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5h10M7 9h10M7 5h3.5a4 4 0 0 1 0 8H7l7 6"/></svg>',
    };
    const cards = [
      { icon: ICON.people, label: "Identified people", value: num(t.identified), goal: "Goal " + num(g.identified_goal), ratio: p.identified },
      { icon: ICON.reg, label: "Registered", value: num(t.registered), goal: "Goal " + num(g.registration_goal), ratio: p.registered },
      { icon: ICON.ticket, label: r.eventStarted ? "Attended (verified)" : "Projected attendees", value: num(r.eventStarted ? t.attended : t.projectedAttendees), goal: "Goal " + num(g.visitor_goal), ratio: p.attended, projected: !r.eventStarted },
      { icon: ICON.rupee, label: "Marketing spend", value: inr(t.spend), goal: "Budget " + inr(g.budget), ratio: p.spend, isSpend: true },
    ];
    $("kpis").innerHTML = cards.map((c) => {
      const usePace = r.eventStarted ? 1 : pace;
      let cls = c.isSpend ? (c.ratio > 1 ? "red" : c.ratio > usePace * 1.1 ? "amber" : "green") : healthClass(c.ratio, usePace);
      if (c.projected) cls = healthClass(c.ratio, 1);
      const w = Math.min(100, (c.ratio || 0) * 100);
      const showPace = !r.eventStarted && !c.projected;
      return '<div class="kpi"><div class="icon">' + c.icon + '</div><div class="body"><div class="label">' + c.label + '</div><div class="value">' + c.value + '</div>' +
        '<div class="goal">' + c.goal + ' &nbsp;<b class="' + cls + '">' + pct(c.ratio) + '</b></div>' +
        '<div class="bar" title="' + (showPace ? "Marker = where we should be by now" : "") + '"><span style="width:' + w + '%;background:' + colourVar[cls] + '"></span>' +
        (showPace ? '<i class="pace" style="left:' + (usePace * 100) + '%"></i>' : "") + "</div></div></div>";
    }).join("");

    // funnel
    const fl = ["Identified", "Registered", "Confirmed now", r.eventStarted ? "Attended" : "Projected"];
    const fv = [t.identified, t.registered, t.confirmed, r.eventStarted ? t.attended : t.projectedAttendees];
    drawChart("funnelChart", {
      type: "bar",
      data: { labels: fl, datasets: [{ data: fv, backgroundColor: ["#60a5fa", "#8b5cf6", "#06b6d4", r.eventStarted ? "#0f766e" : "#5eead4"], borderRadius: 6, maxBarThickness: 64 }] },
      options: { plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: (ctx) => ctx.parsed.y.toLocaleString("en-IN") + " people" } } }, scales: { y: { beginAtZero: true } } },
    });
    $("funnelNote").innerHTML = "Registration rate <b>" + pct(t.regRate) + "</b>" +
      (r.eventStarted ? ", show-up rate <b>" + pct(t.showRate) + "</b>" : ", " + num(t.confirmed) + " confirmed × " + STATE.assumptions.showRate + " show-up = projection");

    // trend
    const days = r.days;
    const start = RAW.event.history_start, eventDay = RAW.event.starts_at.slice(0, 10);
    const span = (new Date(eventDay) - new Date(start)) / 86400000;
    const paceFor = (goal) => days.map((d) => Math.min(goal, goal * ((new Date(d.date) - new Date(start)) / 86400000) / span));
    drawChart("trendChart", {
      type: "line",
      data: { labels: days.map((d) => d.date.slice(5)), datasets: [
        { label: "Identified", data: days.map((d) => d.cumIdentified), borderColor: "#3b82f6", pointRadius: 0, borderWidth: 2.2 },
        { label: "Registered", data: days.map((d) => d.cumRegistered), borderColor: "#8b5cf6", pointRadius: 0, borderWidth: 2.2 },
        { label: "Attended", data: days.map((d) => d.cumAttended), borderColor: "#0f766e", pointRadius: 0, borderWidth: 2.2 },
        { label: "Registration pace", data: paceFor(g.registration_goal), borderColor: "#8b5cf6", borderDash: [5, 4], pointRadius: 0, borderWidth: 1 },
        { label: "Visitor pace", data: paceFor(g.visitor_goal), borderColor: "#0f766e", borderDash: [5, 4], pointRadius: 0, borderWidth: 1 },
      ] },
      options: { interaction: { mode: "index", intersect: false }, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, boxHeight: 2, font: { size: 11 } } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true } } },
    });

    // cost chart
    const camps = r.campaigns.filter((c) => c.spend > 0 || c.registered > 0);
    const metric = r.eventStarted ? "costPerAttendee" : "costPerRegistration";
    const sorted = camps.slice().sort((a, b) => (a[metric] || 1e9) - (b[metric] || 1e9));
    drawChart("costChart", {
      type: "bar",
      data: { labels: sorted.map((c) => c.name), datasets: [{ label: r.eventStarted ? "₹ per attendee" : "₹ per registration",
        data: sorted.map((c) => c[metric] ? Math.round(c[metric]) : 0), backgroundColor: sorted.map((c) => ({ green: "#16a34a", amber: "#eab308", red: "#dc2626" }[c.health] || "#94a3b8")), borderRadius: 5, maxBarThickness: 22 }] },
      options: { indexAxis: "y", plugins: { legend: { display: false },
        tooltip: { displayColors: false, callbacks: { label: (ctx) => "₹" + ctx.parsed.x.toLocaleString("en-IN") + (r.eventStarted ? " per attendee" : " per registration") } } },
        scales: { x: { beginAtZero: true, ticks: { callback: (v) => "₹" + v } }, y: { grid: { display: false } } } },
    });

    $("costTitle").textContent = r.eventStarted ? "Cost per attendee, by campaign" : "Cost per registration, by campaign";
    $("insights").innerHTML = buildInsights().map((s) => "<li>" + s + "</li>").join("");
  }

  function buildInsights() {
    const r = RESULT, t = r.totals, p = r.progress, out = [];
    if (!r.eventStarted) {
      const gap = p.registered - p.expectedByPace;
      out.push("Registrations: <b>" + pct(p.registered) + "</b> of goal vs <b>" + pct(p.expectedByPace) + "</b> expected by now. " +
        (gap >= 0 ? '<span class="green">On pace.</span>' : '<span class="red">' + num(-gap * r.target.registration_goal) + " behind.</span>"));
    } else {
      const diff = t.attended - r.target.visitor_goal;
      out.push("<b>" + num(t.attended) + "</b> attendees vs goal " + num(r.target.visitor_goal) + ": " +
        (diff >= 0 ? '<span class="green">beat by ' + num(diff) + "</span>" : '<span class="red">missed by ' + num(-diff) + "</span>") + ".");
    }
    const reds = r.campaigns.filter((c) => c.health === "red");
    if (reds.length) out.push('<span class="red">Stop or shrink:</span> ' + reds.map((c) => esc(c.name) + " (" + inr(c.healthValue) + ")").join(", "));
    const ambers = r.campaigns.filter((c) => c.health === "amber");
    if (ambers.length) out.push('<span class="amber">Change:</span> ' + ambers.map((c) => esc(c.name) + " (" + inr(c.healthValue) + ")").join(", "));
    const greens = r.campaigns.filter((c) => c.health === "green");
    if (greens.length) out.push('<span class="green">Scale:</span> ' + greens.map((c) => esc(c.name) + " (" + inr(c.healthValue) + ")").join(", "));
    const bn = r.campaigns.filter((c) => c.bottleneck);
    if (bn.length) out.push("Weak conversion: " + bn.map((c) => esc(c.name)).join(", ") + ". See Campaigns tab.");
    return out;
  }

  function drawChart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false }, cfg.options || {});
    charts[id] = new Chart($(id), cfg);
  }

  // ---------- insight → action (works without the AI) ----------
  function suggestTask(c) {
    const r = RESULT;
    const metric = c.healthMetric === "cost per attendee" ? "per attendee" : "per registration";
    const cost = inr(c.healthValue) + " " + metric;
    const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    let title, priority, reason;
    if (c.health === "red") {
      title = "Pause or shrink " + c.name + " and move its budget to the cheapest channels";
      priority = "High";
      reason = cost + " is above the ₹150 stop line" + (c.showRate != null ? "; show-up " + pct(c.showRate) : "") + ". Data as of " + r.asOf + ".";
    } else {
      title = "Fix " + c.name + (c.bottleneck ? " at " + c.bottleneck : "") + " to bring cost under the green line";
      priority = "Medium";
      reason = cost + " is in the amber band (₹" + (r.eventStarted ? "110" : "80") + "–150)" + (c.bottleneck ? "; weakest stage " + c.bottleneck : "") + ". Data as of " + r.asOf + ".";
    }
    return { title: title, campaign: c.name, owner: c.owner || "Unassigned", due: due, priority: priority, source: "Dashboard flag (confirmed)", reason: reason };
  }
  function actionCell(c) {
    if (c.health !== "red" && c.health !== "amber") return "<span class='muted small'>–</span>";
    const t = suggestTask(c);
    const exists = STATE.tasks.some((x) => x.title === t.title && x.status !== "Done");
    if (exists) return "<span class='small green'>✓ Task open</span>";
    return "<button class='btn small' data-mktask='" + c.id + "'>+ Task</button>";
  }

  // ---------- campaigns ----------
  function renderCampaigns() {
    const r = RESULT;
    const statuses = ["Planned", "Active", "Scaling", "Paused", "Stopped"];
    let h = "<tr><th>Campaign</th><th>Health</th><th>Action</th><th>Owner</th><th>Status</th><th class='num'>Budget (₹)</th><th class='num'>Spend</th><th class='num'>Used</th>" +
      "<th class='num'>Identified</th><th class='num'>Registered</th><th class='num'>Reg. rate</th><th class='num'>Confirmed</th>" +
      "<th class='num'>" + (r.eventStarted ? "Attended" : "Projected") + "</th><th class='num'>Show-up</th>" +
      "<th class='num'>₹ / identified</th><th class='num'>₹ / registration</th><th class='num'>₹ / attendee</th><th>Bottleneck</th><th>Notes</th><th></th></tr>";
    for (const c of r.campaigns) {
      h += "<tr><td><b>" + esc(c.name) + "</b><div class='small muted'>" + esc(c.channel) + (c.simulated ? " (new, simulated)" : "") + "</div></td>" +
        "<td><span class='pill " + c.health + "'>" + c.recommendation + "</span><div class='small muted'>" + (c.healthValue != null ? inr(c.healthValue) + (c.healthMetric === "cost per attendee" ? " / attendee" : " / reg.") : "") + "</div></td>" +
        "<td>" + actionCell(c) + "</td>" +
        "<td><input data-c='" + c.id + "' data-f='owner' value='" + esc(c.owner) + "'></td>" +
        "<td><select data-c='" + c.id + "' data-f='status'>" + statuses.map((s) => "<option" + (s === c.status ? " selected" : "") + ">" + s + "</option>").join("") + "</select></td>" +
        "<td><input class='num' type='number' data-c='" + c.id + "' data-f='budget' value='" + c.budget + "'></td>" +
        "<td class='num'>" + inr(c.spend) + "</td><td class='num'>" + pct(c.budgetUsed) + "</td>" +
        "<td class='num'>" + num(c.identified) + "</td><td class='num'>" + num(c.registered) + "</td><td class='num'>" + pct(c.regRate) + "</td>" +
        "<td class='num'>" + num(c.confirmed) + "</td><td class='num'>" + num(r.eventStarted ? c.attended : c.projectedAttendees) + "</td>" +
        "<td class='num'>" + pct(c.showRate) + "</td><td class='num'>" + inr(c.costPerIdentified) + "</td><td class='num'>" + inr(c.costPerRegistration) + "</td>" +
        "<td class='num'>" + inr(c.costPerAttendee) + "</td>" +
        "<td class='small'>" + (c.bottleneck ? esc(c.bottleneck) : "–") + "</td>" +
        "<td><input data-c='" + c.id + "' data-f='notes' value='" + esc(c.notes) + "' placeholder='Add note'></td>" +
        "<td>" + (c.simulated ? "<button class='btn small danger' data-del='" + c.id + "'>Delete</button>" : "") + "</td></tr>";
    }
    const t = r.totals;
    h += "<tr><td><b>Total</b></td><td></td><td></td><td></td><td></td><td class='num'>" + inr(STATE.campaigns.reduce((s, c) => s + Number(c.budget || 0), 0)) + "</td><td class='num'><b>" + inr(t.spend) + "</b></td><td></td>" +
      "<td class='num'><b>" + num(t.identified - t.walkinIdentified) + "</b></td><td class='num'><b>" + num(t.registered) + "</b></td><td></td><td class='num'><b>" + num(t.confirmed) + "</b></td>" +
      "<td class='num'><b>" + num(r.eventStarted ? t.attended - t.walkinAttended : t.projectedAttendees) + "</b></td><td></td><td></td><td class='num'>" + inr(t.costPerRegistration) + "</td><td class='num'>" + inr(t.costPerAttendee) + "</td><td colspan='3' class='small muted'>Campaign totals exclude " + num(t.walkinAttended) + " walk-in attendees</td></tr>";
    $("campTable").innerHTML = h;
    $("campTable").querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const c = STATE.campaigns.find((x) => x.id === el.dataset.c);
      c[el.dataset.f] = el.dataset.f === "budget" ? Number(el.value) || 0 : el.value;
      save(); render();
    }));
    $("campTable").querySelectorAll("[data-mktask]").forEach((el) => el.addEventListener("click", () => {
      const c = RESULT.campaigns.find((x) => x.id === el.dataset.mktask);
      const t = suggestTask(c);
      if (!confirm("Add this task?\n\n" + t.title + "\nOwner: " + t.owner + ", due " + t.due + "\n\nWhy: " + t.reason)) return;
      addTask(t);
    }));
    $("campTable").querySelectorAll("[data-del]").forEach((el) => el.addEventListener("click", () => {
      if (!confirm("Delete this campaign and its marketing rows?")) return;
      STATE.campaigns = STATE.campaigns.filter((x) => x.id !== el.dataset.del);
      STATE.marketing = STATE.marketing.filter((m) => m.campaign !== el.dataset.del);
      save(); render();
    }));
  }

  function openAddCampaign() {
    $("modalBox").innerHTML = "<h3>Add a campaign</h3><p class='small muted'>New campaigns are simulated: they start with no people. Add their spend and activity in the Data editor.</p>" +
      "<form id='campForm' class='formgrid'><input name='name' placeholder='Name, e.g. Family Evening Pilot' required><input name='channel' placeholder='Channel, e.g. events'>" +
      "<input name='owner' placeholder='Owner'><input name='budget' type='number' placeholder='Budget ₹'>" +
      "<div class='btnrow'><button class='btn' type='submit'>Add</button><button class='btn ghost' type='button' id='cancelModal'>Cancel</button></div></form>";
    $("modal").classList.remove("hidden");
    $("cancelModal").onclick = () => $("modal").classList.add("hidden");
    $("campForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      let n = STATE.campaigns.length + 1, id;
      do { id = "C" + String(n).padStart(2, "0"); n++; } while (STATE.campaigns.some((c) => c.id === id));
      STATE.campaigns.push({ id: id, name: f.get("name"), channel: f.get("channel") || "new", owner: f.get("owner") || "Unassigned",
        audience: "", objective: "", start: "", end: "", status: "Planned", budget: Number(f.get("budget")) || 0, notes: "", simulated: true });
      save(); $("modal").classList.add("hidden"); render();
    };
  }

  // ---------- tasks ----------
  function addTask(t) {
    const task = Object.assign({ id: "T" + Date.now(), status: "To do", created: new Date().toISOString().slice(0, 10) }, t);
    STATE.tasks.push(task); save(); render();
    return task;
  }
  function renderTasks() {
    $("taskCampaign").innerHTML = "<option>General</option>" + STATE.campaigns.map((c) => "<option>" + esc(c.name) + "</option>").join("");
    const filter = $("taskFilter").value;
    const list = STATE.tasks.filter((t) => filter === "all" ? true : filter === "Done" ? t.status === "Done" : t.status !== "Done");
    $("taskCount").textContent = STATE.tasks.filter((t) => t.status !== "Done").length || "";
    const st = ["To do", "In progress", "Blocked", "Done"];
    let h = "<tr><th>Task</th><th>Campaign</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th><th>Source</th><th></th></tr>";
    for (const t of list) {
      h += "<tr><td><input data-t='" + t.id + "' data-f='title' value='" + esc(t.title) + "'>" + (t.reason ? "<div class='small muted'>" + esc(t.reason) + "</div>" : "") + "</td>" +
        "<td>" + esc(t.campaign) + "</td><td><input data-t='" + t.id + "' data-f='owner' value='" + esc(t.owner) + "'></td>" +
        "<td><input type='date' data-t='" + t.id + "' data-f='due' value='" + esc(t.due) + "'></td>" +
        "<td><select data-t='" + t.id + "' data-f='priority'>" + ["High", "Medium", "Low"].map((p) => "<option" + (p === t.priority ? " selected" : "") + ">" + p + "</option>").join("") + "</select></td>" +
        "<td><select data-t='" + t.id + "' data-f='status'>" + st.map((s) => "<option" + (s === t.status ? " selected" : "") + ">" + s + "</option>").join("") + "</select></td>" +
        "<td class='small'>" + esc(t.source) + "</td><td><button class='btn small danger' data-deltask='" + t.id + "'>✕</button></td></tr>";
    }
    if (!list.length) h += "<tr><td colspan='8' class='muted'>No tasks here.</td></tr>";
    $("taskTable").innerHTML = h;
    $("taskTable").querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const t = STATE.tasks.find((x) => x.id === el.dataset.t); t[el.dataset.f] = el.value; save(); render();
    }));
    $("taskTable").querySelectorAll("[data-deltask]").forEach((el) => el.addEventListener("click", () => {
      STATE.tasks = STATE.tasks.filter((x) => x.id !== el.dataset.deltask); save(); render();
    }));
  }

  // ---------- data editor ----------
  function renderData() {
    // targets
    let h = "<tr><th>Effective from</th><th>Version</th><th class='num'>Identified goal</th><th class='num'>Registration goal</th><th class='num'>Visitor goal</th><th class='num'>Budget ₹</th></tr>";
    STATE.targets.forEach((t, i) => {
      h += "<tr><td><input type='date' data-ti='" + i + "' data-f='effective_at' value='" + t.effective_at.slice(0, 10) + "'></td>" +
        "<td><input data-ti='" + i + "' data-f='version' value='" + esc(t.version) + "'></td>" +
        ["identified_goal", "registration_goal", "visitor_goal", "budget"].map((k) => "<td><input class='num' type='number' data-ti='" + i + "' data-f='" + k + "' value='" + t[k] + "'></td>").join("") + "</tr>";
    });
    $("targetTable").innerHTML = h;
    $("targetTable").querySelectorAll("[data-ti]").forEach((el) => el.addEventListener("change", () => {
      const t = STATE.targets[Number(el.dataset.ti)];
      if (el.dataset.f === "effective_at") t.effective_at = el.value + " 09:00:00";
      else if (el.dataset.f === "version") t.version = el.value;
      else t[el.dataset.f] = Number(el.value) || 0;
      save(); render();
    }));
    // marketing filter
    const cur = $("mktFilter").value || "all";
    $("mktFilter").innerHTML = "<option value='all'>All campaigns</option>" + STATE.campaigns.map((c) => "<option value='" + c.id + "'>" + esc(c.name) + "</option>").join("");
    $("mktFilter").value = STATE.campaigns.some((c) => c.id === cur) ? cur : "all";
    renderMarketing();
    // quality
    const q = RESULT.quality;
    $("qualityList").innerHTML = [
      "Removed duplicate rows (same source ID): " + q.checkin_duplicates + " check-ins, " + q.history_duplicates + " status history rows, " + q.marketing_duplicates + " marketing rows.",
      "People who are not external and are excluded: " + Object.entries(q.person_types).filter((e) => e[0] !== "external").map((e) => e[1] + " " + e[0]).join(", ") + ".",
      "Check-ins not counted as attendance (as of this date): " + q.denied + " denied, " + q.pending + " pending or unverified, " + q.nonExternalCheckins + " by non-external people.",
      q.repeatAdmissions + " repeat admissions by people already counted (e.g. coming on both days) are counted once.",
      q.statusFlipRegistrations + " registrations changed status more than once (e.g. confirmed → cancelled → confirmed); only the latest status counts.",
      q.negativeSpendRows + " marketing rows have negative spend (credits/refunds), netted into spend.",
    ].map((s) => "<li>" + s + "</li>").join("");
  }

  function applyLock() {
    const box = $("dataEditable");
    box.classList.toggle("locked", !dataUnlocked);
    box.querySelectorAll("input, select, button").forEach((el) => { if (el.id !== "mktFilter") el.disabled = !dataUnlocked; });
    $("lockToggle").textContent = dataUnlocked ? "Done editing" : "Edit data";
    $("lockToggle").className = dataUnlocked ? "btn ghost" : "btn";
    $("lockTitle").textContent = dataUnlocked ? "Editing: changes save automatically" : "Data is locked";
    $("lockText").textContent = dataUnlocked
      ? "Edit spend, targets or a registration's status. Click Done editing to lock it again."
      : "Locked to prevent accidental changes. Unlock to edit spend, targets or a registration's status; every number updates as you edit.";
  }

  function renderMarketing() {
    const f = $("mktFilter").value || "all";
    const rows = STATE.marketing.filter((m) => f === "all" || m.campaign === f).slice().sort((a, b) => a.date < b.date ? 1 : -1);
    const fields = [["impressions", "Impr."], ["clicks", "Clicks"], ["sessions", "Sessions"], ["regStarts", "Reg. starts"], ["spend", "Spend ₹"]];
    let h = "<tr><th>Date</th><th>Campaign</th>" + fields.map((x) => "<th class='num'>" + x[1] + "</th>").join("") + "<th>Source</th><th></th></tr>";
    for (const m of rows.slice(0, 400)) {
      h += "<tr" + (m.edited ? " class='edited'" : "") + "><td><input type='date' data-m='" + m.id + "' data-f='date' value='" + m.date + "'></td>" +
        "<td><select data-m='" + m.id + "' data-f='campaign'>" + STATE.campaigns.map((c) => "<option value='" + c.id + "'" + (c.id === m.campaign ? " selected" : "") + ">" + esc(c.name) + "</option>").join("") + "</select></td>" +
        fields.map((x) => "<td><input class='num' type='number' data-m='" + m.id + "' data-f='" + x[0] + "' value='" + m[x[0]] + "'></td>").join("") +
        "<td class='small muted'>" + esc(m.platform) + "</td><td><button class='btn small danger' data-delm='" + m.id + "'>✕</button></td></tr>";
    }
    if (rows.length > 400) h += "<tr><td colspan='9' class='muted small'>Showing the latest 400 of " + rows.length + " rows. Filter by campaign to see more.</td></tr>";
    $("mktTable").innerHTML = h;
    $("mktTable").querySelectorAll("[data-m]").forEach((el) => el.addEventListener("change", () => {
      const m = STATE.marketing.find((x) => x.id === el.dataset.m);
      m[el.dataset.f] = (el.dataset.f === "date" || el.dataset.f === "campaign") ? el.value : (Number(el.value) || 0);
      m.edited = true; save(); render();
    }));
    $("mktTable").querySelectorAll("[data-delm]").forEach((el) => el.addEventListener("click", () => {
      STATE.marketing = STATE.marketing.filter((x) => x.id !== el.dataset.delm); save(); render();
    }));
    applyLock();
  }

  // ---------- chat ----------
  function weekly() {
    // compact table: one row per week, one column per campaign (registrations and spend)
    const wk = (d) => { const x = new Date(d.slice(0, 10) + "T00:00:00Z"); const day = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - day); return x.toISOString().slice(0, 10); };
    const ids = STATE.campaigns.map((c) => c.id);
    const reg = {}, spend = {};
    const row = (o, k) => (o[k] = o[k] || ids.map(() => 0));
    for (const m of STATE.marketing) {
      const i = ids.indexOf(m.campaign);
      if (m.date > asOf || i < 0) continue;
      row(spend, wk(m.date))[i] += m.spend;
    }
    const seen = new Set();
    for (const r of BASE.registrations) {
      const i = ids.indexOf(r[2]);
      if (r[3] > asOf + " 23:59:59" || BASE.personType[r[1]] !== "external" || seen.has(r[1]) || i < 0) continue;
      seen.add(r[1]);
      row(reg, wk(r[3]))[i]++;
    }
    const weeks = Object.keys(Object.assign({}, reg, spend)).sort();
    return {
      columns: ["week_start"].concat(STATE.campaigns.map((c) => c.name)),
      new_registrations: weeks.map((w) => [w].concat(reg[w] || ids.map(() => 0))),
      spend_inr: weeks.map((w) => [w].concat(spend[w] || ids.map(() => 0))),
    };
  }

  function appData() {
    // Kept compact on purpose: some AI providers have small per-minute token limits.
    const r = RESULT;
    const round = (x, d) => x == null ? null : Number(x.toFixed(d == null ? 0 : d));
    const cols = ["name", "owner", "status", "budget_inr", "spend_inr", "identified", "registered", "confirmed", "cancelled", "waitlisted",
      "attended", "projected_attendees", "registration_rate", "show_up_rate", "cost_per_identified", "cost_per_registration", "cost_per_attendee",
      "opt_outs", "health", "recommendation", "bottleneck", "notes"];
    return {
      as_of_date: r.asOf,
      event: { name: RAW.event.name, dates: "12-13 April 2025", started_by_as_of_date: r.eventStarted, data_covers: RAW.event.history_start + " to " + RAW.event.history_end },
      targets_in_force: { version: r.target.version, from: r.target.effective_at.slice(0, 10), identified_goal: r.target.identified_goal,
        registration_goal: r.target.registration_goal, visitor_goal: r.target.visitor_goal, budget_inr: r.target.budget },
      other_target_versions: STATE.targets.filter((t) => t !== r.target).map((t) => ({ version: t.version, from: t.effective_at.slice(0, 10),
        identified_goal: t.identified_goal, registration_goal: t.registration_goal, visitor_goal: t.visitor_goal, budget_inr: t.budget })),
      totals: Object.fromEntries(Object.entries(r.totals).map((e) => [e[0], typeof e[1] === "number" ? round(e[1], e[1] < 1 && e[1] > 0 ? 3 : 0) : e[1]])),
      progress_vs_goal: Object.fromEntries(Object.entries(r.progress).map((e) => [e[0], round(e[1], 3)])),
      campaign_columns: cols,
      campaigns: r.campaigns.map((c) => [c.name + (c.simulated ? " (new, simulated)" : ""), c.owner, c.status, c.budget, c.spend, c.identified, c.registered,
        c.confirmed, c.cancelled, c.waitlisted, c.attended, r.eventStarted ? null : c.projectedAttendees, round(c.regRate, 3), round(c.showRate, 3),
        round(c.costPerIdentified), round(c.costPerRegistration), round(c.costPerAttendee), c.optOuts, c.health + " (" + c.healthMetric + " " + round(c.healthValue) + ")",
        c.recommendation, c.bottleneck, c.notes || null]),
      notes: {
        thresholds: "before event: cost per registration green <=80, amber <=150, red >150; after event start: cost per attendee green <=110, amber <=150, red >150; green=scale, amber=change, red=stop or shrink",
        budgets: "per-campaign budgets are not in the source data; default = actual 2025 spend; may have been edited",
        pace: "expectedByPace = share of time from 15 Jan to event day (straight-line, an assumption)",
        projection: "before the event, projected attendees = confirmed x expected show-up rate " + STATE.assumptions.showRate + " (assumption)",
        walk_ins: "identified and attended totals include walk-ins; campaign rows exclude them",
      },
      daily_columns: ["date", "net_spend", "new_identified", "new_registered", "new_attended"],
      daily: r.days.filter((d) => d.spend || d.newIdentified || d.newRegistered || d.newAttended).map((d) => [d.date.slice(5), d.spend, d.newIdentified, d.newRegistered, d.newAttended]),
      weekly_by_campaign: weekly(),
      tasks: STATE.tasks.map((t) => [t.title, t.campaign, t.owner, t.due, t.priority, t.status]),
      task_columns: ["title", "campaign", "owner", "due", "priority", "status"],
      data_quality: r.quality,
      not_in_dataset: ["college or institution names", "age, gender, year, course", "city or location of people", "ticket price or revenue",
        "satisfaction or feedback", "which session people attended", "walk-in demographics"],
    };
  }

  function greet() {
    addMsg("assistant", "Hi! I read the live dashboard data (as of the date at the top), so if you edit spend, targets or statuses, my answers change too. " +
      "Ask me to compare campaigns, find bottlenecks, check if we're on track, or turn a recommendation into tasks. I'll say so when the data can't answer.", false);
  }

  function unlatex(text) {
    // safety net: turn any LaTeX the model still writes into plain text
    return text
      .replace(/\\(?:mathbf|textbf)\{([^}]*)\}/g, "**$1**")
      .replace(/\\(?:text|mathrm|operatorname)\{([^}]*)\}/g, "$1")
      .replace(/\\rightarrow|\\to\b/g, "→").replace(/\\leftarrow/g, "←")
      .replace(/\\div/g, "÷").replace(/\\times/g, "×").replace(/\\approx/g, "≈")
      .replace(/\\le(q)?\b/g, "≤").replace(/\\ge(q)?\b/g, "≥").replace(/\\%/g, "%")
      .replace(/\\,/g, ",").replace(/\\ /g, " ").replace(/\\_/g, "_")
      .replace(/\$\$?([^$]+?)\$\$?/g, "$1");
  }

  function md(text) {
    const lines = esc(unlatex(text)).split("\n");
    let html = "", inList = false;
    for (let line of lines) {
      line = line.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
      const m = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
      if (m) { if (!inList) { html += "<ul>"; inList = true; } html += "<li>" + m[1] + "</li>"; continue; }
      if (inList) { html += "</ul>"; inList = false; }
      if (/^#{1,4}\s/.test(line)) line = "<b>" + line.replace(/^#{1,4}\s/, "") + "</b>";
      if (line.trim()) html += "<p>" + line + "</p>";
    }
    if (inList) html += "</ul>";
    return html;
  }

  function addMsg(role, text, record) {
    const div = document.createElement("div");
    div.className = "msg " + role;
    if (role === "assistant") {
      const tasks = [];
      const clean = text.replace(/```task\s*([\s\S]*?)```/g, (_, j) => { try { tasks.push(JSON.parse(j)); } catch (e) { /* skip bad block */ } return ""; });
      div.innerHTML = md(clean.trim());
      tasks.forEach((t) => {
        const card = document.createElement("div");
        card.className = "taskcard";
        card.innerHTML = "<b>Suggested task:</b> " + esc(t.title) + "<div class='reason'>" + esc(t.campaign || "General") + " · " + esc(t.owner || "Unassigned") +
          " · due " + esc(t.due || "–") + " · " + esc(t.priority || "Medium") + (t.reason ? "<br>" + esc(t.reason) : "") + "</div>";
        const yes = document.createElement("button"); yes.className = "btn small"; yes.textContent = "Add to tasks";
        const no = document.createElement("button"); no.className = "btn small ghost"; no.textContent = "Dismiss"; no.style.marginLeft = "6px";
        yes.onclick = () => {
          addTask({ title: t.title, campaign: t.campaign || "General", owner: t.owner || "Unassigned", due: t.due || "", priority: t.priority || "Medium", source: "AI analyst (confirmed)", reason: t.reason || "" });
          card.innerHTML = "<span class='green'>✓ Added to the task tracker:</span> " + esc(t.title);
          chatHistory.push({ role: "user", content: "[I confirmed and added the task: " + t.title + "]" });
        };
        no.onclick = () => { card.innerHTML = "<span class='muted'>Dismissed: " + esc(t.title) + "</span>"; };
        card.appendChild(yes); card.appendChild(no);
        div.appendChild(card);
      });
    } else {
      div.textContent = text;
    }
    $("chatLog").appendChild(div);
    $("chatLog").scrollTop = $("chatLog").scrollHeight;
    if (record) chatHistory.push({ role: role, content: text });
    return div;
  }

  async function sendChat() {
    const text = $("chatInput").value.trim();
    if (!text) return;
    $("chatInput").value = "";
    addMsg("user", text, true);
    const wait = document.createElement("div"); wait.className = "msg thinking"; wait.textContent = "Analysing the data… (usually 10–40 seconds)";
    $("chatLog").appendChild(wait); $("chatLog").scrollTop = $("chatLog").scrollHeight;
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: chatHistory, appData: appData() }) });
      const raw = await r.text();
      let j;
      try { j = JSON.parse(raw); }
      catch (e) { j = { error: r.status === 504 || /timeout|timed out/i.test(raw) ? "The AI analyst took too long to answer. Please ask again." : "The server sent an unexpected response (" + r.status + "). Please ask again." }; }
      wait.remove();
      if (!r.ok || !j.reply) { const d = addMsg("assistant", (j.error || "No answer came back. Please ask again."), false); d.classList.add("error"); chatHistory.pop(); return; }
      addMsg("assistant", j.reply, true);
    } catch (e) {
      wait.remove();
      const d = addMsg("assistant", "Couldn't reach the AI analyst. Please check your connection and try again.", false);
      d.classList.add("error"); chatHistory.pop();
    }
  }

  window.addEventListener("DOMContentLoaded", init);
})();
