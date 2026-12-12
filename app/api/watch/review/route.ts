// The watcher's AI review, in its own request so the 15-minute pass stays inside its time limit.
// Called by QStash (no retries) when a lock's hold window has run and its token's review is due.
// Needs WATCH_SECRET. Skips when a review of the token landed in the last hour or another is running.
import { reviewToken, saveReview, latestReview, ReviewContext } from "@/lib/reviewer";
import { agentAvailable } from "@/lib/agent";
import { storeGet, storeLease, keys } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const s = process.env.WATCH_SECRET;
  if (!s || s.length < 16 || req.headers.get("authorization") !== `Bearer ${s}`) return new Response("unauthorized", { status: 401 });
  if (!agentAvailable()) return Response.json({ skipped: "no agent key" });
  const { ctx, lock } = (await req.json().catch(() => ({}))) as { ctx?: ReviewContext; lock?: string };
  if (!ctx?.mint || !lock) return Response.json({ error: "ctx and lock are required" }, { status: 400 });
  const meta = await storeGet<{ watch?: boolean }>(keys.lockMeta(lock));
  if (!meta?.watch) return Response.json({ skipped: "lock is not watched" });
  const prev = await latestReview(ctx.mint);
  if (prev && Date.now() / 1000 - prev.at < 3600) return Response.json({ skipped: "reviewed in the last hour" });
  const release = await storeLease(`review-run-${ctx.mint}`, 300);
  if (!release) return Response.json({ skipped: "a review of this token is running" });
  try {
    const t0 = Date.now();
    console.log(`watcher review started for ${ctx.mint}`);
    const r = await reviewToken(ctx, { context: "watcher", lock });
    await saveReview(r);
    console.log(`watcher review done for ${ctx.mint} in ${Math.round((Date.now() - t0) / 1000)}s: ${r.error ?? r.conclusion}`);
    return Response.json({ ok: !r.error, conclusion: r.conclusion, withhold: r.withhold, tools: r.steps.length, costUsd: r.usage.costUsd });
  } finally {
    await release();
  }
}
