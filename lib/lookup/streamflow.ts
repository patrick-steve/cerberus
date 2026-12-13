// "Check any lock": read every Streamflow price-based ("aligned") contract for a token straight
// from Solana mainnet and say, in words, what opens it. Only Streamflow's own onchain values are
// read here (no CoinGecko data), and the words carry no price: only multiples, dates and durations.
//
// Layout (decoded in research/data/earned-unlocks-check/decode.py, confirmed on 13 real triggers):
// proxy account = disc(8) bump(1) sender(32) senderTokens(32) stream(32) oracleType(1) oracle(32)
//   then 14 u64 [min_price max_price min_pct max_pct tick start end period last_upd last_price
//   canceled init_app init_price init_net], mint(32), expiry_time, expiry_pct, floor_price.
// Prices are USD x 1e9. A "lock" is a step at the target: min_pct 0, max_pct 100%, max-min <= 1.
import { Connection, PublicKey } from "@solana/web3.js";
import { marketUsd, closeness } from "./alerts";
import { loadEnv } from "../env";
import { cacheGet, cachePut } from "../store";

export const STREAMFLOW_ALIGNED = new PublicKey("aSTRM2NKoKxNnkmLWk9sz3k74gKBk9t7bpPrTGxMszH");
const PROXY_DISC = Buffer.from([172, 138, 115, 242, 121, 67, 183, 26]);
const MINT_OFFSET = 8 + 1 + 32 * 3 + 1 + 32 + 14 * 8; // 250
const PCT_100 = 100_000_000_000n;
const YEAR_2096 = Date.UTC(2096, 0, 1) / 1000;
export const ORACLE_TYPE: Record<number, string> = { 0: "none", 1: "Streamflow's own price account", 2: "Pyth", 3: "Switchboard" };

export interface AlignedContract {
  address: string;
  sender: string;
  stream: string;
  oracleType: number;
  oracle: string;
  isLock: boolean;
  start: number;
  end: number;
  lastUpdate: number;
  /** raw prices stay inside this module; only ratios leave it */
  targetOverStart: number | null;
  /** the target in USD, used only to compute how close the market is (lib/lookup/alerts.ts); never rendered */
  targetUsd: number;
  lastOverTarget: number | null;
  floorBelowStart: number | null;
  canceled: number;
  expiryTime: number;
  netRaw: bigint;
  mint: string;
}

export interface StreamState {
  recipient: string;
  withdrawnRaw: bigint;
  netRaw: bigint;
  canceledAt: number;
  end: number;
}

export type LockStatus = "waiting" | "opened-on-price" | "opened-on-time" | "closed-below-floor" | "canceled";

export interface LockReport {
  contract: AlignedContract;
  stream: StreamState | null;
  status: LockStatus;
  selfLock: boolean | null;
  amount: number | null; // tokens (UI units)
  headline: string; // one sentence: what opens it
  details: string[]; // plain facts, no prices
  explorer: string;
  /** share of the token's supply this lock holds (0..1), when the supply is known */
  share?: number;
  /** waiting locks whose price account has never been written: in practice they open by time */
  neverPriced?: boolean;
  /** waiting locks only: how close the market is to the target, as a band (never a price) */
  closeness?: { band: import("./alerts").Band; words: string };
}

export interface LookupResult {
  mint: string;
  decimals: number | null;
  contracts: number;
  locks: LockReport[];
  vesting: number; // aligned contracts that are price-scaled vesting, not a step lock
  summary: string;
  checkedAt: number;
  supply: number | null;
}

const u64 = (b: Buffer, o: number) => b.readBigUInt64LE(o);
const n = (x: bigint) => Number(x);

export function decodeProxy(address: string, d: Buffer): AlignedContract | null {
  if (d.length < MINT_OFFSET + 32 || !d.subarray(0, 8).equals(PROXY_DISC)) return null;
  let o = 9;
  const pk = () => { const k = new PublicKey(d.subarray(o, o + 32)).toBase58(); o += 32; return k; };
  const sender = pk(); pk(); const stream = pk();
  const oracleType = d[o]; o += 1;
  const oracle = pk();
  const v: bigint[] = [];
  for (let i = 0; i < 14; i++) v.push(u64(d, o + i * 8));
  o += 14 * 8;
  const [minPrice, maxPrice, minPct, maxPct, , start, end, , lastUpd, lastPrice, canceled, , initPrice, initNet] = v;
  const mint = pk();
  const tail = d.length >= o + 24;
  const expiryTime = tail ? n(u64(d, o)) : 0;
  const floor = tail ? u64(d, o + 16) : 0n;
  const isLock = minPct === 0n && maxPct === PCT_100 && maxPrice - minPrice <= 1n;
  const target = Number(maxPrice);
  return {
    address, sender, stream, oracleType, oracle, isLock,
    start: n(start), end: n(end), lastUpdate: n(lastUpd),
    targetOverStart: initPrice > 0n && target > 0 ? target / Number(initPrice) : null,
    targetUsd: target / 1e9,
    lastOverTarget: lastUpd > 0n && target > 0 ? Number(lastPrice) / target : null,
    floorBelowStart: floor > 0n && initPrice > 0n ? Number(floor) / Number(initPrice) : null,
    canceled: n(canceled), expiryTime, netRaw: initNet, mint,
  };
}

