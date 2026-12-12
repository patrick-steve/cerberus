// Backtest: run Cerberus's own checker over every real Streamflow price lock that opened on a
// price, at the second it opened, with the lock's own target. Then measure what the price did
// in the 7 days after. Same rule shape as scripts/replay-streamflow.ts (7-day hold, counted
// pools, DEFAULT_SCREENS); pools by the deterministic listing rule (scripts/replay.ts).
// Usage: tsx scripts/backtest-streamflow.ts [triggered.json] [--max-calls 2800]
// Writes runs/backtest/streamflow-openings.json after every lock (resumes from it).
// Output holds ratios to the target, counts and dates only: never a USD price.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { check } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { REASON_LABEL, Reason } from "../lib/checker/reasons";
import { Outcome } from "../lib/chain/program";
import { cgGet, poolOhlcv, stats, Candle } from "../lib/checker/cg";

const H = 3600, DAY = 86400, HOLD = 168;
const args = process.argv.slice(2);
const mcAt = args.indexOf("--max-calls");
const MAX_CALLS = mcAt >= 0 ? Number(args.splice(mcAt, 2)[1]) : 2800;
const input = args[0] ?? "../research/data/earned-unlocks-check/triggered.json";
const OUT_DIR = "runs/backtest", OUT = `${OUT_DIR}/streamflow-openings.json`;

interface Lock { contract: string; kind: string; mint: string; target: number; start: number; trig: number; expiry: number; last: number }
const all: Lock[] = JSON.parse(readFileSync(input, "utf8"));

// Pool list, cached for good (lib's tokenPools re-reads after 5 min; same URL, so same cache file).
interface P { address: string; reserveUsd: number; createdTs: number; baseMint: string; quoteMint: string }
const poolLists = new Map<string, P[]>();
async function listed(mint: string): Promise<P[]> {
  if (poolLists.has(mint)) return poolLists.get(mint)!;
  const d = await cgGet(`/onchain/networks/solana/tokens/${mint}/pools`, { page: 1 }, { ttlSec: Infinity });
  const ps: P[] = (d?.data ?? []).map((p: any) => ({
    address: p.attributes.address, reserveUsd: Number(p.attributes.reserve_in_usd ?? 0),
    createdTs: p.attributes.pool_created_at ? Math.floor(Date.parse(p.attributes.pool_created_at) / 1000) : 0,
    baseMint: String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, ""),
    quoteMint: String(p.relationships?.quote_token?.data?.id ?? "").replace(/^solana_/, ""),
  }));
  poolLists.set(mint, ps);
  return ps;
}
// Identical to lib/checker/pools.ts choosePools (listing rule), on the cached list.
async function choose(mint: string, existedBy: number, max = 5): Promise<string[]> {
  const a = (await listed(mint)).filter((p) => (p.baseMint === mint || p.quoteMint === mint) && p.createdTs > 0 && p.createdTs <= existedBy);
  a.sort((x, y) => y.reserveUsd - x.reserveUsd);
  if (!a.length) return [];
  const top = a[0].reserveUsd;
  return [a[0], ...a.slice(1).filter((p) => p.reserveUsd >= 25_000 && p.reserveUsd >= 0.1 * top)].slice(0, max).map((p) => p.address);
}

const tp = (c: Candle) => (c[2] + c[3] + c[4]) / 3;
const r4 = (x: number | null) => (x === null ? null : Number(x.toPrecision(4)));
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/** Cross-pool hourly volume-weighted value per full clock hour in [a, b). */
function hourly(series: Candle[][], a: number, b: number) {
  const out: { h: number; v: number | null }[] = [];
  for (let h = Math.ceil(a / H) * H; h + H <= b; h += H) {
    let num = 0, den = 0;
    for (const cs of series) for (const c of cs) if (c[0] === h && c[5] > 0) { num += tp(c) * c[5]; den += c[5]; }
    out.push({ h, v: den > 0 ? num / den : null });
  }
  return out;
}

async function after(l: Lock, pools: string[]) {
  const now = Math.floor(Date.now() / 1000);
  const end = l.trig + 7 * DAY;
  const series: Candle[][] = [];
  for (const p of pools) series.push(await poolOhlcv(p, "hour", Math.ceil(end / H) * H + H, HOLD + 3, l.mint, now - end > 15 * 60));
  const hs = hourly(series, l.trig, end);
  const traded = hs.filter((x) => x.v !== null);
  // "Price at +N": the last traded full hour ending at or before trig+N, looking back at most `back` hours.
  const at = (n: number, back: number) => {
    const lim = l.trig + n;
    const c = hs.filter((x) => x.v !== null && x.h + H <= lim && x.h + H > lim - back * H);
    return c.length ? (c[c.length - 1].v as number) / l.target : null;
  };
  return {
    afterTradedHours: traded.length,
    afterFullHours: hs.length,
    afterHoursAtOrAbove: traded.filter((x) => (x.v as number) >= l.target).length,
    afterShareAtOrAbove: traded.length ? r4(traded.filter((x) => (x.v as number) >= l.target).length / traded.length) : null,
    ratio24h: r4(at(DAY, 6)),
    ratio7d: r4(at(7 * DAY, 24)),
    afterComplete: now - end > 15 * 60,
  };
}

