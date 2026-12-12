// Look for a real demo case for the agent reviewer, honestly.
//   npx tsx scripts/hunt.ts            free: shortlist Solana tokens whose markets count and pass the
//                                      fixed trading checks, ranked by turnover (a wash-trading tell)
//   npx tsx scripts/hunt.ts --review N paid: run the agent on the top N of that shortlist
//   npx tsx scripts/hunt.ts --mint M   paid: run the agent on one token
// Prints counts and the agent's conclusion; never a price. Never stages or edits a result.
import { loadEnv } from "../lib/env";
loadEnv();
const { cgGet } = await import("../lib/checker/cg");
const { marketEvidence } = await import("../lib/checker/market");
const { reviewToken, saveReview, contextFromMarket } = await import("../lib/reviewer");

const arg = (f: string) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : undefined; };
const SOL_MINTS = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

async function review(mint: string) {
  const e = await marketEvidence(mint, 1800);
  const r = await reviewToken(contextFromMarket(e), { context: "hunt" });
  await saveReview(r);
  console.log(`\n${mint}\n  agent: ${r.conclusion}${r.withhold ? " (WITHHOLD)" : ""}, confidence ${r.confidence}, ${r.steps.length} steps, ~$${r.usage.costUsd}${r.error ? ", error: " + r.error : ""}\n  ${r.headline}`);
  for (const s of r.steps) console.log(`  - ${s.tool} (${s.input}): ${s.saw}`);
  return r;
}

const one = arg("--mint");
if (one) { await review(one); process.exit(0); }

// Candidates: trending and top pools on Solana, older than a week.
const now = Date.now() / 1000;
const pages = await Promise.all([
  cgGet("/onchain/networks/solana/trending_pools", { page: 1 }, { ttlSec: 1800 }),
  cgGet("/onchain/networks/solana/trending_pools", { page: 2 }, { ttlSec: 1800 }),
  cgGet("/onchain/networks/solana/pools", { page: 1, sort: "h24_tx_count_desc" }, { ttlSec: 1800 }),
  cgGet("/onchain/networks/solana/pools", { page: 2, sort: "h24_tx_count_desc" }, { ttlSec: 1800 }),
]);
const seen = new Map<string, { mint: string; name: string; turnover: number; ageDays: number }>();
for (const p of pages.flatMap((d: any) => d?.data ?? [])) {
  const a = p.attributes;
  const mint = String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, "");
  if (!mint || SOL_MINTS.has(mint)) continue;
  const reserve = Number(a.reserve_in_usd ?? 0), vol = Number(a.volume_usd?.h24 ?? 0);
  const ageDays = a.pool_created_at ? (now - Date.parse(a.pool_created_at) / 1000) / 86400 : 0;
  if (reserve <= 0 || ageDays < 8) continue;
  const turnover = vol / reserve;
  if (!seen.has(mint) || seen.get(mint)!.turnover < turnover) seen.set(mint, { mint, name: a.name, turnover, ageDays });
}
const ranked = [...seen.values()].sort((x, y) => y.turnover - x.turnover).slice(0, 12);
console.log(`${seen.size} candidate tokens older than a week; checking the top ${ranked.length} by turnover against the fixed checks`);
const pass: typeof ranked = [];
for (const c of ranked) {
  const e = await marketEvidence(c.mint, 1800).catch(() => null);
  if (!e) continue;
  const kept = e.pools.filter((p) => p.kept).length;
  const ok = kept > 0 && e.traders >= 20 && e.trades >= 50 && e.funding !== null && e.funding.teamLinkedShare <= 0.25;
  console.log(`${ok ? "PASS" : "fail"}  ${c.name.padEnd(28).slice(0, 28)} turnover ${c.turnover.toFixed(1).padStart(6)}  age ${Math.round(c.ageDays)}d  markets ${kept}/${e.pools.length}  traders ${e.traders}  trades ${e.trades} (${e.coverageHours} h)  ${c.mint}`);
  if (ok) pass.push(c);
}
const n = Number(arg("--review") ?? 0);
for (const c of pass.slice(0, n)) await review(c.mint);