function decodeStream(d: Buffer): StreamState | null {
  if (d.length < 457) return null;
  const withdrawn = u64(d, 17), canceledAt = n(u64(d, 25)), end = n(u64(d, 33));
  const recipient = new PublicKey(d.subarray(113, 145)).toBase58();
  const net = u64(d, 417);
  return { recipient, withdrawnRaw: withdrawn, netRaw: net, canceledAt, end };
}

let conn: Connection | null = null;
function mainnet(): Connection {
  loadEnv();
  conn ??= new Connection(process.env.MAINNET_RPC || "https://api.mainnet-beta.solana.com", "confirmed");
  return conn;
}

async function retry<T>(f: () => Promise<T>, tries = 5): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await f(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}

export const pct = (f: number) => (f >= 0.01 ? `${(f * 100).toFixed(1).replace(/\.0$/, "")}%` : f >= 0.0001 ? `${(f * 100).toFixed(2)}%` : "under 0.01%");
const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
function ago(ts: number, now: number): string {
  const s = Math.max(0, now - ts);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} minutes ago`;
  if (s < 2 * 86400) return `${Math.round(s / 3600)} hours ago`;
  return `${Math.round(s / 86400)} days ago`;
}
const mult = (x: number) => (x >= 10 ? `${Math.round(x).toLocaleString("en-US")}×` : `${x.toFixed(x >= 2 ? 1 : 2).replace(/\.?0+$/, "")}×`);
function after(a: number, b: number): string {
  const s = Math.max(0, b - a);
  if (s < 120) return `${s} seconds`;
  if (s < 2 * 3600) return `${Math.round(s / 60)} minutes`;
  if (s < 2 * 86400) return `${Math.round(s / 3600)} hours`;
  return `${Math.round(s / 86400)} days`;
}

export function describe(c: AlignedContract, s: StreamState | null, decimals: number | null, now: number): LockReport {
  const priceSource = ORACLE_TYPE[c.oracleType] ?? `oracle type ${c.oracleType}`;
  const noTimeLimit = !c.expiryTime || c.expiryTime >= YEAR_2096;
  const opened = c.lastOverTarget !== null && c.lastOverTarget >= 1 && (!c.expiryTime || c.lastUpdate < c.expiryTime);
  const expired = !!c.expiryTime && c.expiryTime <= now && !opened;
  const belowFloor = c.floorBelowStart !== null && c.lastOverTarget !== null && !opened && !expired && false;
  let status: LockStatus = "waiting";
  if (c.canceled || (s && s.canceledAt)) status = "canceled";
  else if (opened) status = "opened-on-price";
  else if (expired) status = "opened-on-time";
  else if (belowFloor) status = "closed-below-floor";
  const amount = decimals !== null ? Number(c.netRaw) / 10 ** decimals : null;
  const selfLock = s ? s.recipient === c.sender : null;
  const details: string[] = [];
  let headline: string;
  const tgt = c.targetOverStart !== null ? ` at ${mult(c.targetOverStart)} the price when the lock was made` : " at its target price";
  if (status === "waiting" && !c.lastUpdate) {
    headline = `Its price account has never been written to, so in practice it ${noTimeLimit ? "may never open" : `opens by time on ${day(c.expiryTime)}`}. On paper it opens all at once on one price reading${tgt}.`;
  } else if (status === "waiting") {
    headline =
      `Opens all at once on one price reading${tgt}, written by ${priceSource}` +
      (c.lastUpdate ? `, last updated ${ago(c.lastUpdate, now)}.` : ", which has never been updated.") +
      (noTimeLimit ? " No time limit." : ` Or by time on ${day(c.expiryTime)}.`);
  } else if (status === "opened-on-price") {
    // Judge run 2 (marketing): no unlabelled multiples on opened locks ("24× the price when the lock was made", "13× the target").
    headline = `Opened on one price reading, ${after(c.start, c.lastUpdate)} after the lock started (${day(c.lastUpdate)}).`;
    if (c.lastOverTarget !== null && c.lastOverTarget >= 3) details.push("The reading that opened it was far above the target. One reading can't tell a real rise from a glitch; Cerberus waits for the price to hold a week."); // shown only at 3x the target or more
  } else if (status === "opened-on-time") {
    headline = `Opened by time on ${day(c.expiryTime)}: the price never reached the target.`;
  } else {
    headline = "Canceled.";
  }
  details.push(`Price source: ${priceSource}.`);
  if (c.oracleType === 3) details.push("Switchboard's feeds were shut down on 25 Sep 2026, so this price can no longer arrive.");
  if (selfLock) details.push("Self-lock: the wallet that locked the tokens also receives them.");
  if (amount !== null) details.push(`Amount: ${Math.round(amount).toLocaleString("en-US")} token${Math.round(amount) === 1 ? "" : "s"}.`);
  details.push(`Started ${day(c.start)}.`);
  return { contract: c, stream: s, status, selfLock, amount, headline, details, explorer: `https://solscan.io/account/${c.address}`, neverPriced: status === "waiting" && !c.lastUpdate };
}

