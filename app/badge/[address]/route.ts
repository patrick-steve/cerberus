import { readLock, earnedCount } from "@/lib/chain/read";
import { COPY } from "@/lib/copy";

export const dynamic = "force-dynamic";

// An SVG served as an image can't read CSS variables, so these are the DESIGN.md tokens converted from OKLCH.
const T = { raised: "#111316", raised2: "#191c20", line: "#303337", ink: "#f2f4f6", ink2: "#b4b8bc", earned: "#78dca9" };
const esc = (s: string) => s.replace(/[<>&"]/g, "");

export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  let text = "lock not found";
  let tone = T.ink2;
  try {
    const v = await readLock(address);
    if (v) {
      const n = v.lock.tranches.length;
      const e = earnedCount(v);
      text = `${e} of ${n} milestones earned${v.lock.fallbackDone && e < n ? ", rest released by date" : ""}`;
      tone = e > 0 ? T.earned : T.ink;
    }
  } catch { /* fall through */ }
  const left = esc(COPY.name);
  const lw = 12 + left.length * 7, rw = 14 + text.length * 6.4, w = Math.round(lw + rw);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${left}: ${esc(text)}">
<clipPath id="r"><rect width="${w}" height="20" rx="5"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="${T.raised2}"/><rect x="${lw}" width="${rw}" height="20" fill="${T.raised}"/></g>
<rect x="0.5" y="0.5" width="${w - 1}" height="19" rx="4.5" fill="none" stroke="${T.line}"/>
<line x1="${lw}" y1="1" x2="${lw}" y2="19" stroke="${T.line}"/>
<g font-family="Geist,-apple-system,'Segoe UI',system-ui,sans-serif" font-size="11" font-weight="600"><text x="${lw / 2}" y="14" text-anchor="middle" fill="${T.ink}">${left}</text><text x="${lw + rw / 2}" y="14" text-anchor="middle" fill="${tone}" font-weight="500">${esc(text)}</text></g></svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=300" } });
}