const locks = all.filter((l) => l.kind === "lock");
const dropped = all.filter((l) => l.kind !== "lock");
const rows: any[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).rows : [];
const done = new Set(rows.map((r) => r.contract));
mkdirSync(OUT_DIR, { recursive: true });
const save = () => writeFileSync(OUT, JSON.stringify({
  generated: new Date().toISOString(),
  input: { entries: all.length, locksUsed: locks.length, droppedNonLock: dropped.length, droppedWhy: "kind != lock: vesting contracts at max rate (a partial rate change, not a full price unlock)" },
  method: {
    checker: "lib/checker/check.ts check(): rule as scripts/replay-streamflow.ts (hold 168 h, DEFAULT_SCREENS, milestone = Streamflow's own target, start = stream start), run at the trigger second",
    pools: "listing rule of lib/checker/pools.ts choosePools on CoinGecko pool list page 1 (reserve as of today): pools that existed by the window start (trigger - 7 days); for locks younger than 7 days at trigger, pools that existed at the trigger",
    after: "cross-pool hourly volume-weighted typical value over the same pools, full clock hours in [trigger, trigger + 7 days). ratio24h / ratio7d: last traded hour ending at or before +24 h (looking back at most 6 h) / +7 d (looking back at most 24 h, i.e. day 7), divided by the target; null = no trade in that span. afterShareAtOrAbove: traded hours at or above / traded hours",
    noUsdPrices: "only ratios to the target, counts and dates",
  },
  rows,
}, null, 1));

for (const l of locks) {
  const id = l.contract.slice(0, 8);
  if (done.has(id)) continue;
  if (stats.net >= MAX_CALLS) { console.log(`stopping: ${stats.net} CoinGecko calls reached the cap ${MAX_CALLS}`); break; }
  const ageH = (l.trig - l.start) / H;
  const young = ageH < HOLD;
  const row: any = {
    contract: id, mint: l.mint, trigDate: day(l.trig), lockStartDate: day(l.start), lockAgeHoursAtTrigger: Math.round(ageH * 10) / 10,
    printToTargetRatio: r4(l.last / l.target), windowCouldRun: !young,
  };
  try {
    const counted = await choose(l.mint, young ? l.trig : l.trig - HOLD * H);
    const atTrig = await choose(l.mint, l.trig);
    row.poolsListed = (await listed(l.mint)).length;
    row.poolsCounted = counted.length;
    if (!counted.length) {
      row.dataStatus = atTrig.length ? "no_old_pool" : "no_pool";
      row.cerberus = { outcome: "NOT_YET", reason: atTrig.length ? "No market old enough to count (fails closed)" : "No market listed on CoinGecko (fails closed)" };
      if (atTrig.length) Object.assign(row, await after(l, atTrig), { afterPools: "existed at trigger (none old enough to count)" });
    } else {
      const rule: Rule = {
        v: 1, network: "solana", mint: l.mint, pools: counted, start: l.start, mode: "replay",
        baseline: { start: l.start - 7 * DAY, end: l.start }, hold_hours: HOLD,
        milestones: [{ price_usd: l.target }], screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: l.trig + 365 * DAY,
      };
      const v = await check(rule, 0, l.trig);
      const e = v.evidence;
      row.cerberus = {
        outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason as Reason],
        tradedHours: e.tradedHours, fullHours: e.fullHours, hoursAtOrAbove: e.hoursAtOrAbove,
        windowElapsedHours: Math.round(e.windowElapsedHours * 10) / 10, minHourCoverage: DEFAULT_SCREENS.min_hour_coverage,
        sinceStartTradedMinutes: e.sinceStartTradedMinutes, sinceStartAtOrAbove: e.sinceStartAtOrAbove,
        windowRatio: r4(e.windowRatio), edgeRatio: r4(e.edgeRatio),
      };
      if (v.reason === Reason.DATA_ERROR) row.cerberus.notes = e.notes.filter((n) => !n.startsWith("trade-level"));
      Object.assign(row, await after(l, counted));
      const anyTrades = e.tradedHours > 0 || e.tradedMinutes > 0 || row.afterTradedHours > 0;
      row.dataStatus = v.reason === Reason.DATA_ERROR ? "data_error" : anyTrades ? "ok" : "no_candles";
    }
  } catch (err) {
    row.dataStatus = "error";
    row.error = (err as Error).message;
  }
  rows.push(row);
  done.add(id);
  save();
  console.log(id, row.trigDate, row.dataStatus, row.cerberus?.outcome ?? "-", "|", row.cerberus?.reason ?? row.error, `| after 24h ${row.ratio24h ?? "-"} 7d ${row.ratio7d ?? "-"} | net ${stats.net} cached ${stats.cached}`);
}
save();
console.log("rows", rows.length, "of", locks.length, "calls", stats);
