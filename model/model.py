# channel: (cost per identified person, reg rate, show rate, ceiling on identified people)
base = {
 "College Partnerships": (62, .90, .86, 750),
 "Student Referrals":    (46.3, .85, .79, 615),
 "Campus Ambassadors":   (70, .87, .75, 900),
 "Community Groups":     (64, .80, .82, 375),
 "Organic Search":       (48.3, .86, .78, 375),
 "Paid Social":          (97, .71, .50, 10**9),
 "Creator Partners":     (120, .71, .50, 10**9),
}
def run(budget, rates, walkins=125, label=""):
    tot_s=tot_i=tot_r=tot_a=0
    print(f"--- {label}")
    for ch,b in budget.items():
        cpi,rr,sr,cap = rates[ch]
        ident=min(b/cpi,cap); reg=ident*rr; att=reg*sr
        tot_s+=b; tot_i+=ident; tot_r+=reg; tot_a+=att
        print(f"{ch:22s} ₹{b:>7,.0f}  ident {ident:5.0f}  reg {reg:5.0f}  att {att:5.0f}  ₹/att {b/att if att else 0:5.0f}")
    print(f"TOTAL ₹{tot_s:,.0f}  ident {tot_i:.0f}  reg {tot_r:.0f}  att {tot_a:.0f} + walk-ins {walkins} = {tot_a+walkins:.0f}")
b = {"College Partnerships":46500,"Student Referrals":28500,"Campus Ambassadors":63000,"Community Groups":24000,
     "Organic Search":18000,"Paid Social":90000,"Creator Partners":20000}
run(b, base, label="BASE: same rates, budget shifted (₹10k kept for reminders)")
# stretch: reminders/group commitment lift show rates; bigger partnership ceilings
st = dict(base)
st["College Partnerships"]=(62,.90,.90,1200)
st["Student Referrals"]=(46.3,.85,.85,900)
st["Campus Ambassadors"]=(70,.87,.82,1200)
st["Community Groups"]=(64,.80,.85,500)
st["Organic Search"]=(48.3,.86,.82,450)
st["Paid Social"]=(97,.71,.60,10**9)
st["Creator Partners"]=(120,.71,.55,10**9)
s = {"College Partnerships":74400,"Student Referrals":41700,"Campus Ambassadors":84000,"Community Groups":32000,
     "Organic Search":21700,"Paid Social":36200,"Creator Partners":0}
run(s, st, walkins=200, label="STRETCH: show-rate lifts + more colleges, paid cut (₹10k kept for reminders)")
print("2025 actual: ₹274,000 -> 2,050 attendees, ₹134/attendee")
