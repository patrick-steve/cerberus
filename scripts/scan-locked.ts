// Scan tokens that carry Streamflow price locks for a dated 7-day window where the rise held at
// >= 1.5x an earlier 7-day baseline: a real EARNED case to replay. Output: names, dates, ratios.
import { readFileSync, writeFileSync } from "node:fs";
import { cgGet, poolOhlcv, stats } from "../lib/checker/cg";

const contracts = JSON.parse(readFileSync("../research/data/earned-unlocks-pitch/contracts.json", "utf8"));
const mints: string[] = [...new Set<string>(contracts.map((c: any) => c.mint))];
const now = Math.floor(Date.now() / 1000);
const dayStart = now - (now % 86400);
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const tp = (c: number[]) => (c[2] + c[3] + c[4]) / 3;
const rows: any[] = [];
for (let i = 0; i < mints.length; i += 30) {
  const batch = mints.slice(i, i + 30);
  let d: any;
  try { d = await cgGet(`/onchain/networks/solana/tokens/multi/${batch.join(",")}`, { include: "top_pools" }, { ttlSec: 86400 }); } catch { continue; }
  const pools = new Map<string, any>((d.included ?? []).filter((x: any) => x.type === "pool").map((x: any) => [x.id, x]));
  for (const t of d.data ?? []) {
    const mint = t.attributes.address;
    const top = t.relationships?.top_pools?.data?.[0]?.id;
    const pool = top && pools.get(top);
    if (!pool) continue;
    const reserve = Number(pool.attributes.reserve_in_usd ?? 0);
    if (reserve < 20000) continue;
    let days;
    try { days = await poolOhlcv(pool.attributes.address, "day", dayStart, 400, mint, true); } catch { continue; }
    let best: any = null;
    for (let k = 21; k + 7 <= days.length; k++) {
      const hold = days.slice(k, k + 7);
      if (hold[6][0] - hold[0][0] !== 6 * 86400) continue;
      const b = days.slice(k - 21, k - 14);
      const bvol = b.reduce((a, c) => a + c[5], 0);
      if (b.length < 5 || bvol <= 0) continue;
      const bv = b.reduce((a, c) => a + tp(c) * c[5], 0) / bvol;
      const r = Math.min(...hold.map((c) => c[3])) / bv;
      const minVol = Math.min(...hold.map((c) => c[5]));
      if (!best || r > best.r) best = { r, minVol, holdStart: hold[0][0], baseStart: b[0][0] };
    }
    if (best && best.r >= 1.5) rows.push({ symbol: t.attributes.symbol, name: pool.attributes.name, mint, pool: pool.attributes.address, ratio: +best.r.toFixed(2), minDailyVolK: Math.round(best.minVol / 1000), hold: iso(best.holdStart), baseline: iso(best.baseStart), reserveK: Math.round(reserve / 1000), locks: contracts.filter((c: any) => c.mint === mint).length });
  }
  process.stdout.write(`.${i}`);
}
rows.sort((a, b) => b.minDailyVolK - a.minDailyVolK);
writeFileSync(".cache/scan-locked.json", JSON.stringify(rows, null, 1));
console.log("\nfound", rows.length, JSON.stringify(rows.slice(0, 15)));
console.log("calls", stats);
