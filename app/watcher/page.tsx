import { COPY } from "@/lib/copy";
import Link from "next/link";
import { runLog, watchedLocks, finishedLocks, RunEntry, isSkippedCheck } from "@/lib/watcher";
import { storeGetMany, storeBeat, keys } from "@/lib/store";
import { plainOutcome, plainStatus, plainWhy, plainAction, plainTitle, outcomeTone, LOCK_PLAIN, REPLAY_PAYOUT, AI_REVIEW_LINK, WATCHER_FINISHED, walletTitle, unhyphen } from "@/lib/plain";
import { short4 } from "@/lib/addr";
import "../plain.css";

// Words: Longtail/pages-plain.md, "## /watcher", verbatim (marketing). N31 (24 hour test hold), N33 (15 minutes, 6 hours).
export const dynamic = "force-dynamic";
export const metadata = { title: "The watcher" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (ts: number) => { const d = new Date(ts * 1000); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const time = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);
const ago = (s: number) => { const m = Math.max(0, Math.round(s / 60)); return m < 120 ? `${m} minute${m === 1 ? "" : "s"} ago` : `${Math.round(m / 60)} hours ago`; };

export default async function Watcher() {
  const log = await runLog(100);
  const locks = await watchedLocks();
  const finished = (await finishedLocks()).filter((f) => f.address !== REPLAY_PAYOUT.lock);
  const all = locks.concat(log.map((e) => e.lock), finished.map((f) => f.address), [REPLAY_PAYOUT.lock]);
  const metaList = await storeGetMany<any>(all.map((a) => keys.lockMeta(a)));
  const metas = Object.fromEntries(metaList.map((m, i) => [all[i], m]));
  const titles = Object.fromEntries(metaList.map((m, i) => [all[i], LOCK_PLAIN[all[i]]?.title ?? (m?.createdBy === "wallet" ? walletTitle(m?.token, all[i]) : plainTitle(m?.title as string | undefined))]));
  // Each card links to its token's AI review: the rule names the real token (the staged illustration has none).
  const ruleList = await storeGetMany<any>(metaList.map((m) => (m?.ruleHash ? keys.rule(String(m.ruleHash)) : "rules/none")));
  const mintOf = Object.fromEntries(ruleList.map((r, i) => [all[i], metaList[i]?.token === "staged" ? null : (r?.mint as string | undefined) ?? null]));
  // Each lock's newest decision shows where it stands now (a check that didn't finish stays in the log
  // but doesn't replace it); later repeats that only noted the same decision are folded.
  const newest = new Map<string, RunEntry>();
  const isQuiet = (e: RunEntry) => !e.tx && !e.review && /^logged only/.test(e.action);
  const shown: RunEntry[] = [], quiet: RunEntry[] = [];
  for (const e of log) {
    if (!newest.has(e.lock) && !isSkippedCheck(e)) { newest.set(e.lock, e); shown.push(e); }
    else (isQuiet(e) ? quiet : shown).push(e);
  }
  const written = log.filter((e) => e.tx).length;
  const now = Date.now() / 1000;
  // The last finished pass from any watcher (PC, schedule or cron); without Redis, the newest log row.
  const last = (await storeBeat("watch")) ?? log[0]?.at ?? null;
  const late = last !== null && now - last > 30 * 60; // honesty rule: never hide a stalled watcher

  return (
    <div className="p-page">
      <header className="p-top">
        <h1>The watcher</h1>
        <p className="p-lede">Cerberus checks every live lock by itself, every 15 minutes. It writes each new decision to Solana&rsquo;s public record, and on a lock&rsquo;s end date it releases what&rsquo;s left. Nobody has to press a button.</p>
      </header>

      <div className="p-tiles" role="status">
        <div className={`p-tile${late ? " is-late" : ""}`}>
          {last === null ? <><span className="p-tile-k">Last check</span><b>None yet</b></>
            : late ? <><span className="p-tile-k"><i className="p-dot late" aria-hidden="true" />Running late</span><b>last check {time(last)} UTC</b><span className="p-tile-s">{day(last)}</span></>
            : <><span className="p-tile-k"><i className="p-dot live" aria-hidden="true" />Last check</span><b>{time(last)} UTC</b><span className="p-tile-s">({ago(now - last)})</span></>}
        </div>
        <div className="p-tile"><span className="p-tile-k">Locks being watched</span><b>{locks.length}</b></div>
        <div className="p-tile"><span className="p-tile-k">Decisions written to Solana</span><b>{written}</b><span className="p-tile-s">in the latest {log.length} checks</span></div>
      </div>

      <ul className="p-cards" aria-label="Locks being watched">
        {locks.map((a) => {
          const e = newest.get(a);
          const own = LOCK_PLAIN[a];
          return (
            <li key={a} className="p-card">
              <h2>{own?.title ?? titles[a] ?? a}</h2>
              <p className={`p-status ${e ? outcomeTone(e.outcome) : "waiting"}`}><i className="p-dot" aria-hidden="true" />{e ? plainStatus(e.outcome, e.reason) : "Not yet"}</p>
              {metas[a]?.createdBy === "wallet" && metas[a]?.owner && <p className="p-card-line">Owned by wallet <span className="mono">{short4(metas[a].owner)}</span></p>}
              {own?.line && <p className="p-card-line">{own.line}</p>}
              <div className="p-card-links">
                <Link className="p-go" href={`/lock/${a}`}>Open this lock<span aria-hidden="true"> →</span></Link>
                {mintOf[a] && <Link className="p-go p-go-quiet" href={`/token/${mintOf[a]}#review`}>{AI_REVIEW_LINK}<span aria-hidden="true"> →</span></Link>}
              </div>
            </li>
          );
        })}
        {/* Locks the watcher finished: it stopped checking them, so their status comes from how they ended. */}
        {finished.map((f) => (
          <li key={f.address} className="p-card">
            <h2>{LOCK_PLAIN[f.address]?.title ?? titles[f.address] ?? f.address}</h2>
            <p className="p-card-tag">{WATCHER_FINISHED}</p>
            <p className={`p-status ${f.how === "date" ? "released" : "earned"}`}><i className="p-dot" aria-hidden="true" />{f.how === "date" ? "Released on its end date" : "Met, paid out"}</p>
            {LOCK_PLAIN[f.address]?.line && <p className="p-card-line">{LOCK_PLAIN[f.address].line}</p>}
            <div className="p-card-links">
              <Link className="p-go" href={`/lock/${f.address}`}>Open this lock<span aria-hidden="true"> →</span></Link>
              {mintOf[f.address] && <Link className="p-go p-go-quiet" href={`/token/${mintOf[f.address]}#review`}>{AI_REVIEW_LINK}<span aria-hidden="true"> →</span></Link>}
            </div>
          </li>
        ))}
        {/* A real early payout: a replay lock, not watched, shown so the release path can be seen on Solana. */}
        <li className="p-card">
          <h2>{LOCK_PLAIN[REPLAY_PAYOUT.lock].title}</h2>
          <p className="p-card-tag">{WATCHER_FINISHED}</p>
          <p className="p-status earned"><i className="p-dot" aria-hidden="true" />Met, paid out</p>
          <p className="p-card-line">{LOCK_PLAIN[REPLAY_PAYOUT.lock].line}</p>
          <div className="p-card-links">
            <Link className="p-go" href={`/lock/${REPLAY_PAYOUT.lock}`}>Open this lock<span aria-hidden="true"> →</span></Link>
            <a className="p-go p-go-quiet" href={REPLAY_PAYOUT.tx}>See the payout<span aria-hidden="true"> →</span></a>
            {mintOf[REPLAY_PAYOUT.lock] && <Link className="p-go p-go-quiet" href={`/token/${mintOf[REPLAY_PAYOUT.lock]}#review`}>{AI_REVIEW_LINK}<span aria-hidden="true"> →</span></Link>}
          </div>
        </li>
      </ul>
      <p className="p-note">Demo locks use short holds so you can see results sooner; a real lock uses a week.</p>

      <section className="p-sec" aria-labelledby="log-h">
        <h2 id="log-h" className="p-h2">Every check, newest first</h2>
        {log.length === 0 ? <p className="p-note">No checks yet.</p> : (
          <>
            <LogTable rows={shown} titles={titles} />
            {quiet.length > 0 && (
              <details className="p-more">
                <summary>{quiet.length} more checks with the same decision, noted here only</summary>
                <LogTable rows={quiet.slice(0, 20)} titles={titles} />
                {quiet.length > 20 && <p className="p-note">Showing the latest 20. Every decision is also on its lock&rsquo;s own page.</p>}
              </details>
            )}
          </>
        )}
        <p className="p-foot">Solana&rsquo;s record holds only each decision and its reason, never a price. <a href={COPY.attributionUrl}>{COPY.attribution}</a>.</p>
      </section>
    </div>
  );
}

function LogTable({ rows, titles }: { rows: RunEntry[]; titles: Record<string, string | undefined> }) {
  return (
    <table className="p-log">
      <thead><tr><th scope="col">When</th><th scope="col">Lock</th><th scope="col">Decision</th><th scope="col">Why</th><th scope="col">What happened</th></tr></thead>
      <tbody>
        {rows.map((e) => {
          const why = plainWhy(e.reason, e.explanation);
          const act = plainAction(e.action);
          return (
            <tr key={e.id}>
              <td data-label="When" className="p-when"><b>{time(e.at)} UTC</b><span>{day(e.at)}</span></td>
              <td data-label="Lock" className="p-lock"><Link href={`/lock/${e.lock}`}>{titles[e.lock] ?? plainTitle(e.title)}</Link></td>
              <td data-label="Decision"><span className={`p-status ${outcomeTone(e.outcome)}`}><i className="p-dot" aria-hidden="true" />{plainOutcome(e.outcome)}</span></td>
              <td data-label="Why" className="p-why">
                <span>{why ?? unhyphen(e.explanation)}</span>
                {why && <small>The checker&rsquo;s exact words: {unhyphen(e.explanation)}</small>}
                {e.review && <small className="p-agent">AI reviewer{e.review.changed ? ", held this share back" : ""}: {e.review.headline} <Link href={`/token/${e.review.mint}#review`}>See the review</Link></small>}
              </td>
              <td data-label="What happened" className="p-did">
                {act.link && e.tx ? <>{act.text} (<a href={e.tx}>See it<span aria-hidden="true"> →</span></a>)</> : <span className="p-quiet">{act.text}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
