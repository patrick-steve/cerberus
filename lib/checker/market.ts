// "What the checker sees right now" for any Solana token: which markets count, how many real
// traders there are, who bought, and where their money came from. Saved to the public store
// (10-minute reuse) so every view shows the same evidence. Counts, shares and wallets only.
import { reviewPools, PoolReview } from "./pools";
import { poolTrades } from "./cg";
import { teamSet, TeamWallet } from "./team";
import { traceFunding, FundingEvidence } from "./funding";
import { storeGet, storePut, storeLease } from "../store";

export interface MarketEvidence {
  mint: string; at: number; pools: PoolReview[]; team: TeamWallet[];
  traders: number; trades: number; coverageHours: number; funding: FundingEvidence | null; problems: string[];
}

export async function marketEvidence(mint: string, maxAgeSec = 600): Promise<MarketEvidence> {
  const key = `market/${mint}`;
  const cached = await storeGet<MarketEvidence>(key);
  const now = Math.floor(Date.now() / 1000);
  if (cached && now - cached.at < maxAgeSec) return cached;
  const problems: string[] = [];
  const pools = await reviewPools(mint, now - 8 * 86400);
  const kept = pools.filter((p) => p.kept);
  if (!kept.length) problems.push("No market for this token is old and deep enough to count.");
  const team = await teamSet(mint);
  const lists = await Promise.all(kept.map((p) => poolTrades(p.address, mint).catch(() => null)));
  if (lists.some((l) => l === null)) problems.push("CoinGecko didn't return trades for every market.");
  const ok = lists.filter((l): l is NonNullable<typeof l> => !!l);
  const covered = Math.max(now - 86400, ...ok.map((ts) => (ts.length >= 300 ? Math.min(...ts.map((t) => t.ts)) : now - 86400)));
  const all = ok.flat().filter((t) => t.ts >= covered && t.ts <= now);
  let funding: FundingEvidence | null = null;
  try { if (all.length) funding = await traceFunding(all, team.map((t) => t.address), covered, now + 1); }
  catch (e) { problems.push(`Funding trace failed: ${(e as Error).message}`); }
  const ev: MarketEvidence = {
    mint, at: now, pools, team, traders: new Set(all.map((t) => t.from)).size, trades: all.length,
    coverageHours: Math.round(((now - covered) / 3600) * 10) / 10, funding, problems,
  };
  await storePut(key, ev);
  return ev;
}

// For pages: answer at once from the last saved evidence (up to 2 days old, its time and date shown on the
// page) and refresh it after the response is sent, so a viewer never waits on a full trace. Only one
// refresh runs at a time. Nothing saved yet, or older than 2 days: compute now.
export async function marketEvidenceQuick(mint: string, later: (fn: () => Promise<void>) => void): Promise<MarketEvidence> {
  const cached = await storeGet<MarketEvidence>(`market/${mint}`);
  const now = Math.floor(Date.now() / 1000);
  if (!cached || now - cached.at >= 48 * 3600) return marketEvidence(mint);
  if (now - cached.at >= 600) later(async () => {
    const release = await storeLease(`market-refresh-${mint}`, 300);
    if (!release) return;
    try { await marketEvidence(mint); } catch {} finally { await release(); }
  });
  return cached;
}
