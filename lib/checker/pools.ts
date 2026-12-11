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

export interface PoolReview { address: string; name: string; dex: string; kept: boolean; why: string }

/** Every pool CoinGecko lists for the token, kept or dropped, with the reason in words (no amounts). */
export async function reviewPools(mint: string, existedBy: number, max = 5): Promise<PoolReview[]> {
  const listed = await tokenPools(mint);
  const kept = new Set((await choosePools(mint, existedBy, max)).map((p) => p.address));
  const top = Math.max(0, ...listed.filter((p) => kept.has(p.address)).map((p) => p.reserveUsd));
  const sorted = [...listed].sort((a, b) => b.reserveUsd - a.reserveUsd);
  return sorted.map((p) => {
    const base = { address: p.address, name: p.name, dex: p.dex };
    if (kept.has(p.address)) return { ...base, kept: true, why: p.reserveUsd === top ? "the deepest market for this token" : "deep enough to matter: at least a tenth of the main market" };
    if (p.baseMint !== mint && p.quoteMint !== mint) return { ...base, kept: false, why: "doesn't trade this exact token (a lookalike or a wrapped version)" };
    if (!(p.createdTs > 0 && p.createdTs <= existedBy)) return { ...base, kept: false, why: "too new: created during the last week, so it could be set up to steer the result" };
    if (p.reserveUsd < 25_000 || p.reserveUsd < 0.1 * top) return { ...base, kept: false, why: "too thin: a small trade could move it, so it would let anyone steer the result" };
    return { ...base, kept: false, why: `over the ${max}-market limit` };
  });
}
