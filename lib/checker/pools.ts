// Which pools count for a token: deterministic default the agent starts from.
// Listing rule (from the settlement research): pools that pair the token, existed before the
// window, hold >= $25k, and >= 10% of the top pool's reserve; at most 5. Pools that pair a
// brand-new token against this one are dropped by the reserve floor.
import { tokenPools, PoolInfo } from "./cg";

export async function choosePools(mint: string, existedBy: number, max = 5): Promise<PoolInfo[]> {
  const all = (await tokenPools(mint)).filter((p) => (p.baseMint === mint || p.quoteMint === mint) && p.createdTs > 0 && p.createdTs <= existedBy);
  all.sort((a, b) => b.reserveUsd - a.reserveUsd);
  if (!all.length) return [];
  const top = all[0].reserveUsd;
  return [all[0], ...all.slice(1).filter((p) => p.reserveUsd >= 25_000 && p.reserveUsd >= 0.1 * top)].slice(0, max);
}
