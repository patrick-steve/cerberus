// Scheduled trigger for the watcher (host cron). Needs WATCH_SECRET as a bearer token.
import { watchOnce } from "@/lib/watcher";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.WATCH_SECRET || process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
  const entries = await watchOnce();
  return Response.json({ passes: entries.length, entries: entries.map(({ outcome, reason, action, tx, lock, tranche }) => ({ lock, tranche, outcome, reason, action, tx })) });
}
