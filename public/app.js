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
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(STATE)); } catch (e) { console.warn("Could not save", e); }
  }
  function load() {
    try {
      const s = localStorage.getItem(STORE_KEY);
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
    STATE = load();
    if (!STATE || STATE.version !== 1) {
      STATE = Metrics.initialState(RAW, BASE);
      STATE.tasks = seedTasks();
      save();
    }
    $("asof").min = RAW.event.history_start;
    $("asof").max = RAW.event.history_end;
    $("asof").value = asOf;
    bindUI();
    render();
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
    $("clearChat").addEventListener("click", () => { chatHistory = []; $("chatLog").innerHTML = ""; greet(); });
    greet();
  }

  // ---------- render ----------
  function render() {
    RESULT = Metrics.compute(BASE, STATE, asOf);
    $("chatAsOf").textContent = fmtDate(asOf);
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
  const colourVar = { green: "var(--green)", amber: "var(--amber)", red: "var(--red)", grey: "#aaa" };

  function renderOverview() {
    const r = RESULT, t = r.totals, g = r.target, p = r.progress;
    $("targetLine").innerHTML = "Targets in force: <b>" + esc(g.version) + "</b> (from " + esc(g.effective_at.slice(0, 10)) +
      "). Event: 12–13 April 2025. " + (r.eventStarted ? "Event has started, so attendance is actual." : "Event not started yet, so attendance is a projection.");
    const pace = p.expectedByPace;
    const cards = [
      { label: "Identified people", value: num(t.identified), goal: "Goal " + num(g.identified_goal), ratio: p.identified, sub: "incl. " + num(t.walkinIdentified) + " walk-ins" },
      { label: "Registered", value: num(t.registered), goal: "Goal " + num(g.registration_goal), ratio: p.registered, sub: num(t.confirmed) + " confirmed, " + num(t.cancelled) + " cancelled, " + num(t.waitlisted) + " waitlisted" },
      { label: r.eventStarted ? "Attended (verified)" : "Projected attendees", value: num(r.eventStarted ? t.attended : t.projectedAttendees), goal: "Goal " + num(g.visitor_goal), ratio: p.attended,
        sub: r.eventStarted ? "Show-up " + pct(t.showRate) + ", " + inr(t.costPerAttendee) + " per attendee" : "= " + num(t.confirmed) + " confirmed × " + STATE.assumptions.showRate + " show-up (assumption)" },
      { label: "Marketing spend", value: inr(t.spend), goal: "Budget " + inr(g.budget), ratio: p.spend, sub: inr(t.costPerRegistration) + " per registration", isSpend: true },
    ];
    $("kpis").innerHTML = cards.map((c) => {
      const usePace = r.eventStarted ? 1 : pace;
      let cls = c.isSpend ? (c.ratio > 1 ? "red" : c.ratio > usePace * 1.1 ? "amber" : "green") : healthClass(c.ratio, usePace);
      if (c.label.startsWith("Projected")) cls = healthClass(c.ratio, 1);
      const w = Math.min(100, (c.ratio || 0) * 100);
      return '<div class="kpi"><div class="label">' + c.label + '</div><div class="value">' + c.value + '</div>' +
        '<div class="goal">' + c.goal + ' &nbsp;<b class="' + cls + '">' + pct(c.ratio) + '</b></div>' +
        '<div class="bar"><span style="width:' + w + '%;background:' + colourVar[cls] + '"></span>' +
        (!r.eventStarted && !c.label.startsWith("Projected") ? '<i class="pace" title="Where we should be by now" style="left:' + (usePace * 100) + '%"></i>' : "") + "</div>" +
        '<div class="small muted" style="margin-top:6px">' + c.sub + "</div></div>";
    }).join("");

    // funnel
    const fl = ["Identified", "Registered", "Confirmed now", r.eventStarted ? "Attended" : "Projected"];
    const fv = [t.identified, t.registered, t.confirmed, r.eventStarted ? t.attended : t.projectedAttendees];
    drawChart("funnelChart", {
      type: "bar",
      data: { labels: fl, datasets: [{ data: fv, backgroundColor: ["#3b82f6", "#7c3aed", "#f59e0b", r.eventStarted ? "#1f9e74" : "#86d3b5"] }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    });
    $("funnelNote").innerHTML = "Identified → registered: <b>" + pct(t.regRate) + "</b>. " +
      (r.eventStarted ? "Registered → attended: <b>" + pct(t.showRate) + "</b> (" + num(t.walkinAttended) + " of the attendees were walk-ins)." : "");

    // trend
    const days = r.days;
    const start = RAW.event.history_start, eventDay = RAW.event.starts_at.slice(0, 10);
    const span = (new Date(eventDay) - new Date(start)) / 86400000;
    const paceFor = (goal) => days.map((d) => Math.min(goal, goal * ((new Date(d.date) - new Date(start)) / 86400000) / span));
    drawChart("trendChart", {
      type: "line",
      data: { labels: days.map((d) => d.date.slice(5)), datasets: [
        { label: "Identified", data: days.map((d) => d.cumIdentified), borderColor: "#3b82f6", pointRadius: 0, borderWidth: 2 },
        { label: "Registered", data: days.map((d) => d.cumRegistered), borderColor: "#7c3aed", pointRadius: 0, borderWidth: 2 },
        { label: "Attended", data: days.map((d) => d.cumAttended), borderColor: "#1f9e74", pointRadius: 0, borderWidth: 2 },
        { label: "Registration pace", data: paceFor(g.registration_goal), borderColor: "#7c3aed", borderDash: [5, 4], pointRadius: 0, borderWidth: 1 },
        { label: "Visitor pace", data: paceFor(g.visitor_goal), borderColor: "#1f9e74", borderDash: [5, 4], pointRadius: 0, borderWidth: 1 },
      ] },
      options: { plugins: { legend: { labels: { boxWidth: 12, font: { size: 11 } } } }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true } } },
    });

    // cost chart
    const camps = r.campaigns.filter((c) => c.spend > 0 || c.registered > 0);
    const metric = r.eventStarted ? "costPerAttendee" : "costPerRegistration";
    const sorted = camps.slice().sort((a, b) => (a[metric] || 1e9) - (b[metric] || 1e9));
    drawChart("costChart", {
      type: "bar",
      data: { labels: sorted.map((c) => c.name), datasets: [{ label: r.eventStarted ? "₹ per attendee" : "₹ per registration",
        data: sorted.map((c) => c[metric] ? Math.round(c[metric]) : 0), backgroundColor: sorted.map((c) => ({ green: "#1f9e74", amber: "#d08a00", red: "#c0392b" }[c.health] || "#aaaaaa")) }] },
      options: { indexAxis: "y", plugins: { legend: { display: true, labels: { boxWidth: 0 } } }, scales: { x: { beginAtZero: true } } },
    });

    $("insights").innerHTML = buildInsights().map((s) => "<li>" + s + "</li>").join("");
  }

  function buildInsights() {
    const r = RESULT, t = r.totals, p = r.progress, out = [];
    if (!r.eventStarted) {
      const gap = p.registered - p.expectedByPace;
      out.push("Registrations are at <b>" + pct(p.registered) + "</b> of goal; the straight-line pace says <b>" + pct(p.expectedByPace) + "</b>. " +
        (gap >= 0 ? '<span class="green">On or ahead of pace.</span>' : '<span class="red">Behind by ' + num(-gap * r.target.registration_goal) + " registrations.</span>"));
      out.push("Projected attendees <b>" + num(t.projectedAttendees) + "</b> vs goal " + num(r.target.visitor_goal) + " (projection, assumes " + pct(STATE.assumptions.showRate) + " show-up).");
    } else {
      const diff = t.attended - r.target.visitor_goal;
      out.push("<b>" + num(t.attended) + "</b> verified attendees vs goal " + num(r.target.visitor_goal) + ": " +
        (diff >= 0 ? '<span class="green">beat it by ' + num(diff) + "</span>" : '<span class="red">missed by ' + num(-diff) + "</span>") + ".");
    }
    out.push("Spend " + inr(t.spend) + " of " + inr(r.target.budget) + " budget (" + pct(p.spend) + ").");
    const reds = r.campaigns.filter((c) => c.health === "red");
    if (reds.length) out.push('<span class="red">Red flags:</span> ' + reds.map((c) => "<b>" + esc(c.name) + "</b> (" + inr(c.healthValue) + " " + c.healthMetric + ")").join(", ") + ". Consider shrinking or stopping.");
    const greens = r.campaigns.filter((c) => c.health === "green");
    if (greens.length) out.push('<span class="green">Scale candidates:</span> ' + greens.map((c) => esc(c.name) + " (" + inr(c.healthValue) + ")").join(", ") + ".");
    const bn = r.campaigns.filter((c) => c.bottleneck);
    if (bn.length) out.push("Bottlenecks: " + bn.map((c) => esc(c.name) + " is weak at <i>" + c.bottleneck + "</i>").join("; ") + ".");
    if (t.cancelled) out.push(num(t.cancelled) + " registrations are currently cancelled and " + num(t.waitlisted) + " waitlisted.");
    const open = STATE.tasks.filter((x) => x.status !== "Done").length;
    out.push(open + " open tasks in the tracker.");
    return out;
  }

  function drawChart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    cfg.options = Object.assign({ responsive: true, animation: false }, cfg.options || {});
    charts[id] = new Chart($(id), cfg);
  }

  // ---------- campaigns ----------
  function renderCampaigns() {
    const r = RESULT;
    const statuses = ["Planned", "Active", "Scaling", "Paused", "Stopped"];
    let h = "<tr><th>Campaign</th><th>Health</th><th>Owner</th><th>Status</th><th class='num'>Budget (₹)</th><th class='num'>Spend</th><th class='num'>Used</th>" +
      "<th class='num'>Identified</th><th class='num'>Registered</th><th class='num'>Reg. rate</th><th class='num'>Confirmed</th>" +
      "<th class='num'>" + (r.eventStarted ? "Attended" : "Projected") + "</th><th class='num'>Show-up</th>" +
      "<th class='num'>₹ / identified</th><th class='num'>₹ / registration</th><th class='num'>₹ / attendee</th><th>Bottleneck</th><th>Notes</th><th></th></tr>";
    for (const c of r.campaigns) {
      h += "<tr><td><b>" + esc(c.name) + "</b><div class='small muted'>" + esc(c.channel) + (c.simulated ? " (new, simulated)" : "") + "</div></td>" +
        "<td><span class='pill " + c.health + "'>" + c.recommendation + "</span><div class='small muted'>" + (c.healthValue != null ? inr(c.healthValue) + " " + c.healthMetric.replace("cost ", "") : "") + "</div></td>" +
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
    h += "<tr><td><b>Total</b></td><td></td><td></td><td></td><td class='num'>" + inr(STATE.campaigns.reduce((s, c) => s + Number(c.budget || 0), 0)) + "</td><td class='num'><b>" + inr(t.spend) + "</b></td><td></td>" +
      "<td class='num'><b>" + num(t.identified - t.walkinIdentified) + "</b></td><td class='num'><b>" + num(t.registered) + "</b></td><td></td><td class='num'><b>" + num(t.confirmed) + "</b></td>" +
      "<td class='num'><b>" + num(r.eventStarted ? t.attended - t.walkinAttended : t.projectedAttendees) + "</b></td><td></td><td></td><td class='num'>" + inr(t.costPerRegistration) + "</td><td class='num'>" + inr(t.costPerAttendee) + "</td><td colspan='3' class='small muted'>Campaign totals exclude " + num(t.walkinAttended) + " walk-in attendees</td></tr>";
    $("campTable").innerHTML = h;
    $("campTable").querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const c = STATE.campaigns.find((x) => x.id === el.dataset.c);
      c[el.dataset.f] = el.dataset.f === "budget" ? Number(el.value) || 0 : el.value;
      save(); render();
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
  }

  // ---------- chat ----------
  function weekly() {
    // spend and new registrations per week per campaign, up to the as-of date
    const wk = (d) => { const x = new Date(d.slice(0, 10) + "T00:00:00Z"); const day = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - day); return x.toISOString().slice(0, 10); };
    const out = {};
    const names = {}; STATE.campaigns.forEach((c) => names[c.id] = c.name);
    for (const m of STATE.marketing) {
      if (m.date > asOf || !names[m.campaign]) continue;
      const k = wk(m.date); out[k] = out[k] || {}; const e = out[k][names[m.campaign]] = out[k][names[m.campaign]] || { spend: 0, registrations: 0 };
      e.spend += m.spend;
    }
    const seen = new Set();
    for (const r of BASE.registrations) {
      if (r[3] > asOf + " 23:59:59" || BASE.personType[r[1]] !== "external" || seen.has(r[1]) || !names[r[2]]) continue;
      seen.add(r[1]);
      const k = wk(r[3]); out[k] = out[k] || {}; const e = out[k][names[r[2]]] = out[k][names[r[2]]] || { spend: 0, registrations: 0 };
      e.registrations++;
    }
    return Object.keys(out).sort().map((k) => ({ week_starting: k, by_campaign: out[k] }));
  }

  function appData() {
    const r = RESULT;
    const round = (x, d) => x == null ? null : Number(x.toFixed(d == null ? 0 : d));
    return {
      as_of_date: r.asOf,
      event: { name: RAW.event.name, dates: "12-13 April 2025", started_by_as_of_date: r.eventStarted, data_covers: RAW.event.history_start + " to " + RAW.event.history_end },
      targets_in_force: r.target,
      all_target_versions: STATE.targets,
      totals: Object.fromEntries(Object.entries(r.totals).map((e) => [e[0], typeof e[1] === "number" ? round(e[1], e[1] < 1 && e[1] > 0 ? 3 : 0) : e[1]])),
      progress_vs_goal: Object.fromEntries(Object.entries(r.progress).map((e) => [e[0], round(e[1], 3)])),
      progress_note: "expectedByPace = share of time elapsed from 15 Jan to event day (straight-line pace, an assumption)",
      campaigns: r.campaigns.map((c) => ({
        name: c.name, id: c.id, channel: c.channel, owner: c.owner, status: c.status, budget_inr: c.budget,
        budget_note: "per-campaign budget is not in source data; default = actual spend; may have been edited",
        simulated_new_campaign: c.simulated, spend_inr: c.spend, impressions: c.impressions, clicks: c.clicks,
        landing_sessions: c.sessions, anonymous_registration_starts: c.regStarts,
        identified_people: c.identified, registered_people: c.registered, current_status: { confirmed: c.confirmed, waitlisted: c.waitlisted, cancelled: c.cancelled, interested: c.interested },
        attended: c.attended, projected_attendees_if_before_event: r.eventStarted ? null : c.projectedAttendees,
        registration_rate: round(c.regRate, 3), show_up_rate: round(c.showRate, 3),
        cost_per_identified: round(c.costPerIdentified), cost_per_registration: round(c.costPerRegistration), cost_per_attendee: round(c.costPerAttendee),
        opt_outs: c.optOuts, email_opens: c.emailOpens, brochure_downloads: c.brochure,
        health_flag: c.health, health_based_on: c.healthMetric, health_value: round(c.healthValue), recommendation: c.recommendation, bottleneck_stage: c.bottleneck, notes: c.notes,
      })),
      thresholds: { before_event: "cost per registration: green <= 80, amber <= 150, red > 150", after_event_start: "cost per attendee: green <= 110, amber <= 150, red > 150", meaning: "green = scale, amber = change, red = stop or shrink" },
      daily_totals: r.days.filter((d) => d.spend || d.newIdentified || d.newRegistered || d.newAttended).map((d) => [d.date, d.spend, d.newIdentified, d.newRegistered, d.newAttended]),
      daily_totals_columns: ["date", "net spend", "new identified people", "new registered people", "new verified attendees"],
      weekly_by_campaign: weekly(),
      tasks: STATE.tasks.map((t) => ({ title: t.title, campaign: t.campaign, owner: t.owner, due: t.due, priority: t.priority, status: t.status, source: t.source })),
      assumptions: { expected_show_up_rate_for_projections: STATE.assumptions.showRate, pace: "straight line from 15 Jan to event day", campaign_budgets: "defaults equal actual 2025 spend" },
      data_quality: r.quality,
      owners: [...new Set(STATE.campaigns.map((c) => c.owner))],
      not_in_dataset: ["college or institution names", "student age, gender, year, course", "city or location of people", "ticket price or revenue",
        "satisfaction or feedback", "per-campaign budgets (only overall budget)", "which session/stage people attended", "demographics of walk-ins"],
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
    const wait = document.createElement("div"); wait.className = "msg thinking"; wait.textContent = "Analysing the data…";
    $("chatLog").appendChild(wait); $("chatLog").scrollTop = $("chatLog").scrollHeight;
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: chatHistory, appData: appData() }) });
      const j = await r.json();
      wait.remove();
      if (!r.ok) { const d = addMsg("assistant", "Sorry, the AI service returned an error: " + (j.error || r.status), false); d.classList.add("error"); chatHistory.pop(); return; }
      addMsg("assistant", j.reply, true);
    } catch (e) {
      wait.remove();
      const d = addMsg("assistant", "Couldn't reach the AI service (" + e.message + "). If you opened the file directly, the chat only works on the deployed site.", false);
      d.classList.add("error"); chatHistory.pop();
    }
  }

  window.addEventListener("DOMContentLoaded", init);
})();
