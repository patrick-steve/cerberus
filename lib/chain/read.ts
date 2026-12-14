// Server-side reads of the lock program on devnet, with retries (public RPCs rate-limit).
import { Connection, PublicKey } from "@solana/web3.js";
import { PROGRAM_ID, configPda, decodeConfig, decodeLock, decodeVerdict, verdictPda, LockState, VerdictRecord, ConfigState, Outcome } from "./program";
import { loadEnv } from "../env";
import { cacheGet, cachePut } from "../store";

loadEnv();
const conn = new Connection(process.env.SOLANA_RPC ?? "https://api.devnet.solana.com", {
  commitment: "confirmed",
  fetch: (u, init) => fetch(u, { ...init, signal: AbortSignal.timeout(30_000) }), // a stalled node can't hold a pass
});
const UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

async function retry<T>(f: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) { try { return await f(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } }
  throw last;
}

/** Account data read through the short cache, for accounts that never or rarely change: verdict
 *  records are written once per sequence number and never rewritten; the config changes only
 *  after a 48-hour notice; the program is frozen. The lock account and vault are always read live.
 *  Missing accounts are never cached. The public devnet RPC throttles shared hosts, so this keeps pages fast. */
async function accountsCached(keys: PublicKey[], seconds: number): Promise<({ data: Buffer } | null)[]> {
  const hits = await Promise.all(keys.map((k) => cacheGet<string>(`acct/${k.toBase58()}`)));
  const miss = keys.map((k, i) => (hits[i] == null ? i : -1)).filter((i) => i >= 0);
  const fetched = new Map<number, { data: Buffer } | null>();
  for (let s = 0; s < miss.length; s += 100) {
    const part = miss.slice(s, s + 100);
    const r = await retry(() => conn.getMultipleAccountsInfo(part.map((i) => keys[i])));
    await Promise.all(part.map(async (i, j) => {
      const a = r[j];
      fetched.set(i, a ? { data: Buffer.from(a.data) } : null);
      if (a) await cachePut(`acct/${keys[i].toBase58()}`, Buffer.from(a.data).toString("base64"), seconds);
    }));
  }
  return keys.map((_, i) => (hits[i] != null ? { data: Buffer.from(hits[i] as string, "base64") } : fetched.get(i) ?? null));
}

export interface LockView {
  address: string; lock: LockState; verdicts: (VerdictRecord & { address: string })[]; config: ConfigState;
  upgradeAuthority: string | null; vaultBalance: string | null; decimals: number | null;
}

export async function readLock(address: string): Promise<LockView | null> {
  const key = new PublicKey(address);
  const info = await retry(() => conn.getAccountInfo(key));
  if (!info || !info.owner.equals(PROGRAM_ID)) return null;
  const lock = decodeLock(Buffer.from(info.data));
  const recKeys = Array.from({ length: lock.verdictSeq }, (_, i) => verdictPda(key, i));
  const [[conf], recs, [prog]] = await Promise.all([
    accountsCached([configPda()], 60),
    recKeys.length ? accountsCached(recKeys, 7 * 86400) : Promise.resolve([]),
    accountsCached([PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], UPGRADEABLE_LOADER)[0]], 3600),
  ]);
  // ProgramData: u32 tag(3) | u64 slot | Option<Pubkey> authority
  const upgradeAuthority = prog && prog.data[12] === 1 ? new PublicKey(prog.data.subarray(13, 45)).toBase58() : null;
  let vaultBalance: string | null = null, decimals: number | null = null;
  try {
    const b = await retry(() => conn.getTokenAccountBalance(lock.vaultToken));
    vaultBalance = b.value.uiAmountString ?? null; decimals = b.value.decimals;
  } catch { /* closed vault */ }
  return {
    address, lock, config: decodeConfig(Buffer.from(conf!.data)), upgradeAuthority, vaultBalance, decimals,
    verdicts: recs.map((r, i) => (r ? { ...decodeVerdict(Buffer.from(r.data)), address: recKeys[i].toBase58() } : null)).filter((x): x is VerdictRecord & { address: string } => !!x),
  };
}

/** Milestones earned through an EARNED verdict; a slice released by date does not count as earned. */
export function earnedCount(v: LockView): number {
  return v.lock.tranches.filter((_, i) => (v.lock.releasedMask & (1 << i)) && v.verdicts.some((r) => r.tranche === i && r.outcome === Outcome.EARNED)).length;
}
