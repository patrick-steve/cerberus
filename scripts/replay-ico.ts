// Replay the exact Cerberus checker on a MetaDAO-style founder unlock: the milestone is a multiple
// of a public sale (ICO) price, not a CoinGecko baseline. The reference price is passed on the
// command line and is NOT saved or printed: the case file holds only verdicts, evidence and dates.
//
//   tsx scripts/replay-ico.ts <mint> <icoUsd> <multiple> --end <ISO>            judge the 7-day window ending then
//   tsx scripts/replay-ico.ts <mint> <icoUsd> <multiple> --best <fromISO> <toISO> find the window (hourly steps)
//                                                   that came closest, then judge it with the exact checker
//   add --save <name> <token label> to write runs/cases/<name>.json
import { loadEnv } from "../lib/env";
loadEnv();
const { choosePools } = await import("../lib/checker/pools");
const { check, publicEvidence } = await import("../lib/checker/check");
const { poolOhlcv, stats } = await import("../lib/checker/cg");
const { DEFAULT_SCREENS } = await import("../lib/checker/rule");
const { explain, REASON_LABEL } = await import("../lib/checker/reasons");
const { Outcome } = await import("../lib/chain/program");
import type { Rule } from "../lib/checker/rule";
import { writeFileSync, mkdirSync } from "node:fs";

const H = 3600;
const args = process.argv.slice(2);
const take = (flag: string, n: number) => { const i = args.indexOf(flag); return i < 0 ? null : args.splice(i, n + 1).slice(1); };
const save = take("--save", 2);
const labelArg = take("--counterfactual", 1); // replaces the counterfactual clause of the card label
const best = take("--best", 2);
const end = take("--end", 1);
const walk = take("--walk", 1); // --walk <hours>: step 15 minutes at a time from T, as the watcher would, until the first EARNED
const [mint, icoArg, multArg] = args;
const ico = Number(icoArg), mult = Number(multArg);
if (!mint || !(ico > 0) || !(mult > 0) || (!best && !end)) { console.error("usage: see header"); process.exit(1); }
const ts = (s: string) => Math.floor(Date.parse(s) / 1000);
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const HOLD = 168;

let T: number;
let scanNote: string | null = null as string | null;
if (end) T = ts(end[0]);
else {
  // Scan hourly: for each window end, the share of traded hours at or above the milestone (fixed checker
  // logic is applied afterwards to the chosen window; this only picks which window to judge).
  const from = ts(best![0]), to = ts(best![1]);
  const pools = await choosePools(mint, to); // scan every market that exists by the end; the verdict re-applies the age rule
  const target = ico * mult;
  const hours = new Map<number, { num: number; den: number }>();
  for (const p of pools) for (let b = to; b > from - HOLD * H; b -= 1000 * H) {
    for (const c of await poolOhlcv(p.address, "hour", b, 1000, mint, true)) {
      const a = hours.get(c[0]) ?? { num: 0, den: 0 };
      const tp = (c[2] + c[3] + c[4]) / 3; a.num += tp * c[5]; a.den += c[5]; hours.set(c[0], a);
    }
  }
  let bestT = 0, bestScore = -1, bestHeld = 0, bestTraded = 0;
  for (let t = from - (from % H) + HOLD * H; t <= to; t += H) {
    let held = 0, traded = 0;
    for (let h = t - HOLD * H; h < t; h += H) { const a = hours.get(h); if (a && a.den > 0) { traded++; if (a.num / a.den >= target) held++; } }
    const score = traded ? held / traded + traded / 1e4 : -1;
    if (score > bestScore) { bestScore = score; bestT = t; bestHeld = held; bestTraded = traded; }
  }
  if (!bestT) { console.error("no traded window found in that range"); process.exit(1); }
  T = bestT;
  scanNote = `best window found by an hourly scan from ${day(from)} to ${day(to)}: ${bestHeld} of ${bestTraded} traded hours at or above (before the full checker)`;
}

let holdStart = T - HOLD * H;
const pools = await choosePools(mint, holdStart);
if (walk) {
  const T0 = T;
  const stop = T + Number(walk[0]) * H;
  for (let t = T; t <= stop; t += 15 * 60) {
    const r: Rule = { v: 1, network: "solana", mint, pools: pools.map((p) => p.address), start: t - HOLD * H, mode: "replay", baseline: { start: t - HOLD * H - 7 * 86400, end: t - HOLD * H }, hold_hours: HOLD, milestones: [{ price_usd: ico * mult }], screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: t + 365 * 86400 };
    const w = await check(r, 0, t);
    console.log(`  walk ${day(t)}: ${Outcome[w.outcome]} - ${REASON_LABEL[w.reason]}`);
    if (w.outcome === Outcome.EARNED || w.reason === 11 /* NOT_HELD */) { T = t; break; }
  }
  scanNote = (scanNote ? scanNote + "; then checked" : "Checked") + ` every 15 minutes from ${day(T0)}, as the watcher does, until the first verdict that settles it: ${day(T)}`;
  holdStart = T - HOLD * H;
}
const rule: Rule = {
  v: 1, network: "solana", mint, pools: pools.map((p) => p.address), start: holdStart, mode: "replay",
  baseline: { start: holdStart - 7 * 86400, end: holdStart }, hold_hours: HOLD,
  milestones: [{ price_usd: ico * mult }], screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: T + 365 * 86400,
};
const v = await check(rule, 0, T);
const words = explain(v.reason, v.evidence);
const e = v.evidence;
console.log(`token ${save?.[1] ?? mint}; milestone ${mult}× its ICO price; window ${day(holdStart)} to ${day(T)}`);
if (scanNote) console.log(scanNote);
console.log(`markets counted: ${pools.map((p) => `${p.name} on ${p.dex}`).join("; ") || "none"}`);
console.log(`verdict: ${Outcome[v.outcome]} - ${REASON_LABEL[v.reason]}`);
console.log(`words: ${words}`);
console.log(`hours: ${e.hoursAtOrAbove} of ${e.tradedHours} traded hours at or above (${e.fullHours} clock hours); streak ${e.streakHours} h; minutes at check: ${e.minutesAtOrAbove} of ${e.tradedMinutes}`);
if (save) {
  mkdirSync("runs/cases", { recursive: true });
  writeFileSync(`runs/cases/${save[0]}.json`, JSON.stringify({
    name: save[0], token: save[1], mint, kind: "ico-replay", milestone: `${mult}× its ICO price`,
    pools: pools.map((p) => ({ address: p.address, name: p.name, dex: p.dex })),
    holdWindow: [new Date(holdStart * 1000).toISOString(), new Date(T * 1000).toISOString()], windowChosen: scanNote ?? "the window the team's daily data pointed to",
    replayedAt: Math.floor(Date.now() / 1000),
    ours: { outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: words },
    evidence: publicEvidence(e),
    label: `Replay on CoinGecko data · counterfactual: ${labelArg?.[0] ?? "this team's minimum unlock time hasn't passed"} · not a Cerberus user · Data by CoinGecko API`,
  }, null, 2));
  console.log(`saved runs/cases/${save[0]}.json`);
}
console.log("calls", stats);
