// Live check on a real token now: price-hold test + real-trade screen + buyer funding trace.
// Team set = the wallets that locked this token on Streamflow (public onchain) + the mint authority
// + any wallets given on the command line. Usage: tsx scripts/live-evidence.ts <mint> [x=2] [extra team wallets...]
// Prints words, counts, shares and wallet addresses: never a price. Saves runs/live/<mint>-<time>.json.
import { writeFileSync, mkdirSync } from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { choosePools } from "../lib/checker/pools";
import { check, publicEvidence } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { explain, REASON_LABEL } from "../lib/checker/reasons";
import { lookup } from "../lib/lookup/streamflow";
import { Outcome } from "../lib/chain/program";
import { stats } from "../lib/checker/cg";

const [mint, xs = "2", ...extra] = process.argv.slice(2);
const now = Math.floor(Date.now() / 1000);
const T = now - (now % 60);
const pools = await choosePools(mint, now - 8 * 86400);
const sf = await lookup(mint);
const team = new Set<string>(extra);
for (const l of sf.locks) team.add(l.contract.sender);
try {
  const info = await new Connection(process.env.MAINNET_RPC || "https://api.mainnet-beta.solana.com").getParsedAccountInfo(new PublicKey(mint));
  const ma = (info.value?.data as any)?.parsed?.info?.mintAuthority;
  if (ma) team.add(ma);
} catch { /* mint authority unknown */ }
const rule: Rule = {
  v: 1, network: "solana", mint, pools: pools.map((p) => p.address), start: T - 7 * 86400, mode: "live",
  baseline: { start: T - 37 * 86400, end: T - 30 * 86400 }, hold_hours: 168, milestones: [{ x: Number(xs) }],
  screens: DEFAULT_SCREENS, team_wallets: [...team], fallback_ts: T + 365 * 86400,
};
const v = await check(rule, 0, T, now);
console.log("pools:", pools.map((p) => `${p.name} (${p.dex})`).join(" | "));
console.log("team set:", team.size, "wallets (Streamflow lockers + mint authority + given)");
console.log(`verdict: ${Outcome[v.outcome]} - ${REASON_LABEL[v.reason]} - ${explain(v.reason, v.evidence)}`);
const e = v.evidence;
console.log(`trade lists cover ${e.tradeCoverageHours} h; traders: ${e.traders24h}, trades: ${e.trades24h}, team-linked buy share: ${e.teamBuyShare === null ? "n/a" : Math.round(e.teamBuyShare * 100) + "%"}`);
if (e.funding) {
  console.log(`buyers: ${e.funding.buyers}; traced the top ${e.funding.traced}, covering ${Math.round(e.funding.tracedShare * 100)}% of buying: team-linked ${Math.round(e.funding.teamLinkedShare * 100)}%, stops at a hub ${Math.round(e.funding.hubShare * 100)}%, unlinked ${Math.round(e.funding.unlinkedShare * 100)}%`);
  for (const t of e.funding.trails) console.log(`  ${Math.round(t.buyShare * 100)}%  [${t.end}]  ${t.words}`);
}
mkdirSync("runs/live", { recursive: true });
writeFileSync(`runs/live/${mint.slice(0, 8)}-${new Date(T * 1000).toISOString().replace(/[:.]/g, "-")}.json`, JSON.stringify({ mint, at: new Date(T * 1000).toISOString(), rule, verdict: { outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: explain(v.reason, v.evidence) }, evidence: publicEvidence(v.evidence) }, null, 2));
console.log("calls", stats);
