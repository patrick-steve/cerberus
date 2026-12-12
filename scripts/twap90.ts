// MetaDAO's own founder rule, done on hourly data: the 90-day TWAP of hourly closes on the token's
// metadao pool alone (hours with no trade carry the last close). Reports the first hour the TWAP was
// at or above <multiple> x the ICO price (passed in, never saved). Prints dates and multiples only.
//   tsx scripts/twap90.ts <mint> <icoUsd> <multiple> [days=90]
import { loadEnv } from "../lib/env";
loadEnv();
const { tokenPools, poolOhlcv, stats } = await import("../lib/checker/cg");
const H = 3600;
const [mint, icoArg, multArg, daysArg = "90"] = process.argv.slice(2);
const target = Number(icoArg) * Number(multArg), N = Number(daysArg) * 24;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const pool = (await tokenPools(mint)).find((p) => p.dex === "metadao");
if (!pool) { console.log("no metadao pool"); process.exit(0); }
const now = Math.floor(Date.now() / 1000) - (Math.floor(Date.now() / 1000) % H);
const m = new Map<number, number>();
for (let b = now; ; ) {
  const cs = await poolOhlcv(pool.address, "hour", b, 1000, mint, true);
  if (!cs.length) break;
  for (const c of cs) m.set(c[0], c[4]);
  if (cs[0][0] >= b) break;
  b = cs[0][0];
}
const start = Math.min(...m.keys());
const closes: number[] = [];
let last = m.get(start)!;
for (let t = start; t < now; t += H) { if (m.has(t)) last = m.get(t)!; closes.push(last); }
let sum = 0, first: number | null = null, best = 0, bestAt = 0;
for (let i = 0; i < closes.length; i++) {
  sum += closes[i];
  if (i >= N) sum -= closes[i - N];
  if (i >= N - 1) {
    const twap = sum / N, t = start + (i + 1) * H;
    if (twap > best) { best = twap; bestAt = t; }
    if (first === null && twap >= target) first = t;
  }
}
console.log(`${pool.name} on metadao: hourly data from ${day(start)}; first full ${daysArg}-day TWAP at ${day(start + N * H)}`);
console.log(first ? `TWAP first at or above ${multArg}x ICO: ${day(first)}` : `TWAP never reached ${multArg}x ICO (to ${day(now)})`);
console.log(`highest TWAP: ${(best / Number(icoArg)).toFixed(2)}x ICO, at ${day(bestAt)}`);
console.log("calls", stats);
