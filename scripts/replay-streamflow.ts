// Replay a real Streamflow price lock that opened: run our checker at the exact trigger time,
// with the lock's own target and creation time, and compare with what Streamflow did.
// Usage: tsx scripts/replay-streamflow.ts <case.json>. Writes runs/cases/<name>.json.
// Output holds the verdict, reason, explanation and counts: never a price.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { check, publicEvidence } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { explain, REASON_LABEL } from "../lib/checker/reasons";
import { Outcome } from "../lib/chain/program";
import { stats } from "../lib/checker/cg";

interface SfCase {
  name: string; token: string; mint: string; pools: string[];
  lockCreated: number; trigger: number; target: number; // target: the lock's own onchain target (not CoinGecko data)
  streamflow: string; // what Streamflow did, in words, from research/earned-unlocks-check.md
  txs: Record<string, string>;
}
const c: SfCase = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rule: Rule = {
  v: 1, network: "solana", mint: c.mint, pools: c.pools, start: c.lockCreated, mode: "replay",
  baseline: { start: c.lockCreated - 7 * 86400, end: c.lockCreated }, hold_hours: 168,
  milestones: [{ price_usd: c.target }], screens: DEFAULT_SCREENS, team_wallets: [], fallback_ts: c.trigger + 365 * 86400,
};
const v = await check(rule, 0, c.trigger);
const res = {
  name: c.name, token: c.token, mint: c.mint, pools: c.pools,
  replayedAt: new Date(c.trigger * 1000).toISOString(), lockCreated: new Date(c.lockCreated * 1000).toISOString(),
  streamflow: c.streamflow, ours: { outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: explain(v.reason, v.evidence) },
  evidence: publicEvidence(v.evidence), txs: c.txs,
  label: `Replayed on CoinGecko's minute and hourly data for ${c.token}, ${new Date(c.trigger * 1000).toISOString().slice(0, 10)}`,
};
mkdirSync("runs/cases", { recursive: true });
writeFileSync(`runs/cases/${c.name}.json`, JSON.stringify(res, null, 2));
console.log(c.name, "->", res.ours.outcome, "|", res.ours.reason, "|", res.ours.explanation);
console.log("calls", stats);
