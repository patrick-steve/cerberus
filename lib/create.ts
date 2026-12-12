// Drafting a lock: turn the team's choices into a rule, and show the checker's judgement in plain
// words before anything is signed: which markets count and why, which wallets count as the team,
// and what about the token itself could undermine the milestones. No prices anywhere.
import { createHash } from "node:crypto";
import { Connection, PublicKey } from "@solana/web3.js";
import { cgGet } from "./checker/cg";
import { reviewPools, PoolReview } from "./checker/pools";
import { teamSet, TeamWallet } from "./checker/team";
import { canonicalRule, DEFAULT_SCREENS, Rule, validateRule } from "./checker/rule";

export interface DraftInput {
  mint: string;
  milestones: number[]; // multiples of the baseline week
  holdDays: number;
  releaseDate: string; // YYYY-MM-DD, everything left opens then
  teamWallets: string[];
  start?: number; // default: now
}

export interface Warning { level: "stop" | "caution"; text: string }

export interface Draft {
  rule: Rule; hash: string; symbol: string | null; name: string | null;
  readBack: string[]; pools: PoolReview[]; team: TeamWallet[]; warnings: Warning[]; problems: string[];
}

const fmt = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);

async function tokenFacts(mint: string) {
  const out: { mintAuthority: string | null; freezeAuthority: string | null; token2022: boolean; ok: boolean } = { mintAuthority: null, freezeAuthority: null, token2022: false, ok: false };
  try {
    const info = await new Connection(process.env.MAINNET_RPC || "https://api.mainnet-beta.solana.com").getParsedAccountInfo(new PublicKey(mint));
    const p = (info.value?.data as any)?.parsed;
    if (p?.type === "mint") {
      out.mintAuthority = p.info.mintAuthority ?? null;
      out.freezeAuthority = p.info.freezeAuthority ?? null;
      out.token2022 = info.value!.owner.toBase58() === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
      out.ok = true;
    }
  } catch { /* RPC down: reported as a problem below */ }
  return out;
}

async function lookalikes(mint: string): Promise<{ symbol: string | null; name: string | null; others: string[] }> {
  const t = await cgGet(`/onchain/networks/solana/tokens/${mint}`, {}, { ttlSec: 3600 }).catch(() => null);
  const symbol: string | null = t?.data?.attributes?.symbol ?? null;
  const name: string | null = t?.data?.attributes?.name ?? null;
  if (!symbol) return { symbol, name, others: [] };
  const d = await cgGet(`/onchain/search/pools`, { query: symbol, network: "solana", include: "base_token,quote_token" }, { ttlSec: 3600 }).catch(() => null);
  const others = new Set<string>();
  for (const x of d?.included ?? []) {
    if (x.type === "token" && x.attributes?.symbol?.toLowerCase() === symbol.toLowerCase() && x.attributes.address !== mint) others.add(x.attributes.address);
  }
  return { symbol, name, others: [...others] };
}

export async function draftLock(i: DraftInput): Promise<Draft> {
  const now = Math.floor(Date.now() / 1000);
  const start = (i.start ?? now) - ((i.start ?? now) % 60);
  const problems: string[] = [];
  let mintOk = true;
  try { new PublicKey(i.mint); } catch { mintOk = false; problems.push("That isn't a Solana token address."); }
  const bad = i.teamWallets.filter((w) => { try { new PublicKey(w); return false; } catch { return true; } });
  if (bad.length) problems.push(`These team wallets aren't Solana addresses: ${bad.join(", ")}.`);
  const fallback = Math.floor(Date.parse(i.releaseDate + "T00:00:00Z") / 1000);
  if (!Number.isFinite(fallback)) problems.push("Pick a release date.");
  if (!mintOk) return { rule: null as any, hash: "", symbol: null, name: null, readBack: [], pools: [], team: [], warnings: [], problems };

  const [pools, team, facts, look] = await Promise.all([
    reviewPools(i.mint, start - 8 * 86400),
    teamSet(i.mint, i.teamWallets.filter((w) => !bad.includes(w))),
    tokenFacts(i.mint),
    lookalikes(i.mint),
  ]);
  const kept = pools.filter((p) => p.kept);
  const rule: Rule = {
    v: 1, network: "solana", mint: i.mint, pools: kept.map((p) => p.address), start, mode: "live",
    baseline: { start: start - 7 * 86400, end: start }, hold_hours: Math.round(i.holdDays * 24),
    milestones: i.milestones.map((x) => ({ x })), screens: DEFAULT_SCREENS,
    team_wallets: team.map((t) => t.address), fallback_ts: fallback,
  };
  problems.push(...validateRule(rule).map((p) => p.charAt(0).toUpperCase() + p.slice(1) + "."));
  if (!kept.length) problems.push("No market for this token is old and deep enough to count, so no milestone could ever be judged fairly.");

  const warnings: Warning[] = [];
  if (!facts.ok) warnings.push({ level: "caution", text: "Couldn't read the token's settings from the live Solana network; check its mint and freeze authority yourself." });
  if (facts.mintAuthority) warnings.push({ level: "stop", text: `Someone can still mint more of this token (${facts.mintAuthority.slice(0, 4)}…${facts.mintAuthority.slice(-4)}). Holders can't trust a price target while supply can grow; that wallet is treated as team.` });
  if (facts.freezeAuthority) warnings.push({ level: "caution", text: "Someone can freeze holders' token accounts. That can trap buyers and prop up the market, so buyers will discount price targets met while it's in place." });
  if (facts.token2022) warnings.push({ level: "caution", text: "This is a Token-2022 token. The test-network lock holds a stand-in token, but a version on the live Solana network will need Token-2022 support first." });
  if (look.others.length) warnings.push({ level: "caution", text: `${look.others.length} other token${look.others.length > 1 ? "s use" : " uses"} the symbol ${look.symbol} on Solana. Only markets for this exact token address count; buyers should check the address.` });
  if (kept.length === 1) warnings.push({ level: "caution", text: "Only one market counts, so there's no second market to cross-check it against." });
  if (team.length === 0) warnings.push({ level: "caution", text: "No team wallets were listed or found. Buying from wallets the team funded can only be caught if the team's own wallets are known." });

  const hold = i.holdDays === 1 ? "a full day" : `${i.holdDays} full days`;
  const readBack = [
    `The lock starts now and holds ${i.milestones.length} equal slice${i.milestones.length > 1 ? "s" : ""} of the team's tokens.`,
    `Milestones: ${i.milestones.map((x) => `${x}×`).join(", ")} the token's average over the 7 days before the lock (${fmt(rule.baseline.start)} to ${fmt(rule.baseline.end)}), across the markets that count.`,
    `A slice is earned only when the token has stayed at or above its milestone for ${hold}, in at least 90% of traded hours, and is still above it when checked.`,
    `It is not earned if the markets disagree, trading is thin, fewer than ${DEFAULT_SCREENS.min_traders_24h} wallets are trading, or more than ${Math.round(DEFAULT_SCREENS.max_team_share * 100)}% of the buying came from team wallets or wallets they funded (up to 2 hops, 30 days back).`,
    `On ${i.releaseDate}, anything not earned is released anyway, by anyone, with no checker needed.`,
  ];
  const hash = problems.length ? "" : createHash("sha256").update(canonicalRule(rule)).digest("hex");
  return { rule, hash, symbol: look.symbol, name: look.name, readBack, pools, team, warnings, problems };
}
