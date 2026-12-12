// Reads the team's own rule out of a MetaDAO case's committed text, for the side-by-side view.
// No new numbers: the date comes from the case file; the day gap is computed from the two dates in it.
import type { IcoCase } from "@/lib/cases";

export interface Theirs { reached: string | null; daysAfter: number | null; detail: string; rest: string }

/** What follows "Never reached 2×" in the detail, for a short second line. */
function restOf(detail: string) {
  let r = detail.replace(/^(Never reached|Didn't reach) 2×\s*/, "").replace(/\.$/, "");
  if (/^\(.*\)$/.test(r)) r = r.slice(1, -1);
  return r.replace(/^./, (x) => x.toUpperCase());
}

const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const PREFIX = /^Their own rule, a 90-day average of hourly closes on the MetaDAO pool alone, /;

export function theirRule(c: IcoCase): Theirs | null {
  if (!c.theirRule) return null;
  const detail = c.theirRule.replace(PREFIX, "").replace(/^./, (x) => x.toUpperCase());
  const m = c.theirRule.match(/first reached 2× on (\d{1,2}) (\w{3}) (\d{4})/);
  if (!m || MON[m[2]] === undefined) return { reached: null, daysAfter: null, detail, rest: restOf(detail) };
  const theirs = Date.UTC(Number(m[3]), MON[m[2]], Number(m[1]));
  const ours = new Date(c.holdWindow[1]);
  const oursDay = Date.UTC(ours.getUTCFullYear(), ours.getUTCMonth(), ours.getUTCDate());
  const days = c.ours.outcome === "EARNED" ? Math.round((theirs - oursDay) / 86400e3) : null;
  return { reached: `${m[1]} ${m[2]} ${m[3]}`, daysAfter: days, detail, rest: "" };
}

/** "30 Aug 2026, 05:00 UTC" from an ISO time. */
export const atUtc = (iso: string, fmt: (s: string) => string) => `${fmt(iso)}, ${iso.slice(11, 16)} UTC`;

/** MetaDAO replays never happened, so their verdicts read as counterfactuals. Streamflow cases keep COPY's words. */
export const icoVerdict = (outcome: string) => (outcome === "EARNED" ? "Would have earned" : "Would not have earned");
