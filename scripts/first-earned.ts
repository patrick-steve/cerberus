// First EARNED at any 15-minute check, as the watcher would run it, for a fixed reference milestone
// (e.g. 2x a public ICO price, passed on the command line, never saved or printed).
//   tsx scripts/first-earned.ts <mint> <icoUsd> <multiple> <fromISO> <toISO>
// Step 1 uses the same hourly candles and the same hourly tests as the checker (traded-hour share,
// whole-window level, coverage, pool agreement) to rule out every check time that can't be earned.
// Step 2 runs the full checker (adding the minute tests) at each remaining check time, in order.
import { loadEnv } from "../lib/env";
loadEnv();
const { choosePools } = await import("../lib/checker/pools");
const { check } = await import("../lib/checker/check");
const { poolOhlcv, stats } = await import("../lib/checker/cg");
const { DEFAULT_SCREENS } = await import("../lib/checker/rule");
const { REASON_LABEL } = await import("../lib/checker/reasons");
const { Outcome } = await import("../lib/chain/program");
import type { Rule } from "../lib/checker/rule";

const H = 3600, HOLD = 168, s = DEFAULT_SCREENS;
const [mint, icoArg, multArg, fromISO, toISO] = process.argv.slice(2);
const target = Number(icoArg) * Number(multArg);
const from = Math.floor(Date.parse(fromISO) / 1000), to = Math.floor(Date.parse(toISO) / 1000);
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const tp = (c: number[]) => (c[2] + c[3] + c[4]) / 3;

const allPools = await choosePools(mint, to);
const hourly: Record<string, Map<number, number[]>> = {};
let earliest = Infinity;
const firstCandle: Record<string, number> = {}; // CoinGecko's hourly history for a pool can start after the pool did
// Each pool's hourly candles, loaded once (a pool can count at an early time but not at the end).
async function load(pool: string) {
  if (hourly[pool]) return;
  const m = new Map<number, number[]>();
  for (let b = to + H; b > from - HOLD * H; ) {
    const cs = await poolOhlcv(pool, "hour", b, 1000, mint, true);
    if (!cs.length) break;
    for (const c of cs) m.set(c[0], c);
    const first = cs[0][0];
    if (first >= b) break;
    b = first;
  }
  hourly[pool] = m;
  firstCandle[pool] = m.size ? Math.min(...m.keys()) : Infinity;
  if (m.size) earliest = Math.min(earliest, ...m.keys());
}
for (const p of allPools) await load(p.address);
console.log(`hourly data from ${day(earliest)}; markets: ${allPools.map((p) => `${p.name} on ${p.dex}`).join("; ")}`);

const vw = (pools: string[], a: number, b: number) => {
  let num = 0, den = 0;
  for (const p of pools) for (let h = a; h < b; h += H) { const c = hourly[p].get(h); if (c && c[5] > 0) { num += tp(c) * c[5]; den += c[5]; } }
  return den > 0 ? { v: num / den, vol: den } : null;
};
const candidates: number[] = [];
let checked = 0, gaps = 0;
for (let T = from - (from % 900); T <= to; T += 900) {
  checked++;
  const ws = T - HOLD * H;
  const pools = (await choosePools(mint, ws)).map((p) => p.address);
  if (!pools.length) continue;
  for (const p of pools) await load(p);
  if (pools.some((p) => firstCandle[p] > ws)) { gaps++; continue; } // a counted market has no data yet: can't judge
  const hS = Math.ceil(ws / H) * H, hE = Math.floor(T / H) * H, full = (hE - hS) / H;
  let traded = 0, above = 0;
  for (let h = hS; h < hE; h += H) { const w = vw(pools, h, h + H); if (w) { traded++; if (w.v >= target) above++; } }
  if (!traded || 1 - above / traded > s.max_below_share || traded < s.min_hour_coverage * full) continue;
  const whole = vw(pools, hS, hE);
  if (!whole || whole.v < target) continue;
  if (pools.length > 1) {
    let dev = 0;
    for (const p of pools) { const w = vw([p], hS, hE); if (w && w.vol >= s.divergence_min_share * whole.vol) dev = Math.max(dev, Math.abs(w.v / whole.v - 1)); }
    if (dev > s.max_pool_divergence) continue;
  }
  candidates.push(T);
}
console.log(`${checked} check times from ${day(from)} to ${day(to)}; ${candidates.length} pass the hourly tests; ${gaps} skipped because a counted market had no hourly data yet${candidates.length ? `, first ${day(candidates[0])}` : ""}`);
let found = false;
for (const T of candidates) {
  const ws = T - HOLD * H;
  const pools = (await choosePools(mint, ws)).map((p) => p.address);
  const rule: Rule = { v: 1, network: "solana", mint, pools, start: ws, mode: "replay", baseline: { start: ws - 7 * 86400, end: ws }, hold_hours: HOLD, milestones: [{ price_usd: target }], screens: s, team_wallets: [], fallback_ts: T + 365 * 86400 };
  const v = await check(rule, 0, T);
  console.log(`  ${day(T)}: ${Outcome[v.outcome]} - ${REASON_LABEL[v.reason]} (${v.evidence.hoursAtOrAbove} of ${v.evidence.tradedHours} h)`);
  if (v.outcome === Outcome.EARNED && !found) { console.log(`FIRST EARNED: ${day(T)}`); found = true; if (process.argv[7] !== "all") break; }
}
if (!found) console.log("never EARNED in this range");
console.log("calls", stats);
