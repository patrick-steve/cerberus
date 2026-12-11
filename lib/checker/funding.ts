// "Who bought, and who funded them": for the biggest buyers in the window, walk their incoming SOL
// back up to two hops (CoinGecko wallet transfers) and see whether the money came from the team.
// Deterministic: same trades + same transfers -> same result. The result is saved as evidence at
// check time (CoinGecko keeps 24 h of pool trades), and holds wallets and shares only: no prices.
import { cgGet, Trade } from "./cg";

const SOL = "11111111111111111111111111111111";
const DAY = 86400;

export interface FundingConfig {
  topBuyers: number; // how many of the largest buyers to trace
  lookbackDays: number; // how far back to look for funding before the window ends
  maxHops: number; // 1 = direct funder; 2 = funder's funder
  hubSenders: number; // a wallet that received SOL from at least this many different wallets in the lookback is a hub
}
export const DEFAULT_FUNDING: FundingConfig = { topBuyers: 10, lookbackDays: 30, maxHops: 2, hubSenders: 25 };

export type TrailEnd = "team" | "hub" | "unlinked" | "no-funding-found";

export interface BuyerTrail {
  wallet: string;
  buyShare: number; // share of the window's buy volume
  trades: number;
  end: TrailEnd;
  path: string[]; // buyer -> funder -> funder (addresses)
  /** for a hub: distinct wallets seen sending it SOL in the lookback (a lower bound) */
  hubSenders?: number;
  words: string;
}

export interface FundingEvidence {
  windowStart: number;
  windowEnd: number;
  buyers: number;
  traced: number;
  tracedShare: number; // share of buy volume covered by the traced buyers
  teamLinkedShare: number; // share of buy volume from team wallets or wallets they funded
  hubShare: number; // share whose trail stops at an exchange or service
  unlinkedShare: number; // share funded by wallets with no team link within the hops
  trails: BuyerTrail[];
  teamSet: string[];
  config: FundingConfig;
}

const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 16);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

interface Incoming { funders: Map<string, number>; hub: boolean; rows: number }
const cache = new Map<string, Incoming>();

async function incomingSol(wallet: string, from: number, to: number, hubAt: number): Promise<Incoming> {
  const k = `${wallet}|${from}|${to}`;
  if (cache.has(k)) return cache.get(k)!;
  const d = await cgGet(`/onchain/networks/solana/wallets/${wallet}/transfers`, { direction: "in", from: iso(from), to: iso(to), per_page: 300 }, { ttlSec: to < Date.now() / 1000 - 900 ? Infinity : 300 });
  const rows = (d?.data ?? []).map((x: any) => x.attributes);
  const funders = new Map<string, number>();
  for (const a of rows) if (a.token_address === SOL && a.from_address && a.from_address !== wallet) funders.set(a.from_address, (funders.get(a.from_address) ?? 0) + 1);
  // Many different wallets sending SOL in = deposits reaching an exchange or service.
  // (A page holds 300 transfers, so on a busy wallet this is a lower bound.)
  const hub = funders.size >= hubAt;
  const r = { funders, hub, rows: rows.length };
  cache.set(k, r);
  return r;
}

