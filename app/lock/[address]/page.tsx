import { notFound } from "next/navigation";
import Link from "next/link";
import { createHash } from "node:crypto";
import { COPY, notUserCaption } from "@/lib/copy";
import { readLock, earnedCount } from "@/lib/chain/read";
import { Outcome } from "@/lib/chain/program";
import { storeGet, storeGetMany, keys } from "@/lib/store";
import { canonicalRule, Rule } from "@/lib/checker/rule";
import { REASON_LABEL, Reason, explain } from "@/lib/checker/reasons";
import { check } from "@/lib/checker/check";
import { HourStrip, StripLegend } from "@/components/HourStrip";
import { ReviewPanel } from "@/components/Review";
import { latestReview } from "@/lib/reviewer";
import { runLog, isSkippedCheck } from "@/lib/watcher";
import { redirect } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { releaseAfterDate } from "@/lib/chain/submit";

import { fmtDate } from "@/lib/cases";
import { EvidencePanel } from "@/components/Evidence";
import { storeBeat } from "@/lib/store";
import { plainOutcome, plainWhy, plainHeldBack, plainTitle, outcomeTone, holdWords, SHOW_NEXT_CHECK, STAGED_LABEL, STAGED_STATUS, LOCK_PLAIN, AI_REVIEW_LINK, walletTitle, unhyphen } from "@/lib/plain";
import { gapWords } from "@/lib/addr";
import "../../plain.css";

// Words: Longtail/pages-plain.md, "## Lock page" (marketing), verbatim. The checker's own sentences stay as small print.

export const dynamic = "force-dynamic";
export const metadata = { title: "Lock" };
const ex = (k: "tx" | "address", v: string) => `https://explorer.solana.com/${k}/${v}?cluster=devnet`;
const when = (ts: number) => `${fmtDate(new Date(ts * 1000).toISOString())}, ${new Date(ts * 1000).toISOString().slice(11, 16)} UTC`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

async function releaseNow(form: FormData) {
  "use server";
  const address = String(form.get("lock") ?? "");
  const v = await readLock(address).catch(() => null);
  if (!v) redirect("/");
  if (Math.floor(Date.now() / 1000) < v.lock.fallbackTs || v.lock.fallbackDone) redirect(`/lock/${address}`);
  const r = await releaseAfterDate(new PublicKey(address), v.lock);
  redirect(`/lock/${address}?released=${r.ok ? "1" : "0"}`);
}

