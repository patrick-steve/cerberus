// Counts-only summary of runs/backtest/streamflow-openings.json -> runs/backtest/SUMMARY.md.
// Usage: tsx scripts/backtest-streamflow-summary.ts. No CoinGecko calls; no prices.
import { readFileSync, writeFileSync } from "node:fs";

const d = JSON.parse(readFileSync("runs/backtest/streamflow-openings.json", "utf8"));
const rows: any[] = d.rows;
const n = (f: (r: any) => boolean, rs = rows) => rs.filter(f).length;
const opened = (r: any) => r.cerberus?.outcome === "EARNED";
const ok = rows.filter((r) => r.dataStatus === "ok");
const kept = ok.filter((r) => !opened(r));
const earned = ok.filter(opened);
const under = (k: string, rs: any[]) => `${n((r) => r[k] !== null && r[k] < 1, rs)} of ${n((r) => r[k] !== null, rs)}`;
const at = (k: string, rs: any[]) => `${n((r) => r[k] !== null && r[k] >= 1, rs)} of ${n((r) => r[k] !== null, rs)}`;
const byKey = (rs: any[], f: (r: any) => string) => {
  const m = new Map<string, number>();
  for (const r of rs) m.set(f(r), (m.get(f(r)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const mature = ok.filter((r) => r.windowCouldRun);
const youngOk = ok.filter((r) => !r.windowCouldRun);
const mostlyBelow = (rs: any[]) => n((r) => r.afterShareAtOrAbove !== null && r.afterShareAtOrAbove < 0.5, rs);
const withShare = (rs: any[]) => n((r) => r.afterShareAtOrAbove !== null, rs);

const lines: string[] = [];
const L = (s = "") => lines.push(s);
L("# Backtest: Cerberus's checker on every real Streamflow price lock that opened on a price");
L();
L(`Generated ${d.generated.slice(0, 10)} by \`scripts/backtest-streamflow.ts\` (rows: \`runs/backtest/streamflow-openings.json\`). Counts only; no prices.`);
L();
L("## What was tested");
L(`- Input: ${d.input.entries} Streamflow contracts whose last oracle price met the target before any expiry. Used: **${d.input.locksUsed} locks** (all \`kind == "lock"\`: a full unlock at a price step). Dropped: ${d.input.droppedNonLock} vesting contracts (a rate change at the top of a price band, not a price unlock).`);
L(`- ${new Set(rows.map((r) => r.mint)).size} distinct tokens; trigger dates ${rows.map((r) => r.trigDate).sort()[0]} to ${rows.map((r) => r.trigDate).sort().slice(-1)[0]}.`);
L("- Each lock: Cerberus's own checker (`lib/checker/check.ts`) run at the trigger second with Streamflow's own target: 7-day hold, counted pools, at least 80% of hours traded, at most 10% of traded hours below target, last 5 minutes at or above. Trade-level screens (real traders, team buying) need live data and were not applied, so the replay is if anything easier to pass than a live check.");
L("- Afterwards: cross-pool hourly volume-weighted value over the same pools for the 7 days after the trigger, as a ratio to the target.");
L();
L("## Headline counts");
L(`- Opened on price at Streamflow: **${rows.length}** locks.`);
L(`- Usable CoinGecko data (a counted pool with trades): **${ok.length}**. No usable data: ${rows.length - ok.length} (${byKey(rows.filter((r) => r.dataStatus !== "ok"), (r) => r.dataStatus).map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ")}).`);
L(`- Cerberus would have opened: **${n(opened)}**. Kept locked: **${rows.length - n(opened)}** (${kept.length} of them with usable data; every no-data lock also stays locked, because the checker fails closed).`);
L(`- Why kept locked (usable data): ${byKey(kept, (r) => r.cerberus.reason).map(([k, v]) => `${k}: ${v}`).join("; ")}.`);
L(`- Lock already 7 days old at the trigger (the hold window could run): ${mature.length} of ${ok.length} usable. Younger: ${youngOk.length}; for those Cerberus could not have opened yet at all.`);
L();
L("## What the price did after Streamflow opened");
L(`- Of the ${kept.length} Cerberus would have kept locked (usable data): back under the target **24 h later: ${under("ratio24h", kept)}**; **7 days later: ${under("ratio7d", kept)}** (the rest had no trade near that time).`);
L(`- Of those, below the target in most traded hours of the following week: ${mostlyBelow(kept)} of ${withShare(kept)}.`);
L(`- Mature-window locks only (Cerberus ran the full 7-day test): under the target 24 h later ${under("ratio24h", mature.filter((r) => !opened(r)))}; 7 days later ${under("ratio7d", mature.filter((r) => !opened(r)))}.`);
if (earned.length) {
  L(`- Of the ${earned.length} Cerberus would have opened: still at or above the target 24 h later ${at("ratio24h", earned)}; 7 days later ${at("ratio7d", earned)}.`);
  L();
  L("## Locks Cerberus would have opened");
  for (const r of earned)
    L(`- \`${r.contract}\` (mint \`${r.mint}\`), triggered ${r.trigDate}: at or above target in ${r.cerberus.hoursAtOrAbove} of ${r.cerberus.tradedHours} traded hours before the trigger; after: ${r.afterHoursAtOrAbove} of ${r.afterTradedHours} traded hours at or above, ratio to target ${r.ratio24h ?? "n/a"} at +24 h and ${r.ratio7d ?? "n/a"} at +7 d.`);
} else {
  L("- Cerberus would have opened none of them, so there is no \"opened and held\" count.");
}
const d7 = rows.filter((r) => r.cerberusAtDay7);
if (d7.length) {
  const e7 = d7.filter((r) => r.cerberusAtDay7.outcome === "EARNED");
  L();
  L("## Follow-up: the young locks at the earliest moment Cerberus could decide");
  L(`- The ${d7.length} usable locks too young at the trigger were re-checked once, with the same checker and target, at lock start + 7 days (pools that existed by the lock start).`);
  L(`- Cerberus would have opened: **${e7.length}**. Kept locked: ${d7.length - e7.length} (${byKey(d7.filter((r) => r.cerberusAtDay7.outcome !== "EARNED"), (r) => r.cerberusAtDay7.reason).map(([k, v]) => `${k}: ${v}`).join("; ")}).`);
  for (const r of e7) {
    const a = r.cerberusAtDay7.after;
    L(`- **Opened by Cerberus: \`${r.contract}\`** (mint \`${r.mint}\`). Streamflow opened it ${r.trigDate}, minutes after the lock started; Cerberus would have opened it ${r.cerberusAtDay7.date}, after it sat at or above the target in ${r.cerberusAtDay7.hoursAtOrAbove} of ${r.cerberusAtDay7.tradedHours} traded hours. ${a ? `In the 7 days after that opening it was at or above the target in ${a.hoursAtOrAbove} of ${a.tradedHours} traded hours; ratio to target ${a.ratio24h} at +24 h and ${a.ratio7d} at +7 d.` : ""}`);
  }
  for (const r of d7.filter((r) => r.cerberusAtDay7.reason === "Pools disagree"))
    L(`- Near miss: \`${r.contract}\` (mint \`${r.mint}\`) held the target in ${r.cerberusAtDay7.hoursAtOrAbove} of ${r.cerberusAtDay7.tradedHours} traded hours but its counted pools disagreed by more than 5%, so Cerberus kept it locked at that check. A single check time only: a later check could have opened it.`);
  L(`- Only one check time per lock: this does not show whether Cerberus would have opened a lock on a later day.`);
}
L();
L("## Caveats");
L("- **Pools:** CoinGecko's pool list page 1 only (up to 20 pools), ranked by today's reserve. Old main pools can be missing (gooncoin in the 13-token check), and dead tokens' pools can show no candles at all; those are counted as no data, not as a pass or fail of Streamflow's print.");
L("- **Dust prints** can still sit inside hourly volume-weighted values; they push values up, so they make a lock look closer to holding, not less.");
L("- **Locks younger than 7 days at the trigger** could not have been opened by a 7-day rule at that moment by design. This backtest does not say whether Cerberus would have opened them later.");
L("- **The set is a floor:** a lock counts as price-opened only if its last stored oracle print met the target; closed proxies are invisible. Sibling contracts on one token and trigger minute are counted separately, so the counts are per lock, not per token.");
L("- **+24 h / +7 d values** are the last traded hour at or before that time (within 6 h / 24 h); no trade in that span is left blank, never guessed.");
L("- Trade-level screens (traders, team-funded buying) were not replayed: CoinGecko keeps only 24 h of trades.");
writeFileSync("runs/backtest/SUMMARY.md", lines.join("\n") + "\n");
console.log(lines.join("\n"));
