import { COPY } from "@/lib/copy";
import Link from "next/link";
import { runLog, watchedLocks } from "@/lib/watcher";
import { storeGetMany, keys } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Watcher run log" };
const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
const time = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16) + " UTC";
const when = (ts: number) => `${day(ts)} ${time(ts)}`;
const words = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const cls = (o: string) => (o === "EARNED" ? "earned" : o === "WITHHELD" ? "withheld" : "");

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
  const onChain = log.filter((e) => e.tx).length;
  return (
    <>
      <h1>The watcher</h1>
      <p className="lede">It checks every live lock on its own, every 15 minutes, records each verdict on Solana, and on a lock&rsquo;s date releases what&rsquo;s left. No one has to ask or sign.</p>
      <div className="pulse-line" role="status">
        {log[0] && <span>Last pass <b>{when(log[0].at)}</b></span>}
        <span><b>{locks.length}</b> lock{locks.length === 1 ? "" : "s"} watched</span>
        <span><b>{onChain}</b> onchain action{onChain === 1 ? "" : "s"} in the latest {log.length} checks</span>
      </div>
      <ul className="watch-list" aria-label="Locks the watcher checks">
        {locks.map((a) => <li key={a}><Link href={`/lock/${a}`}>{titles[a] ?? a}</Link></li>)}
      </ul>

      <h2>Run log, newest first</h2>
      {log.length === 0 ? <p className="muted">No passes yet.</p> : (
        <>
          <LogTable rows={shown} titles={titles} />
          {quiet.length > 0 && (
            <details className="more small">
              <summary>{quiet.length} repeat checks that changed nothing (same verdict, logged only)</summary>
              <LogTable rows={quiet} titles={titles} />
            </details>
          )}
        </>
      )}
      <p className="muted small">Verdicts from {COPY.name}&rsquo;s checker on CoinGecko market data. {COPY.attribution}.</p>

      <div className="panel" data-reveal>
        <h3>How it runs</h3>
        <ul>
          <li>Every verdict change is recorded on chain; a repeat verdict is recorded every 6 hours, and logged only in between.</li>
          <li>An earned milestone is recorded and paid out in the same transaction.</li>
          <li>Once a lock&rsquo;s release date passes, the watcher releases what&rsquo;s left, with no checker signature.</li>
          <li>After a lock&rsquo;s hold window has run, the watcher has the agent review the token&rsquo;s market (at most every 6 hours per token, and fresh before any release). The agent can hold a slice back, never release one.</li>
        </ul>
      </div>
    </>
  );
}

function LogTable({ rows, titles }: { rows: Awaited<ReturnType<typeof runLog>>; titles: Record<string, string | undefined> }) {
  return (
    <table className="log runs">
      <thead><tr><th>Time</th><th>Lock</th><th>Verdict</th><th>What it did</th></tr></thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.id}>
            <td className="time"><b>{time(e.at)}</b>{day(e.at)}</td>
            <td><Link href={`/lock/${e.lock}`}>{titles[e.lock] ?? e.title}</Link>{e.tranche !== null && <span className="muted">, milestone {e.tranche + 1}</span>}</td>
            <td>
              <span className={`st ${cls(e.outcome)}`}>{words(e.outcome)}</span>: {e.reason}
              <span className="why">{e.explanation}</span>
              {e.review && <span className="agent"><strong>Agent{e.review.changed ? " held this slice back" : ""}:</strong> {e.review.headline} <span className="muted">({e.review.fresh ? `new review, ${e.review.tools} investigation steps` : `review from ${when(e.review.at)} reused`})</span> <Link href={`/token/${e.review.mint}#review`}>See the review</Link></span>}
            </td>
            <td className="did">{e.tx ? <><span>{words(e.action)}</span><br /><a href={e.tx}>Transaction</a></> : <span className="quiet-act">{words(e.action)}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
