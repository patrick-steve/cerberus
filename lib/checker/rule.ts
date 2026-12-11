// The lock's rule: everything the checker needs to decide a milestone, and nothing else.
// Its canonical JSON is hashed (sha256) and the hash is stored in the lock onchain, so every
// verdict is bound to exactly this rule. A rule holds no CoinGecko data: milestones are
// multiples of a baseline that the checker recomputes from CoinGecko for a fixed past window.
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";

export type Milestone =
  | { x: number } // reached when the cross-pool value is at least x times the baseline
  | { price_usd: number }; // an absolute target the team chose (used to replay Streamflow locks)

export interface Screens {
  /** share of hours in the hold window that must contain trades */
  min_hour_coverage: number;
  /** share of traded hours allowed below the milestone (dips) */
  max_below_share: number;
  /** the last N minutes, across pools, must also be at or above the milestone */
  edge_minutes: number;
  /** no trade on any pool in this many minutes -> too quiet to judge now */
  quiet_minutes: number;
  /** a pool carrying at least divergence_min_share of volume may sit at most this far from the cross-pool value */
  max_pool_divergence: number;
  divergence_min_share: number;
  /** real-trade screen over the pool trade lists (live checks only) */
  min_traders_24h: number;
  min_trades_24h: number;
  /** share of buy volume from the team's wallets above which the verdict is WITHHELD */
  max_team_share: number;
}

export interface Rule {
  v: 1;
  network: "solana";
  mint: string;
  pools: string[];
  /** hold windows may not begin before this time (the lock's creation; a past date in replay mode) */
  start: number;
  mode: "live" | "replay";
  baseline: { start: number; end: number };
  hold_hours: number;
  milestones: Milestone[];
  screens: Screens;
  team_wallets: string[];
  fallback_ts: number;
}

export const DEFAULT_SCREENS: Screens = {
  min_hour_coverage: 0.8,
  max_below_share: 0.1,
  edge_minutes: 5,
  quiet_minutes: 15,
  max_pool_divergence: 0.05,
  divergence_min_share: 0.05,
  min_traders_24h: 20,
  min_trades_24h: 50,
  max_team_share: 0.25,
};

function canon(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
  }
  if (typeof v === "number" && !Number.isFinite(v)) throw new Error("non-finite number in rule");
  return JSON.stringify(v);
}

export const canonicalRule = (r: Rule) => canon(r);
export const ruleHash = (r: Rule) => createHash("sha256").update(canonicalRule(r)).digest();

const isMint = (s: string) => {
  try {
    return new PublicKey(s).toBase58() === s;
  } catch {
    return false;
  }
};

/** Deterministic validation; returns a list of problems (empty = valid). */
export function validateRule(r: Rule): string[] {
  const p: string[] = [];
  if (r.v !== 1) p.push("unknown rule version");
  if (r.network !== "solana") p.push("only Solana tokens are supported");
  if (!isMint(r.mint)) p.push("token mint is not a valid address");
  if (!r.pools.length || r.pools.length > 5) p.push("between 1 and 5 pools must count");
  if (r.pools.some((x) => !isMint(x))) p.push("a pool address is invalid");
  if (new Set(r.pools).size !== r.pools.length) p.push("duplicate pool");
  if (!(r.baseline.end > r.baseline.start)) p.push("baseline window is empty");
  if ((r.baseline.end - r.baseline.start) / 3600 > 999) p.push("baseline window is longer than 999 hours");
  if (r.mode === "live" && r.baseline.end > r.start) p.push("baseline must end before the lock starts");
  if (!(r.hold_hours >= 1 && r.hold_hours <= 720)) p.push("hold window must be 1 to 720 hours");
  if (!r.milestones.length || r.milestones.length > 8) p.push("1 to 8 milestones");
  let prev = 0;
  for (const m of r.milestones) {
    const v = "x" in m ? m.x : m.price_usd;
    if (!(v > 0) || !Number.isFinite(v)) p.push("milestone must be positive");
    if ("x" in m && m.x <= 1) p.push("a multiple milestone must be above 1x");
    if (v <= prev) p.push("milestones must increase");
    prev = v;
  }
  const s = r.screens;
  for (const [k, v] of Object.entries(s)) if (typeof v !== "number" || !Number.isFinite(v) || v < 0) p.push(`screen ${k} invalid`);
  if (s.min_hour_coverage > 1 || s.max_below_share > 1 || s.max_team_share > 1) p.push("shares must be at most 1");
  if (r.team_wallets.some((x) => !isMint(x))) p.push("a team wallet is invalid");
  if (!(r.fallback_ts > r.start)) p.push("fallback date must be after the start");
  return p;
}
