// The team set, from public facts only: wallets that locked at least 0.1% of this token's supply on Streamflow, the mint
// authority (if any), and wallets the team lists itself. Each comes with where it came from.
import { Connection, PublicKey } from "@solana/web3.js";
import { lookup } from "../lookup/streamflow";

export interface TeamWallet { address: string; source: string }

export async function teamSet(mint: string, listed: string[] = []): Promise<TeamWallet[]> {
  const out = new Map<string, string>();
  for (const w of listed) out.set(w, "listed by the team");
  try {
    const sf = await lookup(mint);
    // Anyone can lock a few tokens, so only a lock of at least 0.1% of the supply marks its sender as team
    // (when the supply is unknown, every locker still counts, as before).
    for (const l of sf.locks) if (!out.has(l.contract.sender) && (l.share === undefined || l.share >= 0.001)) out.set(l.contract.sender, "locked at least 0.1% of this token's supply on Streamflow");
  } catch { /* Streamflow lookup unavailable: listed wallets still count */ }
  try {
    const info = await new Connection(process.env.MAINNET_RPC || "https://api.mainnet-beta.solana.com").getParsedAccountInfo(new PublicKey(mint));
    const ma = (info.value?.data as any)?.parsed?.info?.mintAuthority;
    if (ma && !out.has(ma)) out.set(ma, "can still mint this token");
  } catch { /* mint authority unknown */ }
  return [...out.entries()].map(([address, source]) => ({ address, source }));
}
