// Scan busy Solana pools for any dated 7-day window where a token's rise held at >= 2x its
// earlier baseline (a real EARNED case to replay). Prints names, dates and ratios: never a price.
import { cgGet, poolOhlcv, stats } from "../lib/checker/cg";

const now = Math.floor(Date.now() / 1000);
const dayStart = now - (now % 86400);
const seen = new Set<string>();
const SKIP = /USD|BTC|SOL \/ USDC|ETH/i;
const rows: any[] = [];
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
for (const page of [1, 2, 3, 4]) {
  const d = await cgGet("/onchain/networks/solana/pools", { page, sort: "h24_volume_usd_desc" }, { ttlSec: 3600 });
  for (const p of d.data ?? []) {
    const base = String(p.relationships.base_token.data.id).replace(/^solana_/, "");
    if (seen.has(base) || SKIP.test(p.attributes.name.split(" / ")[0])) continue;
    seen.add(base);
    const days = await poolOhlcv(p.attributes.address, "day", dayStart, 400, base, true);
    if (days.length < 60) continue;
    const tp = (c: number[]) => (c[2] + c[3] + c[4]) / 3;
    let best: any = null;
    for (let i = 21; i + 7 <= days.length; i++) {
      const hold = days.slice(i, i + 7);
      if (hold[6][0] - hold[0][0] !== 6 * 86400) continue;
      const b = days.slice(i - 21, i - 14);
      const bvol = b.reduce((a, c) => a + c[5], 0);
      if (bvol <= 0) continue;
      const bv = b.reduce((a, c) => a + tp(c) * c[5], 0) / bvol;
      const r = Math.min(...hold.map((c) => c[3])) / bv;
      if (!best || r > best.r) best = { r, holdStart: hold[0][0], baseStart: b[0][0] };
    }
    if (best) rows.push({ name: p.attributes.name, pool: p.attributes.address, mint: base, ratio: +best.r.toFixed(2), hold: iso(best.holdStart), baseline: iso(best.baseStart), daysOfData: days.length, reserveK: Math.round(Number(p.attributes.reserve_in_usd) / 1000) });
  }
}
rows.sort((a, b) => b.ratio - a.ratio);
console.log(JSON.stringify(rows.slice(0, 15)));
console.log("calls", stats);
