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
import { publicEvidence } from "../lib/checker/check";
import { writeFileSync, mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const saveAt = args.indexOf("--save");
const save = saveAt >= 0 ? args.splice(saveAt, 3).slice(1) : null; // --save <name> <token label>
const [mint, holdISO, baseISO, mult = "2,4,8,16", hh = "168"] = args;
const results: any[] = [];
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
  results.push({ milestone: (rule.milestones[i] as any).x, outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: explain(v.reason, v.evidence), evidence: publicEvidence(v.evidence) });
  console.log(`milestone ${i + 1} (${(rule.milestones[i] as any).x}x): ${Outcome[v.outcome]} - ${REASON_LABEL[v.reason]} - ${explain(v.reason, v.evidence)}  [div ${v.evidence.maxPoolDivergence?.toFixed(3)}]`);
}
if (save) {
  mkdirSync("runs/cases", { recursive: true });
  writeFileSync(`runs/cases/${save[0]}.json`, JSON.stringify({
    name: save[0], token: save[1], mint, pools: pools.map((p) => ({ address: p.address, name: p.name, dex: p.dex })),
    holdWindow: [new Date(holdStart * 1000).toISOString(), new Date(T * 1000).toISOString()],
    baselineWindow: [new Date(baseStart * 1000).toISOString(), new Date((baseStart + 7 * 86400) * 1000).toISOString()],
    milestones: results, rule,
    label: `Replay on CoinGecko data for ${save[1]}, ${new Date(holdStart * 1000).toISOString().slice(0, 10)} to ${new Date(T * 1000).toISOString().slice(0, 10)}`,
  }, null, 2));
}
console.log("calls", stats);
