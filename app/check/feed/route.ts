// Holder alert feed for one token's Streamflow price locks (RSS 2.0). Add it to any feed reader, or to a
// Discord or Telegram feed bot. It gets an item when a waiting lock comes within 2 times of its target
// (on CoinGecko market data), and when a lock opens on a price reading. Bands only, never a price.
import { PublicKey } from "@solana/web3.js";
import { lookup } from "@/lib/lookup/streamflow";
import { BAND_TITLE, bandSince, closer, tokenSymbol } from "@/lib/lookup/alerts";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const mint = u.searchParams.get("mint")?.trim() ?? "";
  try { new PublicKey(mint); } catch { return new Response("Pass ?mint= with a Solana token address.", { status: 400 }); }
  const now = Math.floor(Date.now() / 1000);
  const [r, sym] = await Promise.all([lookup(mint, now), tokenSymbol(mint)]);
  const name = sym ? sym.toUpperCase() : short(mint);
  const page = `${u.origin}/check?mint=${mint}`;
  const items: { title: string; desc: string; at: number; guid: string; link: string }[] = [];
  let closest: keyof typeof BAND_TITLE | null = null;
  for (const l of r.locks) {
    const c = l.contract;
    const link = l.explorer;
    if (l.status === "opened-on-price") {
      items.push({ title: `${name}: a Streamflow lock opened on one price reading`, desc: l.headline, at: c.lastUpdate, guid: `${c.address}:opened`, link });
    } else if (l.status === "waiting" && l.closeness) {
      const b = l.closeness.band as keyof typeof BAND_TITLE;
      if (!closest || closer(b, closest)) closest = b;
      const since = await bandSince(c.address, b, now);
      if (b === "at" || b === "within25" || b === "within50" || b === "double") {
        items.push({ title: `${name}: a waiting Streamflow lock ${BAND_TITLE[b]}`, desc: `${l.closeness.words} ${l.headline}`, at: since, guid: `${c.address}:${b}`, link });
      }
    }
  }
  items.sort((a, b) => b.at - a.at);
  const status = `${r.summary}${closest ? ` Closest waiting lock: ${BAND_TITLE[closest]}.` : ""} Checked ${new Date(now * 1000).toUTCString()}.`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(`Cerberus alerts: ${name} locks`)}</title>
<link>${esc(page)}</link>
<description>${esc(`Posts when a waiting Streamflow price lock on ${name} comes within 2 times of its target on CoinGecko market data, or opens on a price reading. ${status}`)}</description>
<ttl>15</ttl>
${items.slice(0, 50).map((i) => `<item><title>${esc(i.title)}</title><link>${esc(i.link)}</link><guid isPermaLink="false">${esc(i.guid)}</guid><pubDate>${new Date(i.at * 1000).toUTCString()}</pubDate><description>${esc(i.desc)}</description></item>`).join("\n")}
</channel></rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, s-maxage=900, stale-while-revalidate=300" } });
}
