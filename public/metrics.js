// Growth Center metrics engine.
// Turns raw source rows + user edits into cleaned, "as of date" metrics.
// Works in the browser (window.Metrics) and in Node (module.exports) for testing.
(function (root) {
  "use strict";

  // ---------- helpers ----------
  function dedupe(rows, idIndex) {
    const seen = new Set();
    const out = [];
    let removed = 0;
    for (const r of rows) {
      const id = Array.isArray(r) ? r[idIndex] : r[idIndex];
      if (seen.has(id)) { removed++; continue; }
      seen.add(id);
      out.push(r);
    }
    return { rows: out, removed: removed };
  }
  function div(a, b) { return b ? a / b : null; }
  function endOfDay(dateStr) { return dateStr + " 23:59:59"; }
  function addDays(dateStr, n) {
    const d = new Date(dateStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
  }

  // ---------- build the cleaned base tables once ----------
  // raw = contents of data.json (never changed)
  // state = user-editable layer (campaigns, targets, marketing rows, extra status changes, tasks, assumptions)
  function prepare(raw) {
    const quality = {};
    const people = dedupe(raw.people, 0); quality.people_duplicates = people.removed;
    const inter = dedupe(raw.interactions, 0); quality.interaction_duplicates = inter.removed;
    const regs = dedupe(raw.registrations, 0); quality.registration_duplicates = regs.removed;
    const hist = dedupe(raw.history, 0); quality.history_duplicates = hist.removed;
    const chk = dedupe(raw.checkins, 0); quality.checkin_duplicates = chk.removed;
    const mkt = dedupe(raw.marketing, 0); quality.marketing_duplicates = mkt.removed;

    const personType = {};
    const typeCounts = {};
    for (const p of people.rows) {
      personType[p[0]] = p[1];
      typeCounts[p[1]] = (typeCounts[p[1]] || 0) + 1;
    }
    quality.person_types = typeCounts;

    return {
      people: people.rows,            // [id, type, first_seen, first_touch, first_campaign]
      interactions: inter.rows,       // [id, person, campaign, at, type]
      registrations: regs.rows,       // [id, person, campaign, at]
      history: hist.rows,             // [id, reg, person, campaign, at, status]
      checkins: chk.rows,             // [id, person, reg, campaign, at, result, verification, source]
      marketingClean: mkt.rows,       // [id, campaign, date, impr, clicks, reach, sessions, regStarts, spend, platform]
      personType: personType,
      quality: quality,
      event: raw.event,
    };
  }

  // Initial editable state built from the raw data.
  function initialState(raw, base) {
    const spendByCampaign = {};
    for (const m of base.marketingClean) spendByCampaign[m[1]] = (spendByCampaign[m[1]] || 0) + m[8];
    return {
      version: 1,
      campaigns: raw.campaigns.map(function (c) {
        return {
          id: c.id, name: c.name, channel: c.channel, owner: c.owner, audience: c.audience,
          objective: c.objective, start: c.start, end: c.end,
          status: "Active",
          // Per-campaign budget is not in the source data. Default = what was actually spent (assumption, editable).
          budget: spendByCampaign[c.id] || 0,
          notes: "",
          simulated: false,
        };
      }),
      targets: raw.targets.map(function (t) { return Object.assign({}, t); }),
      marketing: base.marketingClean.map(function (m) {
        return { id: m[0], campaign: m[1], date: m[2], impressions: m[3], clicks: m[4], reach: m[5],
                 sessions: m[6], regStarts: m[7], spend: m[8], platform: m[9], edited: false };
      }),
      statusChanges: [],   // user-added registration status versions {id, reg, at, status}
      tasks: [],
      assumptions: { showRate: 0.73, paceStart: raw.event.history_start },
    };
  }

  // ---------- main computation ----------
  function compute(base, state, asOf) {
    const T = endOfDay(asOf);
    const ext = function (pid) { return base.personType[pid] === "external"; };
    const camps = state.campaigns;
    const byId = {};
    for (const c of camps) {
      byId[c.id] = {
        id: c.id, name: c.name, channel: c.channel, owner: c.owner, status: c.status, budget: c.budget,
        notes: c.notes, simulated: c.simulated,
        spend: 0, impressions: 0, clicks: 0, sessions: 0, regStarts: 0,
        identified: 0, registered: 0, confirmed: 0, waitlisted: 0, cancelled: 0, interested: 0,
        attended: 0, optOuts: 0, emailOpens: 0, brochure: 0,
      };
    }
    const walkin = { identified: 0, attended: 0 };

    // targets in force at the selected date
    const targets = state.targets.slice().sort(function (a, b) { return a.effective_at < b.effective_at ? -1 : 1; });
    let target = targets[0];
    for (const t of targets) if (t.effective_at <= T) target = t;

    // marketing (anonymous counts + spend)
    let spend = 0;
    const dailySpend = {};
    for (const m of state.marketing) {
      if (m.date > asOf) continue;
      const c = byId[m.campaign]; if (!c) continue;
      c.spend += m.spend; c.impressions += m.impressions; c.clicks += m.clicks;
      c.sessions += m.sessions; c.regStarts += m.regStarts;
      spend += m.spend;
      dailySpend[m.date] = (dailySpend[m.date] || 0) + m.spend;
    }

    // identified people
    let identified = 0;
    const dailyIdentified = {};
    for (const p of base.people) {
      if (p[1] !== "external" || !p[2] || p[2] > T) continue;
      identified++;
      const day = p[2].slice(0, 10);
      dailyIdentified[day] = (dailyIdentified[day] || 0) + 1;
      if (p[4] && byId[p[4]]) byId[p[4]].identified++;
      else walkin.identified++;
    }

    // engagement
    for (const it of base.interactions) {
      if (it[3] > T || !ext(it[1])) continue;
      const c = byId[it[2]]; if (!c) continue;
      if (it[4] === "opted_out") c.optOuts++;
      else if (it[4] === "nurture_email_opened") c.emailOpens++;
      else if (it[4] === "brochure_download") c.brochure++;
    }

    // registrations: distinct external people with a registration
    const regPeople = new Set();
    const regCampaign = {};
    const dailyReg = {};
    const regPeopleByCamp = {};
    for (const r of base.registrations) {
      if (r[3] > T || !ext(r[1])) continue;
      regCampaign[r[0]] = r[2];
      if (!regPeople.has(r[1])) {
        regPeople.add(r[1]);
        const day = r[3].slice(0, 10);
        dailyReg[day] = (dailyReg[day] || 0) + 1;
      }
      (regPeopleByCamp[r[2]] = regPeopleByCamp[r[2]] || new Set()).add(r[1]);
    }
    for (const cid in regPeopleByCamp) if (byId[cid]) byId[cid].registered = regPeopleByCamp[cid].size;

    // latest status version per registration, as of T (source history + user changes)
    const latest = {};
    let flips = 0;
    const versionsPerReg = {};
    const allHist = base.history.map(function (h) { return { reg: h[1], at: h[4], status: h[5], id: h[0] }; })
      .concat(state.statusChanges.map(function (s) { return { reg: s.reg, at: s.at, status: s.status, id: s.id }; }));
    for (const h of allHist) {
      if (h.at > T || !(h.reg in regCampaign)) continue;
      versionsPerReg[h.reg] = (versionsPerReg[h.reg] || 0) + 1;
      const cur = latest[h.reg];
      if (!cur || h.at > cur.at || (h.at === cur.at && h.id > cur.id)) latest[h.reg] = h;
    }
    const statusTotals = { interested: 0, confirmed: 0, waitlisted: 0, cancelled: 0 };
    for (const reg in latest) {
      const st = latest[reg].status;
      statusTotals[st] = (statusTotals[st] || 0) + 1;
      const c = byId[regCampaign[reg]];
      if (c && st in c) c[st]++;
      if (versionsPerReg[reg] > 2) flips++;
    }

    // attendance: distinct external people with an admitted + verified check-in
    const attended = new Set();
    const attendedByCamp = {};
    const dailyAtt = {};
    const q = { denied: 0, pending: 0, unverified: 0, nonExternalCheckins: 0, repeatAdmissions: 0 };
    for (const ck of base.checkins) {
      if (ck[4] > T) continue;
      if (!ext(ck[1])) { q.nonExternalCheckins++; continue; }
      if (ck[5] === "denied") { q.denied++; continue; }
      if (ck[5] !== "admitted") { q.pending++; continue; }
      if (ck[6] !== "verified") { q.unverified++; continue; }
      if (attended.has(ck[1])) { q.repeatAdmissions++; continue; }
      attended.add(ck[1]);
      const day = ck[4].slice(0, 10);
      dailyAtt[day] = (dailyAtt[day] || 0) + 1;
      const cid = ck[3];
      if (cid && byId[cid]) byId[cid].attended++;
      else walkin.attended++;
    }

    // per-campaign rates, health and bottleneck
    const eventStarted = T >= base.event.starts_at;
    const list = Object.values(byId);
    const totIdent = list.reduce(function (s, c) { return s + c.identified; }, 0);
    const totReg = list.reduce(function (s, c) { return s + c.registered; }, 0);
    const totAtt = list.reduce(function (s, c) { return s + c.attended; }, 0);
    const avgRegRate = div(totReg, totIdent);
    const avgShow = div(totAtt, totReg);
    for (const c of list) {
      c.regRate = div(c.registered, c.identified);
      c.showRate = eventStarted ? div(c.attended, c.registered) : null;
      c.costPerIdentified = div(c.spend, c.identified);
      c.costPerRegistration = div(c.spend, c.registered);
      c.costPerAttendee = eventStarted ? div(c.spend, c.attended) : null;
      c.budgetUsed = div(c.spend, c.budget);
      c.projectedAttendees = eventStarted ? c.attended : Math.round(c.confirmed * state.assumptions.showRate);
      // health thresholds (same as Slide 3)
      let metric, value;
      if (eventStarted && c.attended) { metric = "cost per attendee"; value = c.costPerAttendee; }
      else { metric = "cost per registration"; value = c.costPerRegistration; }
      let health = "grey";
      if (value != null) {
        if (eventStarted) health = value <= 110 ? "green" : value <= 150 ? "amber" : "red";
        else health = value <= 80 ? "green" : value <= 150 ? "amber" : "red";
      }
      c.health = health; c.healthMetric = metric; c.healthValue = value;
      c.recommendation = health === "green" ? "Scale" : health === "amber" ? "Change" : health === "red" ? "Stop or shrink" : "Not enough data";
      // bottleneck: the funnel stage furthest below the all-campaign average
      const gaps = [];
      if (c.regRate != null && avgRegRate) gaps.push({ stage: "identified → registered", gap: c.regRate - avgRegRate });
      if (c.showRate != null && avgShow) gaps.push({ stage: "registered → attended", gap: c.showRate - avgShow });
      gaps.sort(function (a, b) { return a.gap - b.gap; });
      c.bottleneck = gaps.length && gaps[0].gap < -0.03 ? gaps[0].stage : null;
    }

    // pace: straight line from history start to event day (assumption)
    const start = state.assumptions.paceStart || base.event.history_start;
    const eventDay = base.event.starts_at.slice(0, 10);
    const totalDays = daysBetween(start, eventDay);
    const elapsed = Math.max(0, Math.min(totalDays, daysBetween(start, asOf)));
    const paceShare = totalDays ? elapsed / totalDays : 1;

    const confirmedNow = statusTotals.confirmed || 0;
    const projectedAttendees = eventStarted ? attended.size : Math.round(confirmedNow * state.assumptions.showRate) + 0;

    // daily series
    const days = [];
    let d = base.event.history_start;
    const cum = { spend: 0, identified: 0, registered: 0, attended: 0 };
    while (d <= asOf && d <= base.event.history_end) {
      cum.spend += dailySpend[d] || 0; cum.identified += dailyIdentified[d] || 0;
      cum.registered += dailyReg[d] || 0; cum.attended += dailyAtt[d] || 0;
      days.push({ date: d, spend: dailySpend[d] || 0, newIdentified: dailyIdentified[d] || 0,
                  newRegistered: dailyReg[d] || 0, newAttended: dailyAtt[d] || 0,
                  cumSpend: cum.spend, cumIdentified: cum.identified, cumRegistered: cum.registered, cumAttended: cum.attended });
      d = addDays(d, 1);
    }

    const negativeSpendRows = state.marketing.filter(function (m) { return m.spend < 0 && m.date <= asOf; }).length;

    return {
      asOf: asOf,
      eventStarted: eventStarted,
      target: target,
      totals: {
        identified: identified, registered: regPeople.size, attended: attended.size,
        spend: spend, budget: target.budget,
        confirmed: statusTotals.confirmed || 0, waitlisted: statusTotals.waitlisted || 0,
        cancelled: statusTotals.cancelled || 0, interested: statusTotals.interested || 0,
        walkinIdentified: walkin.identified, walkinAttended: walkin.attended,
        projectedAttendees: projectedAttendees,
        costPerAttendee: eventStarted ? div(spend, attended.size) : null,
        costPerRegistration: div(spend, regPeople.size),
        regRate: div(regPeople.size, identified - walkin.identified),  // walk-ins could not register online
        showRate: eventStarted ? div(attended.size, regPeople.size) : null,
      },
      progress: {
        identified: div(identified, target.identified_goal),
        registered: div(regPeople.size, target.registration_goal),
        attended: div(eventStarted ? attended.size : projectedAttendees, target.visitor_goal),
        spend: div(spend, target.budget),
        expectedByPace: paceShare,
      },
      campaigns: list,
      days: days,
      quality: Object.assign({}, base.quality, q, { statusFlipRegistrations: flips, negativeSpendRows: negativeSpendRows }),
    };
  }

  const api = { prepare: prepare, initialState: initialState, compute: compute, addDays: addDays };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Metrics = api;
})(this);