export async function traceFunding(trades: Trade[], teamWallets: string[], windowStart: number, windowEnd: number, cfg = DEFAULT_FUNDING): Promise<FundingEvidence> {
  const team = new Set(teamWallets);
  const buys = trades.filter((t) => t.kind === "buy" && t.ts >= windowStart && t.ts < windowEnd);
  const total = buys.reduce((a, t) => a + t.usd, 0);
  const byWallet = new Map<string, { usd: number; n: number }>();
  for (const t of buys) {
    const w = byWallet.get(t.from) ?? { usd: 0, n: 0 };
    w.usd += t.usd; w.n++;
    byWallet.set(t.from, w);
  }
  const ranked = [...byWallet.entries()].sort((a, b) => b[1].usd - a[1].usd);
  const from = windowEnd - cfg.lookbackDays * DAY;
  const trails: BuyerTrail[] = [];

  for (const [wallet, v] of ranked.slice(0, cfg.topBuyers)) {
    const share = total > 0 ? v.usd / total : 0;
    if (team.has(wallet)) {
      trails.push({ wallet, buyShare: share, trades: v.n, end: "team", path: [wallet], words: `${short(wallet)} is a team wallet.` });
      continue;
    }
    // A buyer that itself receives hundreds of transfers is a bot, exchange or service account:
    // its money can't be traced to one source.
    const own = await incomingSol(wallet, from, windowEnd, cfg.hubSenders);
    if (own.hub) {
      trails.push({ wallet, buyShare: share, trades: v.n, end: "hub", path: [wallet], hubSenders: own.funders.size, words: `${short(wallet)} itself received SOL from ${own.funders.size}+ different wallets in ${cfg.lookbackDays} days (an exchange or service account), so its money can't be traced to one source.` });
      continue;
    }
    // Breadth-first over funders, up to maxHops; stop a branch at a hub; never revisit a wallet.
    let frontier: string[][] = [[wallet]];
    let found: BuyerTrail | null = null;
    let sawHub: string[] | null = null;
    let hubN = 0;
    let sawAny = false;
    for (let hop = 1; hop <= cfg.maxHops && !found; hop++) {
      const next: string[][] = [];
      for (const path of frontier) {
        const inc = await incomingSol(path[path.length - 1], from, windowEnd, cfg.hubSenders);
        if (inc.hub && path.length > 1) { if (!sawHub) { sawHub = path; hubN = inc.funders.size; } continue; }
        for (const f of inc.funders.keys()) {
          if (path.includes(f)) continue;
          sawAny = true;
          const p = [...path, f];
          if (team.has(f)) { found = { wallet, buyShare: share, trades: v.n, end: "team", path: p, words: `${short(wallet)} was funded ${hop === 1 ? "directly" : "through " + short(p[1])} by team wallet ${short(f)}.` }; break; }
          next.push(p);
        }
        if (found) break;
      }
      // the last hop's funders may themselves be hubs: check before giving up
      if (!found && hop === cfg.maxHops) {
        for (const p of next.slice(0, 5)) {
          const inc = await incomingSol(p[p.length - 1], from, windowEnd, cfg.hubSenders);
          if (inc.hub) { if (!sawHub) { sawHub = p; hubN = inc.funders.size; } break; }
        }
      }
      frontier = next.slice(0, 5); // bound the walk: at most 5 funders per hop
    }
    if (found) trails.push(found);
    else if (sawHub) trails.push({ wallet, buyShare: share, trades: v.n, end: "hub", path: sawHub, hubSenders: hubN, words: `${short(wallet)}'s money trail stops at ${short(sawHub[sawHub.length - 1])}, which received SOL from ${hubN}+ different wallets in ${cfg.lookbackDays} days (an exchange or service), so it can't be followed further.` });
    else if (sawAny) trails.push({ wallet, buyShare: share, trades: v.n, end: "unlinked", path: [wallet], words: `${short(wallet)} was funded by wallets with no link to the team within ${cfg.maxHops} hops and ${cfg.lookbackDays} days.` });
    else trails.push({ wallet, buyShare: share, trades: v.n, end: "no-funding-found", path: [wallet], words: `${short(wallet)} received no SOL in the last ${cfg.lookbackDays} days; its funding is older.` });
  }
  const traced = trails.reduce((a, t) => a + t.buyShare, 0);
  const shareOf = (e: TrailEnd) => trails.filter((t) => t.end === e).reduce((a, t) => a + t.buyShare, 0);
  const linked = shareOf("team");
  return {
    windowStart, windowEnd, buyers: byWallet.size, traced: trails.length, tracedShare: traced, teamLinkedShare: linked, hubShare: shareOf("hub"), unlinkedShare: shareOf("unlinked"),
    trails, teamSet: [...team], config: cfg,
  };
}