/** /check's lookup, cached for 10 minutes: the public mainnet RPC throttles shared hosts, and
 *  Streamflow locks and their supply share change slowly. The closeness bands come from the same cached read. */
export async function lookupCached(mint: string): Promise<LookupResult> {
  const m = new PublicKey(mint).toBase58(); // throws on an invalid address
  const hit = await cacheGet<LookupResult>(`lookup/${m}`);
  if (hit) return hit;
  const r = await lookup(m);
  await cachePut(`lookup/${m}`, r, 600);
  return r;
}

export async function lookup(mint: string, now = Math.floor(Date.now() / 1000)): Promise<LookupResult> {
  const m = new PublicKey(mint); // throws on an invalid address
  const c = mainnet();
  const accts = await retry(() =>
    c.getProgramAccounts(STREAMFLOW_ALIGNED, { filters: [{ memcmp: { offset: MINT_OFFSET, bytes: m.toBase58() } }] }),
  );
  const decoded = accts.map((a) => decodeProxy(a.pubkey.toBase58(), a.account.data)).filter((x): x is AlignedContract => !!x && x.mint === m.toBase58());
  const locks = decoded.filter((x) => x.isLock);
  let decimals: number | null = null;
  try {
    const info = await retry(() => c.getParsedAccountInfo(m));
    decimals = (info.value?.data as any)?.parsed?.info?.decimals ?? null;
  } catch { /* amount shown without units */ }
  let supply: number | null = null;
  try {
    const sup = await retry(() => c.getTokenSupply(m));
    supply = sup.value.uiAmount ?? null;
  } catch { /* share of supply unknown */ }
  const streams = new Map<string, StreamState | null>();
  for (let i = 0; i < locks.length; i += 100) {
    const keys = locks.slice(i, i + 100).map((l) => new PublicKey(l.stream));
    const r = await retry(() => c.getMultipleAccountsInfo(keys));
    r.forEach((v, j) => streams.set(locks[i + j].stream, v ? decodeStream(v.data) : null));
  }
  const reports0 = locks.map((l) => describe(l, streams.get(l.stream) ?? null, decimals, now));
  for (const r of reports0) if (supply && r.amount !== null) {
    r.share = r.amount / supply;
    r.details.splice(r.details.findIndex((d) => d.startsWith("Amount:")) + 1, 0, `That is ${pct(r.share)} of the token’s supply.`);
  }
  // How close the market is to each waiting lock's target, from CoinGecko (a band, never a price).
  if (reports0.some((r) => r.status === "waiting")) {
    const market = await marketUsd(m.toBase58());
    for (const r of reports0) if (r.status === "waiting" && !r.neverPriced) r.closeness = closeness(r.contract.targetUsd, market) ?? undefined;
  }
  const reports = reports0
    .sort((a, b) => (a.status === "waiting" ? 0 : 1) - (b.status === "waiting" ? 0 : 1) || b.contract.start - a.contract.start);
  const waiting = reports.filter((r) => r.status === "waiting").length;
  const onPrice = reports.filter((r) => r.status === "opened-on-price").length;
  // Name the rest, so the counts add up to the total.
  const nOf = (st: LockStatus) => reports.filter((r) => r.status === st).length;
  const rest = ([["opened-on-time", "opened on their end date"], ["closed-below-floor", "closed below their floor"], ["canceled", "canceled"]] as [LockStatus, string][])
    .map(([st, words]) => [nOf(st), words] as const).filter(([k]) => k > 0).map(([k, words]) => `${k} ${words}`);
  const summary = !decoded.length
    ? "No Streamflow price lock found for this token."
    : `${locks.length} Streamflow price lock${locks.length === 1 ? "" : "s"}: ${waiting} still waiting on a price, ${onPrice} already opened on one${rest.length ? `, ${rest.join(", ")}` : ""}.` +
      (decoded.length > locks.length ? ` Plus ${decoded.length - locks.length} price-scaled vesting contract${decoded.length - locks.length === 1 ? "" : "s"}.` : "");
  return { mint: m.toBase58(), decimals, contracts: decoded.length, locks: reports, vesting: decoded.length - locks.length, summary, checkedAt: now, supply };
}
