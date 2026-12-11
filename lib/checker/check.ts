// The checker: one pure function, decide(rule, tranche, data, T) -> verdict, plus fetchData()
// that pulls exactly the CoinGecko data decide() needs. No LLM and no free text inside. Anyone
// with a CoinGecko key and the rule JSON can re-run it and get the same verdict.
//
// Fail closed: any missing or unreadable data gives NOT_YET with a reason, never EARNED.
// The evidence it returns holds only counts, shares and ratios: never a price.
import { Candle, Trade, poolOhlcv, poolTrades } from "./cg";
import { Rule } from "./rule";
import { Outcome } from "../chain/program";
import { Reason } from "./reasons";
import { traceFunding, FundingEvidence } from "./funding";

export interface CheckData {
  /** hourly candles per pool covering the hold window */
  hourly: Record<string, Candle[]>;
  /** hourly candles per pool covering the baseline window */
  baselineHourly: Record<string, Candle[]>;
  /** up to 1000 minute candles per pool ending at T */
  minutes: Record<string, Candle[]>;
  /** recent trades per pool (live checks only; CoinGecko keeps the last 24 h) */
  trades?: Record<string, Trade[]>;
  /** team wallets after expansion (rule's list plus wallets they funded) */
  teamSet?: string[];
  /** who bought in the last 24 h and who funded them (live checks only) */
  funding?: FundingEvidence;
  errors: string[];
}

export interface Evidence {
  /** the rule's hold window, in hours */
  windowHours: number;
  /** full clock hours inside the window (one fewer when the check isn't on the hour) */
  fullHours: number;
  tradedHours: number;
  hoursAtOrAbove: number;
  /** one character per full hour of the window, oldest first: "1" at or above the milestone,
   *  "0" below, "-" no trades, "." before the lock existed. Drives the hour strip; carries no price. */
  hourMask: string;
  /** consecutive hours (ending at T) whose traded hours were all at or above the milestone */
  streakHours: number;
  /** cross-pool value over the whole window divided by the milestone (1.00 = exactly at it) */
  windowRatio: number | null;
  /** last edge_minutes, across pools, divided by the milestone */
  edgeRatio: number | null;
  minutesChecked: number;
  tradedMinutes: number;
  minutesAtOrAbove: number;
  /** traded minutes since the rule's start (within the minute data), and how many were at or above */
  sinceStartTradedMinutes: number;
  sinceStartAtOrAbove: number;
  poolsUsed: number;
  maxPoolDivergence: number | null;
  traders24h: number | null;
  trades24h: number | null;
  /** hours the trade lists actually cover (CoinGecko returns the latest 300 trades per pool) */
  tradeCoverageHours: number | null;
  teamBuyShare: number | null;
  /** buyer funding trails, saved at check time (live checks only) */
  funding: FundingEvidence | null;
  windowElapsedHours: number;
  notes: string[];
}

export interface Verdict {
  outcome: Outcome;
  reason: Reason;
  tranche: number;
  windowEnd: number;
  evidence: Evidence;
}

const tp = (c: Candle) => (c[2] + c[3] + c[4]) / 3;
const HOUR = 3600;

/** Volume-weighted typical value across pools over candles starting in [a, b). */
function vwap(series: Record<string, Candle[]>, a: number, b: number, step: number) {
  let num = 0, den = 0;
  for (const cs of Object.values(series))
    for (const c of cs) if (c[0] >= a && c[0] + step <= b && c[5] > 0) { num += tp(c) * c[5]; den += c[5]; }
  return den > 0 ? { v: num / den, vol: den } : null;
}

export function isLive(rule: Rule, T: number, now = Math.floor(Date.now() / 1000)) {
  return rule.mode === "live" && now - T < 2 * HOUR;
}

export async function fetchData(rule: Rule, T: number, now = Math.floor(Date.now() / 1000)): Promise<CheckData> {
  const d: CheckData = { hourly: {}, baselineHourly: {}, minutes: {}, errors: [] };
  const past = now - T > 15 * 60;
  const baselinePast = now - rule.baseline.end > 15 * 60;
  for (const pool of rule.pools) {
    try {
      d.hourly[pool] = await poolOhlcv(pool, "hour", T, rule.hold_hours + 2, rule.mint, past);
      d.baselineHourly[pool] = await poolOhlcv(pool, "hour", rule.baseline.end, Math.ceil((rule.baseline.end - rule.baseline.start) / HOUR) + 1, rule.mint, baselinePast);
      d.minutes[pool] = await poolOhlcv(pool, "minute", T, 1000, rule.mint, past);
    } catch (e) {
      d.errors.push(`pool ${pool.slice(0, 6)}: ${(e as Error).message}`);
    }
  }
  if (isLive(rule, T, now) && T - rule.hold_hours * HOUR >= rule.start) { // no trade or funding pulls until the window can be over
    d.trades = {};
    for (const pool of rule.pools) {
      try {
        d.trades[pool] = await poolTrades(pool, rule.mint);
      } catch (e) {
        d.errors.push(`trades ${pool.slice(0, 6)}: ${(e as Error).message}`);
      }
    }
    d.teamSet = rule.team_wallets;
    if (!d.errors.length) {
      try {
        const lists = Object.values(d.trades);
        const covered = Math.max(T - 24 * HOUR, ...lists.map((ts) => (ts.length >= 300 ? Math.min(...ts.map((t) => t.ts)) : T - 24 * HOUR)));
        d.funding = await traceFunding(lists.flat(), rule.team_wallets, covered, T);
      } catch (e) {
        d.errors.push(`funding trace: ${(e as Error).message}`);
      }
    }
  }
  return d;
}

