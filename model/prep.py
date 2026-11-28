import pandas as pd, json, sys
x = pd.ExcelFile(sys.argv[1]); out = sys.argv[2]
def ts(v):
    if pd.isna(v): return None
    return pd.Timestamp(v).strftime("%Y-%m-%d %H:%M:%S")
def d(v): return pd.Timestamp(v).strftime("%Y-%m-%d")
def nn(v): return None if pd.isna(v) else v
data = {}
ev = x.parse("Event").iloc[0]
data["event"] = {"name": ev.event_name, "history_start": d(ev.history_start), "history_end": d(ev.history_end),
                 "starts_at": ts(ev.event_starts_at), "ends_at": ts(ev.event_ends_at)}
data["targets"] = [{"effective_at": ts(r.effective_at), "identified_goal": int(r.identified_external_people_goal),
                    "registration_goal": int(r.registration_goal), "visitor_goal": int(r.unique_external_visitors_goal),
                    "budget": int(r.marketing_budget_inr), "version": r.target_version} for r in x.parse("Targets").itertuples()]
data["campaigns"] = [{"id": r.campaign_id, "name": r.campaign_name, "channel": r.channel, "audience": r.target_audience,
                      "objective": r.objective, "owner": r.owner_name, "start": d(r.planned_start_at), "end": d(r.planned_end_at)}
                     for r in x.parse("Campaigns").itertuples()]
# raw (NOT deduplicated) source rows: the app cleans them itself
dm = x.parse("Daily Marketing")
data["marketing"] = [[r.activity_id, r.campaign_id, d(r.activity_date), int(r.impressions), int(r.clicks), int(r.reported_reach),
                      int(r.landing_page_sessions), int(r.registration_starts), int(r.marketing_spend_inr), r.platform] for r in dm.itertuples()]
pe = x.parse("People")
data["people"] = [[r.person_id, r.person_type, ts(r.first_seen_at), r.first_touch_source, nn(r.first_campaign_id)] for r in pe.itertuples()]
ie = x.parse("Interest and Engagement")
data["interactions"] = [[r.interaction_id, r.person_id, r.campaign_id, ts(r.occurred_at), r.event_type] for r in ie.itertuples()]
rg = x.parse("Registrations")
data["registrations"] = [[r.registration_id, r.person_id, r.campaign_id, ts(r.registered_at)] for r in rg.itertuples()]
rh = x.parse("Registration History")
data["history"] = [[r.history_id, r.registration_id, r.person_id, r.campaign_id, ts(r.effective_at), r.status] for r in rh.itertuples()]
ck = x.parse("Check-ins")
data["checkins"] = [[r.event_id, r.person_id, nn(r.registration_id), nn(r.campaign_id), ts(r.occurred_at), r.result, r.verification, r.source] for r in ck.itertuples()]
json.dump(data, open(out, "w"), separators=(",", ":"))
print("rows", {k: len(v) for k, v in data.items() if isinstance(v, list)})
