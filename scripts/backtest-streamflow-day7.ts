// Follow-up to backtest-streamflow.ts: for locks too young at Streamflow's trigger for a 7-day
// window, run the same checker once at the earliest moment it could decide (lock start + 7 days),
// with the same target. Adds `cerberusAtDay7` to rows of runs/backtest/streamflow-openings.json.
// Usage: tsx scripts/backtest-streamflow-day7.ts [triggered.json] [--max-calls 1200]. No prices.
import { readFileSync, writeFileSync } from "node:fs";
import { check } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { REASON_LABEL, Reason } from "../lib/checker/reasons";
import { Outcome } from "../lib/chain/program";
import { cgGet, poolOhlcv, stats, Candle } from "../lib/checker/cg";

const H = 3600, DAY = 86400, HOLD = 168;
const args = process.argv.slice(2);
const mcAt = args.indexOf("--max-calls");
const MAX_CALLS = mcAt >= 0 ? Number(args.splice(mcAt, 2)[1]) : 1200;
const locks: any[] = JSON.parse(readFileSync(args[0] ?? "../research/data/earned-unlocks-check/triggered.json", "utf8")).filter((l: any) => l.kind === "lock");
const OUT = "runs/backtest/streamflow-openings.json";
const doc = JSON.parse(readFileSync(OUT, "utf8"));
const r4 = (x: number | null) => (x === null ? null : Number(x.toPrecision(4)));

async function choose(mint: string, existedBy: number, max = 5): Promise<string[]> { // = lib/checker/pools.ts choosePools, cached list
  const d = await cgGet(`/onchain/networks/solana/tokens/${mint}/pools`, { page: 1 }, { ttlSec: Infinity });
  const a = (d?.data ?? []).map((p: any) => ({
    address: p.attributes.address, reserveUsd: Number(p.attributes.reserve_in_usd ?? 0),
    createdTs: p.attributes.pool_created_at ? Math.floor(Date.parse(p.attributes.pool_created_at) / 1000) : 0,
    baseMint: String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, ""),
    quoteMint: String(p.relationships?.quote_token?.data?.id ?? "").replace(/^solana_/, ""),
  })).filter((p: any) => (p.baseMint === mint || p.quoteMint === mint) && p.createdTs > 0 && p.createdTs <= existedBy);
  a.sort((x: any, y: any) => y.reserveUsd - x.reserveUsd);
  if (!a.length) return [];
  const top = a[0].reserveUsd;
  return [a[0], ...a.slice(1).filter((p: any) => p.reserveUsd >= 25_000 && p.reserveUsd >= 0.1 * top)].slice(0, max).map((p: any) => p.address);
}

doc.method.day7 = "locks too young at the trigger: the same checker and target run once at lock start + 7 days (pools that existed by the lock start); a single moment, not every later hour";
for (const row of doc.rows) {
  if (row.windowCouldRun || row.dataStatus !== "ok" || row.cerberusAtDay7) continue;
  if (stats.net >= MAX_CALLS) { console.log("stopping at call cap", stats.net); break; }
  const l = locks.find((x) => x.contract.startsWith(row.contract));
  const T = l.start + HOLD * H + 60;
  const pools = await choose(l.mint, l.start);
  if (!pools.length) { row.cerberusAtDay7 = { date: new Date(T * 1000).toISOString().slice(0, 10), outcome: "NOT_YET", reason: "No market old enough to count (fails closed)" }; continue; }
  const rule: Rule = {
    v: 1, network: "solana", mint: l.mint, pools, start: l.start, mode: "replay",
    baseline: { start: l.start - 7 * DAY, end: l.start }, hold_hours: HOLD,
    milestones: [{ price_usd: l.target }], screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: T + 365 * DAY,
  };
  const v = await check(rule, 0, T);
  const e = v.evidence;
  row.cerberusAtDay7 = {
    date: new Date(T * 1000).toISOString().slice(0, 10), afterStreamflowHours: Math.round((T - l.trig) / H),
    outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason as Reason], tradedHours: e.tradedHours, fullHours: e.fullHours,
    hoursAtOrAbove: e.hoursAtOrAbove, windowRatio: r4(e.windowRatio), edgeRatio: r4(e.edgeRatio), poolsCounted: pools.length,
  };
  writeFileSync(OUT, JSON.stringify(doc, null, 1));
  console.log(row.contract, row.cerberusAtDay7.date, row.cerberusAtDay7.outcome, "|", row.cerberusAtDay7.reason, `| ${e.hoursAtOrAbove}/${e.tradedHours} | net ${stats.net}`);
}
// For locks Cerberus would have opened at day 7: the price over the 7 days after that opening,
// same method as backtest-streamflow.ts after() (ratios to the target only).
const tp = (c: Candle) => (c[2] + c[3] + c[4]) / 3;
for (const row of doc.rows) {
  const d7 = row.cerberusAtDay7;
  if (!d7 || d7.outcome !== "EARNED" || d7.after) continue;
  const l = locks.find((x) => x.contract.startsWith(row.contract));
  const T = l.start + HOLD * H + 60, end = T + 7 * DAY;
  const series: Candle[][] = [];
  for (const p of await choose(l.mint, l.start)) series.push(await poolOhlcv(p, "hour", Math.ceil(end / H) * H + H, HOLD + 3, l.mint, true));
  const hs: { h: number; v: number | null }[] = [];
  for (let h = Math.ceil(T / H) * H; h + H <= end; h += H) {
    let num = 0, den = 0;
    for (const cs of series) for (const c of cs) if (c[0] === h && c[5] > 0) { num += tp(c) * c[5]; den += c[5]; }
    hs.push({ h, v: den > 0 ? num / den : null });
  }
  const traded = hs.filter((x) => x.v !== null);
  const at = (n: number, back: number) => { const c = traded.filter((x) => x.h + H <= T + n && x.h + H > T + n - back * H); return c.length ? (c[c.length - 1].v as number) / l.target : null; };
  d7.after = {
    tradedHours: traded.length, fullHours: hs.length, hoursAtOrAbove: traded.filter((x) => (x.v as number) >= l.target).length,
    ratio24h: r4(at(DAY, 6)), ratio7d: r4(at(7 * DAY, 24)),
  };
  console.log(row.contract, "after day-7 opening", d7.after);
}
writeFileSync(OUT, JSON.stringify(doc, null, 1));
console.log("calls", stats);