export default async function LockPage({ params, searchParams }: { params: Promise<{ address: string }>; searchParams: Promise<{ rerun?: string; created?: string; released?: string; tx?: string }> }) {
  const { address } = await params;
  const { rerun, created, released, tx } = await searchParams;
  let v;
  try { v = await readLock(address); } catch { v = null; }
  if (!v) notFound();
  const { lock, config } = v;
  const meta = await storeGet(keys.lockMeta(address));
  const hashHex = lock.ruleHash.toString("hex");
  const rule = await storeGet<Rule>(keys.rule(hashHex));
  const liveReview = rule?.mode === "live" && meta?.watch ? await latestReview(rule.mint) : null;
  const verdictEvidence = await storeGetMany(v.verdicts.map((r) => keys.verdict(address, r.seq)));
  const lastRun = meta?.watch ? (await runLog(300)).find((e) => e.lock === address && !isSkippedCheck(e)) : undefined;
  const ruleOk = !!rule && createHash("sha256").update(canonicalRule(rule)).digest("hex") === hashHex;
  const dec = v.decimals ?? 0;
  const amt = (x: bigint) => (Number(x) / 10 ** dec).toLocaleString("en-US");
  const earned = earnedCount(v);
  const now = Math.floor(Date.now() / 1000);
  const words = (i: number) => meta?.milestoneWords?.[i] ?? (rule ? ("x" in rule.milestones[i] ? `${(rule.milestones[i] as any).x}× the baseline` : "the lock's own target") : `price target ${i + 1}`);

  let rerunResult: { outcome: string; explanation: string; matches: boolean; mask?: string } | null = null;
  if (rerun !== undefined && rule) {
    const rec = v.verdicts.find((r) => r.seq === Number(rerun));
    if (rec) {
      const r = await check({ ...rule, start: rule.mode === "live" ? Math.max(rule.start, lock.createdTs) : rule.start }, rec.tranche, rec.windowEnd);
      rerunResult = { outcome: COPY.outcome[r.outcome], explanation: explain(r.reason, r.evidence), matches: r.outcome === rec.outcome && r.reason === rec.reason, mask: r.evidence.hourMask };
    }
  }

  const sig = typeof tx === "string" && /^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(tx) ? tx : null;
  const newestFirst = v.verdicts.map((r, vi) => ({ r, ev: verdictEvidence[vi] })).reverse();
  const SHOWN = 3;

  const staged = meta?.token === "staged";
  const reviewHref = rule && !staged ? `/token/${rule.mint}#review` : null;
  const m = lock.tranches.length;
  const newest = newestFirst[0];
  const lastEarned = [...v.verdicts].reverse().find((r) => r.outcome === Outcome.EARNED);
  const target = (i: number) => {
    const ms = rule?.milestones[i] as any;
    if (ms && "x" in ms) return `${ms.x} times its average in the week before the lock`;
    return words(i).replace(/(\d+(?:\.\d+)?)× its average over the week before the lock/, "$1 times its average in the week before the lock");
  };
  let next = "";
  if (SHOW_NEXT_CHECK && meta?.watch && !lock.fallbackDone) {
    // The hosted schedule runs on the quarter hour (:00, :15, :30, :45). Say so only while it is
    // demonstrably running (a finished pass in the last 30 minutes).
    const beat = await storeBeat("watch");
    if (beat && now - beat < 1800) {
      const mins = Math.max(1, Math.ceil((900 - (now % 900)) / 60));
      next = ` Next check in about ${mins} minute${mins === 1 ? "" : "s"}.`;
    }
  }
  let status: string, tone: string;
  if (lock.fallbackDone) { status = "Released on its end date: everything left went to the recipient."; tone = "released"; }
  else if (newest?.r.outcome === Outcome.WITHHELD) {
    status = staged ? STAGED_STATUS : plainHeldBack(REASON_LABEL[newest.r.reason as Reason], newest.ev?.review?.headline);
    tone = "withheld";
  } else if (earned > 0 && lastEarned) { status = `${earned} of ${m} price targets met. ${amt(lock.tranches[lastEarned.tranche])} tokens released on ${fmtDate(new Date(lastEarned.recordedTs * 1000).toISOString())}.`; tone = "earned"; }
  else { status = `Locked. ${earned} of ${m} price targets met.${next}`; tone = "waiting"; }

  const decision = ({ r, ev }: (typeof newestFirst)[number]) => {
    const name = Outcome[r.outcome];
    const reason = REASON_LABEL[r.reason as Reason];
    const why = plainWhy(reason, ev?.explanation ?? "");
    return (
      <li className="p-dec" key={r.seq}>
        <div className="p-dec-top">
          <span className={`p-status ${outcomeTone(name)}`}><i className="p-dot" aria-hidden="true" />{plainOutcome(name)}</span>
          <span className="p-dec-meta">Price target {r.tranche + 1}: {target(r.tranche)} · {when(r.recordedTs)}</span>
        </div>
        <p className="p-dec-why">{why ?? `${reason}. ${unhyphen(ev?.explanation ?? "")}`}</p>
        {why && <p className="p-exact">The checker&rsquo;s exact words: {reason}. {unhyphen(ev?.explanation ?? "")}</p>}
        {ev?.evidence?.hourMask && <div className="p-strip"><HourStrip mask={ev.evidence.hourMask} label={unhyphen(ev.explanation ?? "")} /><StripLegend mask={ev.evidence.hourMask} /></div>}
        {ev?.source === "replay" && <p className="p-exact">{COPY.replayCardLabel}</p>}
        {ev?.review && <ReviewPanel r={ev.review} title="The agent's review for this decision" />}
        {(ev?.source === "watcher" || ev?.source === "staged") && ev.evidence && (
          <details className="p-more"><summary>The evidence</summary><EvidencePanel e={ev.evidence} pools={meta?.pools} devnet={ev.source === "staged"} teamWallets={meta?.teamWallets?.length} /></details>
        )}
        {ev?.source === "staged" && (
          <p className="p-exact">Real test-network money transfers: <a href={ev.fundingTxs?.fundTeam}>we fund the team wallet</a>, <a href={ev.fundingTxs?.teamFundsBuyers}>the team wallet funds two buyers and a middle wallet</a>, <a href={ev.fundingTxs?.middleFundsBuyer3}>the middle wallet funds the third buyer</a>. The market and trades are made up.</p>
        )}
        <div className="p-dec-links">
          {ev?.tx && <>Written to Solana: <a href={ev.tx}>see it<span aria-hidden="true"> →</span></a> · </>}
          <a href={ex("address", r.address)}>The record on Solana</a>{ev?.source !== "staged" && <> · <form className="p-rerun" method="get" action={`/lock/${address}#rerun`} rel="nofollow"><input type="hidden" name="rerun" value={r.seq} /><button type="submit">Rerun this check</button></form></>}
        </div>
      </li>
    );
  };

  const xs = rule?.milestones.map((ms: any) => ("x" in ms ? ms.x : null)) ?? [];
  const plainRule = rule && xs.length && xs.every((x) => x !== null)
    ? `Release ${lock.tranches.every((t) => t === lock.tranches[0]) ? `${amt(lock.tranches[0])} tokens` : "a share"} each time the price reaches ${xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} and then ${xs[xs.length - 1]}`} times its average from the week before the lock and holds there for ${holdWords(rule.hold_hours)} on trusted markets. That needs at least ${rule.screens.min_traders_24h} traders and ${rule.screens.min_trades_24h} trades, and no more than ${Math.round(rule.screens.max_team_share * 100)}% of the buying from wallets the team funded.`
    : null;

  return (
    <div className="p-page p-lockpage">
      <p className="p-crumb"><Link href="/watcher"><span aria-hidden="true" className="p-back">←</span>The watcher</Link></p>
      {created && (
        <div className="p-banner" role="status">
          <p><b>Locked. Your lock is live on Solana&rsquo;s test network.</b>{meta?.createdBy === "wallet" && <> Your wallet owns it. Payouts go straight to it.</>}{sig && <> <a href={ex("tx", sig)}>View the transaction</a></>}</p>
        </div>
      )}
      {released === "1" && <div className="p-banner" role="status"><p><b>Released.</b> The end date passed, so everything still locked went to the recipient. No approval was needed.</p></div>}
      {released === "0" && <div className="p-banner bad" role="alert"><p><b>Not released.</b> The release transaction failed on Solana&rsquo;s test network. Try again in a minute.</p></div>}

      <header className="p-top">
        <p className="p-kicker">{meta?.createdBy === "wallet" ? walletTitle(meta?.token, address) : LOCK_PLAIN[address]?.header ?? plainTitle(meta?.title) ?? `Lock ${short(address)}`}</p>
        <h1 className={`p-statusline ${tone}`}>{status}</h1>
        {reviewHref && <p className="p-ai"><Link href={reviewHref}>{AI_REVIEW_LINK}<span aria-hidden="true"> →</span></Link></p>}
        {meta?.createdBy === "wallet" && meta?.owner && <p className="p-owned"><i className="p-dot locked" aria-hidden="true" />Owned by wallet <a className="mono" href={ex("address", meta.owner)}>{short(meta.owner)}</a></p>}
        {!lock.fallbackDone && <p className="p-lede">Anything not paid out is released on {when(lock.fallbackTs)}. After that, anyone can release it.</p>}
        {staged ? <p className="p-label p-label-strong">{STAGED_LABEL}</p> : (LOCK_PLAIN[address]?.label ?? meta?.label) && <p className="p-label">{LOCK_PLAIN[address]?.label ?? meta?.label}</p>}
        {notUserCaption(meta?.token) && !/doesn’t use Cerberus/.test(LOCK_PLAIN[address]?.label ?? "") && <p className="p-label"><strong>{notUserCaption(meta?.token)}.</strong></p>}
        <p className="p-share">Share this lock: wallets and apps that support Solana Actions can show its status from this link. After the end date, anyone can release it from there, with no SOL needed, and the tokens go to the recipient. <span aria-hidden="true">·</span> <a href={`/api/locks/${address}`} rel="nofollow">Status feed (JSON)<span aria-hidden="true"> →</span></a></p>
      </header>

      <nav aria-label="On this page"><ul className="p-jump">
        <li><a href="#targets">Price targets</a></li>
        <li><a href="#decisions">Decisions</a></li>
        <li><a href="#who-signs">Who signs?</a></li>
        <li><a href="#rule">The rule</a></li>
      </ul></nav>

      <section className="p-sec" aria-labelledby="targets">
        <h2 id="targets" className="p-h2">Price targets</h2>
        <table className="p-log p-targets">
          <thead><tr><th scope="col">Target</th><th scope="col">Share</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {lock.tranches.map((t, i) => {
              const rel = lock.releasedMask & (1 << i);
              const last = [...v.verdicts].reverse().find((r) => r.tranche === i);
              const byDate = rel && lock.fallbackDone && !(last?.outcome === Outcome.EARNED);
              const [txt, tn] = rel ? (byDate ? ["Released on its end date", "released"] : ["Met, paid out", "earned"]) : last?.outcome === Outcome.WITHHELD ? ["Held back", "withheld"] : ["Waiting", "waiting"];
              return (
                <tr key={i}>
                  <td data-label="Target" className="p-tgt"><b>{i + 1}.</b> {target(i)}</td>
                  <td data-label="Share">{amt(t)} tokens{meta?.standIn ? " (test token)" : ""}</td>
                  <td data-label="Status"><span className={`p-status ${tn}`}><i className="p-dot" aria-hidden="true" />{txt}</span>{rel && !byDate && last ? <span className="p-sub"> {when(last.recordedTs)}</span> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="p-sec" aria-labelledby="decisions">
        <h2 id="decisions" className="p-h2">Every decision, newest first</h2>
        {lastRun && <p className="p-intro">Last check: {when(lastRun.at)}. {plainOutcome(lastRun.outcome)}. {lastRun.tx ? "Written to Solana." : "Noted here only: same decision as the last one written."} <Link href="/watcher">The watcher</Link></p>}
        {reviewHref && <p className="p-intro p-ai-in"><Link href={reviewHref}>{AI_REVIEW_LINK}<span aria-hidden="true"> →</span></Link></p>}
        {v.verdicts.length === 0 && <p className="p-intro">No decisions yet. The checker writes one here each time it judges a price target, including &ldquo;not yet&rdquo;.</p>}
        <ol className="p-decs">{newestFirst.slice(0, SHOWN).map(decision)}</ol>
        {newestFirst.length > SHOWN && (
          <details className="p-more"><summary>{newestFirst.length - SHOWN} earlier decision{newestFirst.length - SHOWN === 1 ? "" : "s"}</summary><ol className="p-decs">{newestFirst.slice(SHOWN).map(decision)}</ol></details>
        )}
        {rerunResult && (
          <div className="p-warn" id="rerun">
            <h3 className="p-h3">Rerun: {rerunResult.outcome}</h3>
            <p>{rerunResult.explanation}</p>
            {rerunResult.mask && <><HourStrip mask={rerunResult.mask} label={rerunResult.explanation} /><StripLegend mask={rerunResult.mask} /></>}
            <p><span className={`tag ${rerunResult.matches ? "ok" : ""}`}>{rerunResult.matches ? "Matches the recorded decision" : "Differs from the recorded decision"}</span></p>
            <p className="p-exact">{COPY.rerunLabel} {COPY.attribution}.</p>
          </div>
        )}
        <p className="p-foot">Solana&rsquo;s record holds only the decision and its reason, never a price. <a href={COPY.attributionUrl}>{COPY.attribution}</a>.</p>
      </section>

      {liveReview && (
        <section className="p-sec">
          <h2 className="p-h2">The agent&rsquo;s latest review</h2>
          <p className="p-intro">The watcher has the agent review this token after the hold window runs. It can hold a share back, never release one.</p>
          {newest && newest.r.recordedTs - liveReview.at >= 3600 && <p className="p-exact">This review ran at {when(liveReview.at)}, {gapWords(newest.r.recordedTs - liveReview.at)} before the numbers above.</p>}
          <ReviewPanel r={liveReview} title="The agent's latest review of this token" />
        </section>
      )}

      <section className="p-sec" aria-labelledby="who-signs">
        <h2 id="who-signs" className="p-h2">Who signs?</h2>
        <dl className="p-rows">
          <dt>Who approves early payouts</dt><dd>Cerberus&rsquo;s checker (approval key <a href={ex("address", config.checker.toBase58())}>{short(config.checker.toBase58())}</a>)</dd>
          <dt>Changing the approval key</dt><dd>Waits 48 hours, in public, before it applies. {config.pendingChecker ? `A change is pending; it can apply after ${when(config.pendingAfter)}.` : "No change pending."}</dd>
          <dt>Payouts paused</dt><dd>{config.paused ? "Yes (the end date still applies)" : "No"}</dd>
          <dt>End date</dt><dd>{when(lock.fallbackTs)}. After it, anyone can release everything left, with no approval.{lock.fallbackDone ? " Done: released on its end date." : ""}
            {now >= lock.fallbackTs && !lock.fallbackDone && (
              <form action={releaseNow} className="p-release"><input type="hidden" name="lock" value={address} /><button className="button" type="submit">Release after the date (anyone)</button></form>
            )}</dd>
          <dt>Who receives the tokens</dt><dd><a href={ex("address", lock.recipient.toBase58())}>{short(lock.recipient.toBase58())}</a>{lock.recipient.equals(lock.owner) ? (meta?.createdBy === "wallet" ? " (the wallet that owns the lock)" : " (our demo wallet, standing in for the team)") : ""}</dd>
          <dt>Can the program change?</dt><dd>{v.upgradeAuthority ? "Yes, in this test version. A real launch would lock it." : <>No: no one can change the program, us included. Its upgrade key was removed on 13 Dec 2026 (<a href={ex("tx", "2Kh8nfedo5rrCeuUHeJvkr8b1a1A6wjyi8cQ9jaDcAr5ShVzEq7y9FAnW3KWUy6reaui8d1NgGfHPJRUncid6Xko")}>record</a>).</>}</dd>
        </dl>
      </section>

      <section className="p-sec" aria-labelledby="rule">
        <h2 id="rule" className="p-h2">The rule</h2>
        {plainRule && <p className="p-rule">{plainRule}</p>}
        {rule ? (
          <>
            <p><span className={`tag ${ruleOk ? "ok" : ""}`}>{ruleOk ? "Fingerprint matches the one written into the lock" : "Fingerprint does NOT match the lock"}</span></p>
            <details className="p-more p-exactrule">
              <summary>Exact rule details</summary>
              {meta?.teamWallets && <><h3 className="p-h3">Team wallets checked</h3>{meta.teamWallets.length === 0 ? <p className="p-quiet">None listed or found.</p> : <ul className="p-team">{meta.teamWallets.map((t: any) => <li key={t.address}><a href={staged ? ex("address", t.address) : `https://solscan.io/account/${t.address}`}>{short(t.address)}</a> ({t.source})</li>)}</ul>}</>}
              <p className="p-quiet">Fingerprint (sha256 of this exact text): <span className="mono">{hashHex}</span>. {staged ? "This rule points at an invented market, so it can't be run again on CoinGecko data." : "Anyone with a CoinGecko key can run the checker again on this rule."}</p>
              <pre className="rule">{JSON.stringify(rule, null, 2)}</pre>
            </details>
          </>
        ) : <p className="p-quiet">This lock&rsquo;s rule hasn&rsquo;t been published here. Its fingerprint is <span className="mono">{hashHex}</span>.</p>}
        <p className="p-foot"><a href={ex("address", address)}>This lock on Solana Explorer</a> · <a href={COPY.attributionUrl}>{COPY.attribution}</a></p>
        <div className="p-badge-row">
          <img src={`/badge/${address}`} alt={`${COPY.name} badge: ${earned} of ${m} price targets met`} height={20} />
          <span>Badge for this lock: <span className="mono">/badge/{short(address)}</span></span>
        </div>
      </section>
    </div>
  );
}
