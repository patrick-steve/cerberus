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
}

export const REASON_LABEL: Record<Reason, string> = {
  [Reason.HELD]: "Held for the whole window",
  [Reason.WINDOW_NOT_ELAPSED]: "Window not over yet",
  [Reason.NOT_HELD]: "Did not hold",
  [Reason.BELOW_NOW]: "Below the milestone right now",
  [Reason.TOO_THIN]: "Too little trading to judge",
  [Reason.QUIET_NOW]: "No trades in the last minutes",
  [Reason.POOLS_DISAGREE]: "Pools disagree",
  [Reason.TOO_FEW_TRADERS]: "Too few real traders",
  [Reason.DATA_ERROR]: "Data unavailable (fails closed)",
  [Reason.BASELINE_UNAVAILABLE]: "No baseline data",
  [Reason.SELF_DRIVEN]: "Buying traced to the team",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const dur = (h: number) => (h >= 48 && h % 24 === 0 ? `${h / 24} days` : h === 1 ? "1 hour" : `${Math.round(h)} hours`);

/** One deterministic sentence for the public page. The agent may add context; this is the floor. */
export function explain(reason: Reason, e: Evidence): string {
  const window = dur(e.windowHours);
  switch (reason) {
    case Reason.HELD:
      return `Held at or above the milestone in ${e.hoursAtOrAbove} of ${e.tradedHours} traded hours over ${window}, across ${e.poolsUsed} pool${e.poolsUsed > 1 ? "s" : ""}, and still above it at check time.`;
    case Reason.WINDOW_NOT_ELAPSED:
      return `The ${window} window can't start before the lock did: ${dur(Math.floor(e.windowElapsedHours))} of ${window} have passed.`;
    case Reason.NOT_HELD:
      return e.hoursAtOrAbove === 0
        ? `Not held: at or above the milestone in 0 of ${e.tradedHours} traded hours over ${window}` +
            (e.minutesAtOrAbove > 0 ? ` (only ${e.minutesAtOrAbove} traded minute${e.minutesAtOrAbove > 1 ? "s" : ""} in the last ${dur(Math.round(e.minutesChecked / 60))}).` : ".")
        : `Not held: at or above the milestone in ${e.hoursAtOrAbove} of ${e.tradedHours} traded hours over ${window}; the last unbroken run was ${dur(e.streakHours)}.`;
    case Reason.BELOW_NOW:
      return `Held over the window, but below the milestone across pools in the last minutes. Checked again later.`;
    case Reason.TOO_THIN:
      return `Too little trading to judge: trades in ${e.tradedHours} of ${e.windowHours} hours.`;
    case Reason.QUIET_NOW:
      return `No trades on any counted pool in the last minutes, so the current level can't be confirmed.`;
    case Reason.POOLS_DISAGREE:
      return `The counted pools disagree by ${pct(e.maxPoolDivergence ?? 0)} over the window, so one pool may be pushed.`;
    case Reason.TOO_FEW_TRADERS:
      return `Only ${e.traders24h ?? 0} distinct traders and ${e.trades24h ?? 0} trades in the last 24 hours: too few to call it real demand.`;
    case Reason.DATA_ERROR:
      return `Market data could not be read, so nothing is released (the checker fails closed).`;
    case Reason.BASELINE_UNAVAILABLE:
      return `No trading in the baseline window, so the milestone can't be measured.`;
    case Reason.SELF_DRIVEN:
      return `${pct(e.teamBuyShare ?? 0)} of the last 24 hours' buying came from wallets linked to the team, so the rise doesn't count.`;
  }
}
