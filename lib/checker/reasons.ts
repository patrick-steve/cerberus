// Reason codes carried in every verdict (u16 onchain) and their plain-word explanations.
// Explanations use only counts, durations and shares from the evidence: never a price.
import type { Evidence } from "./check";

export enum Reason {
  HELD = 0,
  WINDOW_NOT_ELAPSED = 10,
  NOT_HELD = 11,
  BELOW_NOW = 12,
  TOO_THIN = 13,
  QUIET_NOW = 14,
  POOLS_DISAGREE = 15,
  TOO_FEW_TRADERS = 16,
  DATA_ERROR = 17,
  BASELINE_UNAVAILABLE = 18,
  SELF_DRIVEN = 20,
  AGENT_FLAGGED = 21,
}

export const REASON_LABEL: Record<Reason, string> = {
  [Reason.HELD]: "Held for the whole window",
  [Reason.WINDOW_NOT_ELAPSED]: "Window not over yet",
  [Reason.NOT_HELD]: "Did not hold",
  [Reason.BELOW_NOW]: "Below the price target right now",
  [Reason.TOO_THIN]: "Too little trading to judge",
  [Reason.QUIET_NOW]: "No trades in the last minutes",
  [Reason.POOLS_DISAGREE]: "Pools disagree",
  [Reason.TOO_FEW_TRADERS]: "Too few real traders",
  [Reason.DATA_ERROR]: "Data unavailable (fails closed)",
  [Reason.BASELINE_UNAVAILABLE]: "No baseline data",
  [Reason.SELF_DRIVEN]: "Buying traced to the team",
  [Reason.AGENT_FLAGGED]: "The agent reviewer found a concern",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const dur = (h: number) => {
  if (h >= 48 && h % 24 === 0) return `${h / 24} days`;
  if (h >= 1.5) return `${Math.round(h)} hours`;
  if (h >= 1) return "1 hour";
  const m = Math.round(h * 60);
  return m === 1 ? "1 minute" : `${m} minutes`;
};
/** Time passed, rounded down, so a window that is nearly over never reads as "24 hours of 24 hours". */
const durDown = (h: number) => {
  if (h >= 2) return `${Math.floor(h)} hours`;
  if (h >= 1) return "1 hour";
  const m = Math.floor(h * 60);
  return m === 1 ? "1 minute" : `${m} minutes`;
};
const sinceStart = (e: Evidence) =>
  e.sinceStartTradedMinutes > 0
    ? ` In that time it was at or above the price target in ${e.sinceStartAtOrAbove} of ${e.sinceStartTradedMinutes} traded minute${e.sinceStartTradedMinutes > 1 ? "s" : ""}.`
    : "";

/** One deterministic sentence for the public page. The agent may add context; this is the floor. */
export function explain(reason: Reason, e: Evidence): string {
  const window = dur(e.windowHours);
  switch (reason) {
    case Reason.HELD:
      return `Held at or above the price target in ${e.hoursAtOrAbove} of ${e.tradedHours} traded hours over ${window}, across ${e.poolsUsed} pool${e.poolsUsed > 1 ? "s" : ""}, and still above it at check time.`;
    case Reason.WINDOW_NOT_ELAPSED:
      return `The ${window.replace(" days", "-day").replace(" hours", "-hour")} hold window can't start before the lock did: only ${durDown(e.windowElapsedHours)} of ${window} had passed.` + sinceStart(e);
    case Reason.NOT_HELD:
      return e.hoursAtOrAbove === 0
        ? `Not held: at or above the price target in 0 of ${e.tradedHours} traded hours over ${window}` +
            (e.minutesAtOrAbove > 0 ? ` (only ${e.minutesAtOrAbove} traded minute${e.minutesAtOrAbove > 1 ? "s" : ""} in the last ${dur(Math.round(e.minutesChecked / 60))}).` : ".")
        : `Not held: at or above the price target in ${e.hoursAtOrAbove} of ${e.tradedHours} traded hours over ${window}; the last unbroken run was ${dur(e.streakHours)}.`;
    case Reason.BELOW_NOW:
      return `Held over the window, but below the price target across pools in the last minutes. Checked again later.`;
    case Reason.TOO_THIN:
      return `Too little trading to judge: trades in ${e.tradedHours} of ${e.fullHours} hours.`;
    case Reason.QUIET_NOW:
      return `No trades on any counted pool in the last minutes, so the current level can't be confirmed.`;
    case Reason.POOLS_DISAGREE:
      return `The counted pools disagree by ${pct(e.maxPoolDivergence ?? 0)} over the window, so one pool may be pushed.`;
    case Reason.TOO_FEW_TRADERS:
      return `Only ${e.traders24h ?? 0} distinct traders and ${e.trades24h ?? 0} trades in the last ${dur(e.tradeCoverageHours ?? 24)}: too few to call it real demand.`;
    case Reason.DATA_ERROR:
      return `Market data could not be read, so nothing is released (the checker fails closed).`;
    case Reason.BASELINE_UNAVAILABLE:
      return `No trading in the baseline window, so the price target can't be measured.`;
    case Reason.SELF_DRIVEN:
      return `${pct(e.teamBuyShare ?? 0)} of the buying in the last ${dur(e.tradeCoverageHours ?? 24)} came from team wallets or wallets they funded, so the rise doesn't count.`;
    case Reason.AGENT_FLAGGED:
      return "The fixed checks passed, but the agent reviewer investigated the market and found a concern strong enough to hold this share back. Its review, with what it checked, is below.";
  }
}
