// Offline tests of the checker's decision order on synthetic candles and trades (no network).
// Synthetic prices are made-up test numbers, never market data.
import { decide, CheckData } from "../lib/checker/check";
import { DEFAULT_SCREENS, Rule } from "../lib/checker/rule";
import { Outcome } from "../lib/chain/program";
import { Reason } from "../lib/checker/reasons";
import type { Candle, Trade } from "../lib/checker/cg";
import type { FundingEvidence } from "../lib/checker/funding";

const H = 3600, P = "Pool1111111111111111111111111111111111111111";
const T = 1_800_000_000 - (1_800_000_000 % H) + 30 * 60; // half past an hour
const start = T - 9 * 86400;
const candles = (from: number, to: number, step: number, px: number): Candle[] => {
  const out: Candle[] = [];
  for (let t = Math.floor(from / step) * step; t + step <= to; t += step) out.push([t, px, px, px, px, 100]);
  return out;
};
const rule = (o: Partial<Rule> = {}): Rule => ({
  v: 1, network: "solana", mint: "Mint111111111111111111111111111111111111111", pools: [P], start, mode: "live",
  baseline: { start: start - 7 * 86400, end: start }, hold_hours: 168, milestones: [{ x: 2 }], screens: DEFAULT_SCREENS,
  team_wallets: [], fallback_ts: T + 86400 * 365, ...o,
});
const trades = (wallets: number, n: number): Trade[] => Array.from({ length: n }, (_, i) => ({ ts: T - 3600 + i, kind: i % 2 ? "sell" : "buy", usd: 10, from: `W${i % wallets}`, tx: `t${i}` }));
const funding = (team: number): FundingEvidence => ({ windowStart: T - 86400, windowEnd: T, buyers: 40, traced: 10, tracedShare: 0.9, teamLinkedShare: team, hubShare: 0, unlinkedShare: 0.9 - team, trails: [], teamSet: [], config: { topBuyers: 10, lookbackDays: 30, maxHops: 2, hubSenders: 25 } });
const data = (px: number, o: Partial<CheckData> = {}): CheckData => ({
  hourly: { [P]: candles(T - 170 * H, T, H, px) }, baselineHourly: { [P]: candles(start - 7 * 86400, start, H, 1) },
  minutes: { [P]: candles(T - 1000 * 60, T, 60, px) }, trades: { [P]: trades(40, 120) }, funding: funding(0), errors: [], ...o,
});

const cases: [string, Rule, CheckData, boolean, Outcome, Reason][] = [
  ["replay, held", rule({ mode: "replay" }), data(3, { trades: undefined, funding: undefined }), false, Outcome.EARNED, Reason.HELD],
  ["live, held, real traders, no team buying", rule(), data(3), true, Outcome.EARNED, Reason.HELD],
  ["live, 50% of buying team-linked", rule(), data(3, { funding: funding(0.5) }), true, Outcome.WITHHELD, Reason.SELF_DRIVEN],
  ["live, 25% exactly (at the limit)", rule(), data(3, { funding: funding(0.25) }), true, Outcome.EARNED, Reason.HELD],
  ["live, funding trace missing", rule(), data(3, { funding: undefined }), true, Outcome.NOT_YET, Reason.DATA_ERROR],
  ["live, trades missing", rule(), data(3, { trades: undefined }), true, Outcome.NOT_YET, Reason.DATA_ERROR],
  ["live, 5 wallets only", rule(), data(3, { trades: { [P]: trades(5, 120) } }), true, Outcome.NOT_YET, Reason.TOO_FEW_TRADERS],
  ["below the milestone", rule(), data(1.5), true, Outcome.NOT_YET, Reason.NOT_HELD],
  ["window not over", rule({ start: T - 2 * 86400, baseline: { start: T - 9 * 86400, end: T - 2 * 86400 } }), data(3, { baselineHourly: { [P]: candles(T - 9 * 86400, T - 2 * 86400, H, 1) } }), true, Outcome.NOT_YET, Reason.WINDOW_NOT_ELAPSED],
  ["data error", rule(), data(3, { errors: ["x"] }), true, Outcome.NOT_YET, Reason.DATA_ERROR],
  ["no baseline", rule(), data(3, { baselineHourly: { [P]: [] } }), true, Outcome.NOT_YET, Reason.BASELINE_UNAVAILABLE],
];
let fail = 0;
for (const [name, r, d, live, o, why] of cases) {
  const v = decide(r, 0, d, T, live);
  const ok = v.outcome === o && v.reason === why;
  if (!ok) fail++;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}: ${Outcome[v.outcome]}/${Reason[v.reason]}${ok ? "" : ` (expected ${Outcome[o]}/${Reason[why]})`}`);
}
const m = decide(rule({ start: T - 3 * 86400, hold_hours: 24, baseline: { start: T - 10 * 86400, end: T - 3 * 86400 } }), 0, data(3), T, false).evidence.hourMask;
const mOk = m.length === 23 && !m.includes(".") && /^1+$/.test(m);
const pre = decide(rule({ start: T - 2 * 86400, baseline: { start: T - 9 * 86400, end: T - 2 * 86400 } }), 0, data(3, { baselineHourly: { [P]: candles(T - 9 * 86400, T - 2 * 86400, H, 1) } }), T, false).evidence.hourMask;
console.log(`${mOk ? "pass" : "FAIL"}  hour mask covers the full clock hours (${m.length})`);
console.log(`${pre.includes(".") ? "pass" : "FAIL"}  hours before the lock are marked (${pre.split("").filter((c) => c === ".").length} of ${pre.length})`);
if (!mOk || !pre.includes(".")) fail++;
console.log(fail ? `${fail} FAILED` : "all pass");
process.exit(fail ? 1 : 0);