/** The milestone as a value comparable to cross-pool values. Never leaves the checker. */
function milestoneValue(rule: Rule, tranche: number, data: CheckData): number | null {
  const m = rule.milestones[tranche];
  if ("price_usd" in m) return m.price_usd;
  const b = vwap(data.baselineHourly, rule.baseline.start, rule.baseline.end, HOUR);
  return b ? m.x * b.v : null;
}

export function decide(rule: Rule, tranche: number, data: CheckData, T: number, live: boolean): Verdict {
  const s = rule.screens;
  const windowStart = T - rule.hold_hours * HOUR;
  const ev: Evidence = {
    windowHours: rule.hold_hours, fullHours: 0, tradedHours: 0, hoursAtOrAbove: 0, hourMask: "", streakHours: 0, windowRatio: null, edgeRatio: null,
    minutesChecked: 0, tradedMinutes: 0, minutesAtOrAbove: 0, sinceStartTradedMinutes: 0, sinceStartAtOrAbove: 0, poolsUsed: rule.pools.length, maxPoolDivergence: null,
    traders24h: null, trades24h: null, tradeCoverageHours: null, teamBuyShare: null, funding: null,
    windowElapsedHours: Math.max(0, Math.min(rule.hold_hours, (T - rule.start) / HOUR)), notes: [],
  };
  const out = (outcome: Outcome, reason: Reason): Verdict => ({ outcome, reason, tranche, windowEnd: T, evidence: ev });

  if (tranche < 0 || tranche >= rule.milestones.length) return out(Outcome.NOT_YET, Reason.DATA_ERROR);
  if (data.errors.length || rule.pools.some((p) => !data.hourly[p] || !data.minutes[p] || !data.baselineHourly[p])) {
    ev.notes.push(...data.errors);
    return out(Outcome.NOT_YET, Reason.DATA_ERROR);
  }
  const target = milestoneValue(rule, tranche, data);
  if (target === null || !(target > 0)) return out(Outcome.NOT_YET, Reason.BASELINE_UNAVAILABLE);

  // --- minute view (for the record and the edge test): computed before any early return
  const minuteAgg = new Map<number, { num: number; den: number }>();
  const minFrom = T - 1000 * 60;
  for (const cs of Object.values(data.minutes))
    for (const c of cs) {
      if (c[0] < minFrom || c[0] + 60 > T || !(c[5] > 0)) continue;
      const a = minuteAgg.get(c[0]) ?? { num: 0, den: 0 };
      a.num += tp(c) * c[5]; a.den += c[5];
      minuteAgg.set(c[0], a);
    }
  const firstMinute = Math.min(...Object.values(data.minutes).flatMap((cs) => cs.map((c) => c[0])).filter((t) => t >= minFrom), T);
  ev.minutesChecked = Math.max(0, Math.round((T - firstMinute) / 60));
  ev.tradedMinutes = minuteAgg.size;
  ev.minutesAtOrAbove = [...minuteAgg.values()].filter((a) => a.num / a.den >= target).length;
  const since = [...minuteAgg.entries()].filter(([t]) => t >= rule.start);
  ev.sinceStartTradedMinutes = since.length;
  ev.sinceStartAtOrAbove = since.filter(([, a]) => a.num / a.den >= target).length;

  // --- hourly view over the hold window: the full clock hours inside [windowStart, T).
  // (Candles start on the hour; the minute edge test covers the part-hour at the end.)
  const hStart = Math.ceil(windowStart / HOUR) * HOUR;
  const hEnd = Math.floor(T / HOUR) * HOUR;
  const fullHours = Math.max(0, (hEnd - hStart) / HOUR);
  const hours: { start: number; v: number | null }[] = [];
  for (let h = hStart; h < hEnd; h += HOUR) {
    const w = vwap(data.hourly, h, h + HOUR, HOUR);
    hours.push({ start: h, v: w ? w.v : null });
  }
  const traded = hours.filter((h) => h.v !== null);
  ev.tradedHours = traded.length;
  ev.fullHours = fullHours;
  ev.hourMask = hours.map((h) => (h.start + HOUR <= rule.start ? "." : h.v === null ? "-" : h.v >= target ? "1" : "0")).join("");
  ev.hoursAtOrAbove = traded.filter((h) => (h.v as number) >= target).length;
  let streak = 0;
  for (let i = hours.length - 1; i >= 0; i--) {
    const v = hours[i].v;
    if (v !== null && v < target) break;
    streak++;
  }
  ev.streakHours = streak;
  const whole = vwap(data.hourly, hStart, hEnd, HOUR);
  ev.windowRatio = whole ? whole.v / target : null;

  const edge = vwap(data.minutes, T - s.edge_minutes * 60, T, 60);
  ev.edgeRatio = edge ? edge.v / target : null;

  // --- pool agreement over the window
  if (whole && rule.pools.length > 1) {
    let maxDev = 0;
    for (const p of rule.pools) {
      const w = vwap({ [p]: data.hourly[p] }, hStart, hEnd, HOUR);
      if (w && w.vol >= s.divergence_min_share * whole.vol) maxDev = Math.max(maxDev, Math.abs(w.v / whole.v - 1));
    }
    ev.maxPoolDivergence = maxDev;
  }

  // --- real-trade and team screens (live only: CoinGecko's trade list covers the last 24 h)
  if (live && data.trades) {
    // A pool's list is complete back to its oldest trade only; use the span every pool covers.
    const covered = Math.max(T - 24 * HOUR, ...Object.values(data.trades).map((ts) => (ts.length >= 300 ? Math.min(...ts.map((t) => t.ts)) : T - 24 * HOUR)));
    ev.tradeCoverageHours = Math.round(((T - covered) / HOUR) * 10) / 10;
    const all = Object.values(data.trades).flat().filter((t) => t.ts >= covered && t.ts < T);
    ev.trades24h = all.length;
    ev.traders24h = new Set(all.map((t) => t.from)).size;
    // Team share = buy volume from team wallets or wallets they funded (up to 2 hops back).
    ev.funding = data.funding ?? null;
    ev.teamBuyShare = data.funding ? data.funding.teamLinkedShare : null;
  } else {
    ev.notes.push("trade-level screens need a live check (CoinGecko keeps 24 h of trades); not applied to this past window");
  }

  // --- decision, in a fixed order
  if (T - rule.hold_hours * HOUR < rule.start) return out(Outcome.NOT_YET, Reason.WINDOW_NOT_ELAPSED);
  if (ev.tradedHours === 0) return out(Outcome.NOT_YET, Reason.TOO_THIN);
  // "Not held" is decided before coverage: a token that was below the milestone in its traded
  // hours did not hold, however thin it was.
  const belowShare = 1 - ev.hoursAtOrAbove / ev.tradedHours;
  if (belowShare > s.max_below_share || (ev.windowRatio ?? 0) < 1) return out(Outcome.NOT_YET, Reason.NOT_HELD);
  if (ev.tradedHours < s.min_hour_coverage * fullHours) return out(Outcome.NOT_YET, Reason.TOO_THIN);
  const quiet = vwap(data.minutes, T - s.quiet_minutes * 60, T, 60);
  if (!quiet || !edge) return out(Outcome.NOT_YET, Reason.QUIET_NOW);
  if ((ev.edgeRatio ?? 0) < 1) return out(Outcome.NOT_YET, Reason.BELOW_NOW);
  if (ev.maxPoolDivergence !== null && ev.maxPoolDivergence > s.max_pool_divergence) return out(Outcome.NOT_YET, Reason.POOLS_DISAGREE);
  if (live) {
    if (!data.trades) return out(Outcome.NOT_YET, Reason.DATA_ERROR);
    if ((ev.traders24h ?? 0) < s.min_traders_24h || (ev.trades24h ?? 0) < s.min_trades_24h) return out(Outcome.NOT_YET, Reason.TOO_FEW_TRADERS);
    if (ev.teamBuyShare === null) return out(Outcome.NOT_YET, Reason.DATA_ERROR);
    if (ev.teamBuyShare > s.max_team_share) return out(Outcome.WITHHELD, Reason.SELF_DRIVEN);
  }
  return out(Outcome.EARNED, Reason.HELD);
}

export async function check(rule: Rule, tranche: number, T: number, now = Math.floor(Date.now() / 1000)): Promise<Verdict> {
  const live = isLive(rule, T, now);
  const data = await fetchData(rule, T, now);
  return decide(rule, tranche, data, T, live);
}

/** Evidence safe to publish: counts, durations and shares only. Ratios to the milestone are
 *  dropped, since with a public target (e.g. a Streamflow lock's) they would reveal a value. */
export function publicEvidence(e: Evidence) {
  const { windowRatio: _w, edgeRatio: _e, ...rest } = e;
  return rest;
}
