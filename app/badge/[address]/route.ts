import { readLock, earnedCount } from "@/lib/chain/read";
import { COPY } from "@/lib/copy";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  let text = "lock not found";
  let color = "#5b677d";
  try {
    const v = await readLock(address);
    if (v) {
      const n = v.lock.tranches.length;
      const e = earnedCount(v);
      text = `${e} of ${n} milestones earned${v.lock.fallbackDone && e < n ? ", rest released by date" : ""}`;
      color = e > 0 ? "#1f7a54" : "#18233a";
    }
  } catch { /* fall through */ }
  const left = COPY.name.replace(/[<>&"]/g, "");
  const lw = 8 + left.length * 7, rw = 10 + text.length * 6.6;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="${left}: ${text}">
<rect width="${lw}" height="20" fill="#18233a"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14" text-anchor="middle">${left}</text><text x="${lw + rw / 2}" y="14" text-anchor="middle">${text}</text></g></svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=300" } });
}
