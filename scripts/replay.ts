// Replay the checker on a real token and a dated window, for every milestone. No chain writes.
// Usage: tsx scripts/replay.ts <mint> <holdStartISO> <baselineStartISO> [multiples=2,4,8,16] [holdHours=168]
// Pools are chosen by the deterministic listing rule among pools that existed before the window.
// Prints outcome, reason and explanation in words: never a price.
import { choosePools } from "../lib/checker/pools";
import { check } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { explain, REASON_LABEL } from "../lib/checker/reasons";
import { Outcome } from "../lib/chain/program";
import { stats } from "../lib/checker/cg";

const [mint, holdISO, baseISO, mult = "2,4,8,16", hh = "168"] = process.argv.slice(2);
const ts = (s: string) => Math.floor(Date.parse(s) / 1000);
const holdHours = Number(hh);
const holdStart = ts(holdISO);
const T = holdStart + holdHours * 3600;
const baseStart = ts(baseISO);
const pools = await choosePools(mint, holdStart);
const rule: Rule = {
  v: 1, network: "solana", mint, pools: pools.map((p) => p.address), start: baseStart + 7 * 86400, mode: "replay",
  baseline: { start: baseStart, end: baseStart + 7 * 86400 }, hold_hours: holdHours,
  milestones: mult.split(",").map((x) => ({ x: Number(x) })), screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: T + 365 * 86400,
};
console.log("pools:", pools.map((p) => `${p.name} (${p.dex})`).join(" | "));
for (let i = 0; i < rule.milestones.length; i++) {
  const v = await check(rule, i, T);
  console.log(`milestone ${i + 1} (${(rule.milestones[i] as any).x}x): ${Outcome[v.outcome]} - ${REASON_LABEL[v.reason]} - ${explain(v.reason, v.evidence)}  [div ${v.evidence.maxPoolDivergence?.toFixed(3)}]`);
}
console.log("calls", stats);
