import { COPY } from "@/lib/copy";
import Link from "next/link";
import { runLog, watchedLocks } from "@/lib/watcher";
import { storeGetMany, keys } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Watcher run log" };
const when = (ts: number) => new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function Watcher() {
  const log = await runLog(150);
  const locks = await watchedLocks();
  const titles = Object.fromEntries((await storeGetMany(locks.concat(log.map((e) => e.lock)).map((a) => keys.lockMeta(a)))).map((m, i) => [locks.concat(log.map((e) => e.lock))[i], m?.title]));
  // Rows where something happened stay in view; a repeat that only logged the same verdict is folded,
  // except each lock's newest row, which shows where it stands now.
  const newest = new Set<string>();
  const isQuiet = (e: (typeof log)[number]) => !e.tx && !e.review && /^logged only/.test(e.action);
  const shown: typeof log = [], quiet: typeof log = [];
  for (const e of log) {
    if (!newest.has(e.lock)) { newest.add(e.lock); shown.push(e); }
    else (isQuiet(e) ? quiet : shown).push(e);
  }
  return (
    <>
      <h1>The watcher</h1>
      <p className="lede">
        The watcher checks each live lock on a schedule, without anyone asking. It records every verdict change on chain,
        and records a repeat verdict every 6 hours. An earned milestone is recorded and paid out in the same transaction.
        Once a lock&rsquo;s release date passes, the watcher releases what&rsquo;s left. After a lock&rsquo;s hold window has run,
        the watcher also has the agent review the token&rsquo;s market (at most every 6 hours per token, and fresh before any release);
        the agent can hold a slice back, never release one.
      </p>
      <p>Watching: {locks.map((a, i) => <span key={a}>{i ? ", " : ""}<Link href={`/lock/${a}`}>{titles[a] ?? a}</Link></span>)}</p>
      <h2>Run log</h2>
      {log.length === 0 ? <p className="muted">No passes yet.</p> : (
        <>
          <LogTable rows={shown} titles={titles} />
          {quiet.length > 0 && (
            <details className="small">
              <summary>{quiet.length} repeat checks that changed nothing (same verdict, logged only)</summary>
              <LogTable rows={quiet} titles={titles} />
            </details>
          )}
        </>
      )}
      <p className="muted small">Verdicts from {COPY.name}&rsquo;s checker on CoinGecko market data. {COPY.attribution}.</p>
    </>
  );
}

function LogTable({ rows, titles }: { rows: Awaited<ReturnType<typeof runLog>>; titles: Record<string, string | undefined> }) {
  return (
    <table className="log">
      <thead><tr><th>Time</th><th>Lock</th><th>Verdict</th><th>What it did</th></tr></thead>
      <tbody>
        {rows.map((e) => (
              <tr key={e.id}>
                <td>{when(e.at)}</td>
                <td><Link href={`/lock/${e.lock}`}>{titles[e.lock] ?? e.title}</Link>{e.tranche !== null && <span className="muted">, milestone {e.tranche + 1}</span>}</td>
                <td><strong>{e.outcome.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</strong>: {e.reason}<br /><span className="muted small">{e.explanation}</span>
                  {e.review && <><br /><span className="small"><strong>Agent{e.review.changed ? " held this slice back" : ""}:</strong> {e.review.headline} <span className="muted">({e.review.fresh ? `new review, ${e.review.tools} investigation steps` : `review from ${when(e.review.at)} reused`})</span> · <Link href={`/token/${e.review.mint}#review`}>see it</Link></span></>}</td>
                <td>{e.tx ? <a href={e.tx}>{e.action}</a> : e.action}</td>
              </tr>
        ))}
      </tbody>
    </table>
  );
}
