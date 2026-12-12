// Sets up (POST) or shows (GET) the QStash schedule that calls /api/watch every 15 minutes.
// Runs on Vercel, where QSTASH_TOKEN lives, so the token never leaves the host. Needs WATCH_SECRET.
// Idempotent: the schedule has a fixed id, so posting again updates it rather than adding another.
export const dynamic = "force-dynamic";

const SCHEDULE_ID = "cerberus-watch";
const CRON = "*/15 * * * *";

function authed(req: Request) {
  const s = process.env.WATCH_SECRET;
  return !!s && s.length >= 16 && req.headers.get("authorization") === `Bearer ${s}`;
}
const qstash = () => ({ base: (process.env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, ""), token: process.env.QSTASH_TOKEN });

export async function POST(req: Request) {
  if (!authed(req)) return new Response("unauthorized", { status: 401 });
  const { base, token } = qstash();
  if (!token) return Response.json({ error: "QSTASH_TOKEN is not set" }, { status: 500 });
  const dest = `${new URL(req.url).origin}/api/watch`;
  const r = await fetch(`${base}/v2/schedules/${dest}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Upstash-Cron": CRON,
      "Upstash-Schedule-Id": SCHEDULE_ID,
      "Upstash-Method": "POST",
      "Upstash-Retries": "2",
      "Upstash-Timeout": "280s",
      "Upstash-Forward-Authorization": `Bearer ${process.env.WATCH_SECRET}`,
    },
  });
  const text = await r.text();
  return Response.json({ ok: r.ok, status: r.status, destination: dest, cron: CRON, result: r.ok ? text : text.slice(0, 300) }, { status: r.ok ? 200 : 502 });
}

export async function GET(req: Request) {
  if (!authed(req)) return new Response("unauthorized", { status: 401 });
  const { base, token } = qstash();
  if (!token) return Response.json({ error: "QSTASH_TOKEN is not set" }, { status: 500 });
  const r = await fetch(`${base}/v2/schedules`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return Response.json({ ok: false, status: r.status }, { status: 502 });
  const list = (await r.json()) as { scheduleId: string; cron: string; destination: string; createdAt?: number; lastScheduleTime?: number; nextScheduleTime?: number; isPaused?: boolean }[];
  // ids, timing and destination only: never the forwarded headers
  const schedules = list.map(({ scheduleId, cron, destination, lastScheduleTime, nextScheduleTime, isPaused }) => ({ scheduleId, cron, destination, lastScheduleTime, nextScheduleTime, isPaused }));
  // Recent deliveries of the watcher's AI-review hand-off: state and time only.
  const ev = await fetch(`${base}/v2/events?count=20&url=${encodeURIComponent(`${new URL(req.url).origin}/api/watch/review`)}`, { headers: { Authorization: `Bearer ${token}` } });
  const reviewDeliveries = ev.ok
    ? (((await ev.json()) as { events?: { time: number; state: string; messageId: string; responseStatus?: number; error?: string }[] }).events ?? [])
        .map(({ time, state, messageId, responseStatus, error }) => ({ time, state, messageId, responseStatus, error: error?.slice(0, 200) }))
    : { error: ev.status };
  return Response.json({ schedules, reviewDeliveries });
}
