// Cerberus locks that watch a given token's market, for the buyer view on /check.
// The watched token is the rule's mint (the locked tokens themselves may be test tokens on Solana's test network).
import { readLock, earnedCount } from "../chain/read";
import { storeList, storeGetMany, storeGet, keys, cacheGet, cachePut } from "../store";
import { LOCK_PLAIN, plainTitle, walletTitle, REPLAY_PAYOUT } from "../plain";

export interface CerberusLockRow { address: string; name: string; state: string; standIn: boolean }

export async function cerberusLocksFor(mint: string): Promise<CerberusLockRow[]> {
  const hit = await cacheGet<CerberusLockRow[]>(`cerberus-locks/${mint}`);
  if (hit) return hit;
  const rows = await cerberusLocksLive(mint);
  if (!rows.some((r) => r.state.startsWith("Couldn"))) await cachePut(`cerberus-locks/${mint}`, rows, 120);
  return rows;
}

async function cerberusLocksLive(mint: string): Promise<CerberusLockRow[]> {
  try {
    const ks = await storeList("locks");
    const metas = await storeGetMany<any>(ks);
    const rules = await Promise.all(metas.map((m) => (m?.ruleHash ? storeGet<any>(keys.rule(m.ruleHash)).catch(() => null) : null)));
    const out: CerberusLockRow[] = [];
    const picked = ks.map((k, i) => ({ address: k.slice("locks/".length), m: metas[i], r: rules[i] }))
      .filter(({ address, m, r }) => m && r?.mint === mint && address !== REPLAY_PAYOUT.lock && m.mode !== "staged" && m.token !== "staged");
    const onChain = await Promise.all(picked.map(({ address }) => readLock(address).catch(() => null)));
    picked.forEach(({ address, m }, i) => {
      const v = onChain[i];
      const n = v?.lock.tranches.length ?? 0;
      const paid = v ? earnedCount(v) : 0;
      const released = v ? v.lock.tranches.every((_: unknown, j: number) => !!(v.lock.releasedMask & (1 << j))) : false;
      const name = LOCK_PLAIN[address]?.header ?? (m.createdBy === "wallet" ? walletTitle(m.token, address) : plainTitle(m.title)) ?? "Cerberus lock";
      const state = !v ? "Couldn't read this lock from Solana just now."
        : released ? (paid === n ? (n === 1 ? "Paid out: its price target held." : `Paid out: all ${n} price targets held.`) : paid > 0 ? `Paid out: ${paid} of ${n} price targets held; the rest were released on the end date.` : "Released on its end date: the price never held.")
        : paid > 0 ? `${paid} of ${n} price targets held and paid out; the rest stay locked until the price holds.`
        : m.watch ? "Nothing has opened: the price hasn’t held yet." : "Nothing has opened. Not being checked right now.";
      out.push({ address, name, state, standIn: m.standIn !== false });
    });
    return out;
  } catch {
    return [];
  }
}
