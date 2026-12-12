// Scheduled trigger for the watcher. Called every 15 minutes by an Upstash QStash schedule
// (POST, Authorization forwarded) and once a day by the Vercel cron as a backstop (GET).
// Needs WATCH_SECRET or CRON_SECRET as a bearer token. A pass is skipped, not doubled, when
// another watcher holds the lease.
import { watchOnce } from "@/lib/watcher";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(req: Request) {
  // WATCH_SECRET is the schedule's token; CRON_SECRET is the one Vercel's own cron sends.
  const allowed = [process.env.WATCH_SECRET, process.env.CRON_SECRET].filter((x): x is string => !!x && x.length >= 16);
  const auth = req.headers.get("authorization") ?? "";
  if (!allowed.some((s) => auth === `Bearer ${s}`)) return new Response("unauthorized", { status: 401 });
  const entries = await watchOnce(undefined, { origin: new URL(req.url).origin });
  if (!entries) return Response.json({ skipped: "another watcher pass is running" });
  return Response.json({ passes: entries.length, entries: entries.map(({ outcome, reason, action, tx, lock, tranche }) => ({ lock, tranche, outcome, reason, action, tx })) });
}

export const GET = run;
export const POST = run;
