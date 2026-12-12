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
import { runLog } from "@/lib/watcher";
import { redirect } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { releaseAfterDate } from "@/lib/chain/submit";

import { fmtDate } from "@/lib/cases";
import { EvidencePanel } from "@/components/Evidence";

export const dynamic = "force-dynamic";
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
  const lastRun = meta?.watch ? (await runLog(300)).find((e) => e.lock === address) : undefined;
  const ruleOk = !!rule && createHash("sha256").update(canonicalRule(rule)).digest("hex") === hashHex;
  const dec = v.decimals ?? 0;
  const amt = (x: bigint) => (Number(x) / 10 ** dec).toLocaleString("en-US");
  const earned = earnedCount(v);
  const now = Math.floor(Date.now() / 1000);
  const words = (i: number) => meta?.milestoneWords?.[i] ?? (rule ? ("x" in rule.milestones[i] ? `${(rule.milestones[i] as any).x}× the baseline` : "the lock's own target") : `milestone ${i + 1}`);

  let rerunResult: { outcome: string; explanation: string; matches: boolean; mask?: string } | null = null;
  if (rerun !== undefined && rule) {
    const rec = v.verdicts.find((r) => r.seq === Number(rerun));
    if (rec) {
      const r = await check({ ...rule, start: rule.mode === "live" ? Math.max(rule.start, lock.createdTs) : rule.start }, rec.tranche, rec.windowEnd);
      rerunResult = { outcome: COPY.outcome[r.outcome], explanation: explain(r.reason, r.evidence), matches: r.outcome === rec.outcome && r.reason === rec.reason, mask: r.evidence.hourMask };
    }
  }

  const statusCls = (o?: number) => (o === Outcome.EARNED ? "earned" : o === Outcome.WITHHELD ? "withheld" : "");
  const sig = typeof tx === "string" && /^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(tx) ? tx : null;
  const newestFirst = v.verdicts.map((r, vi) => ({ r, ev: verdictEvidence[vi] })).reverse();
  const SHOWN = 3;

  const card = ({ r, ev }: (typeof newestFirst)[number]) => (
    <div className="verdict-card" key={r.seq}>
      <p className="meta">Milestone {r.tranche + 1}: {words(r.tranche)}. Recorded {when(r.recordedTs)}; judged the window ending {when(r.windowEnd)}.</p>
      {ev?.source === "staged" && <p className="staged-label"><strong>{COPY.stagedWithheldLabel}</strong></p>}
      <div className={`verdict ${Outcome[r.outcome].toLowerCase()}`}>{COPY.outcome[r.outcome]}</div>
      <p><strong>{REASON_LABEL[r.reason as Reason]}.</strong> {ev?.explanation ?? ""}</p>
      {ev?.evidence?.hourMask && <><HourStrip mask={ev.evidence.hourMask} label={ev.explanation} /><StripLegend /></>}
      {ev?.source === "replay" && <p className="muted small">{COPY.replayCardLabel}</p>}
      {(ev?.source === "watcher" || ev?.source === "staged") && ev.evidence && <EvidencePanel e={ev.evidence} pools={meta?.pools} devnet={ev.source === "staged"} />}
      {ev?.review && <ReviewPanel r={ev.review} title="The agent's review for this verdict" />}
      {ev?.source === "staged" && (
        <p className="small"><strong>{COPY.stagedWithheldLabel}.</strong> Real devnet funding transfers: <a href={ev.fundingTxs?.fundTeam}>we fund the team wallet</a>, <a href={ev.fundingTxs?.teamFundsBuyers}>the team wallet funds two buyers and a middle wallet</a>, <a href={ev.fundingTxs?.middleFundsBuyer3}>the middle wallet funds the third buyer</a>. The market and trades are synthetic.</p>
      )}
      <p className="links">
        {ev?.tx && <><a href={ev.tx}>The verdict transaction</a> ({COPY.noPriceLabel}) · </>}
        <a href={ex("address", r.address)}>The onchain record</a>{ev?.source !== "staged" && <> · <Link href={`/lock/${address}?rerun=${r.seq}#rerun`}>Rerun this check</Link></>} · {COPY.attribution}
      </p>
    </div>
  );

  return (
    <>
      <p className="crumb"><Link href="/watcher">&lsaquo; The watcher</Link></p>
      {created && (
        <div className="banner" role="status">
          <span className="ok-mark">Confirmed on Solana devnet.</span>
          <p>The lock is created and its rule is written into it.{sig && <> <a href={ex("tx", sig)}>View the transaction</a>.</>} The watcher checks it on its next pass; its first verdict is &ldquo;not yet&rdquo; until the hold window can be over.</p>
        </div>
      )}
      {released === "1" && <div className="banner" role="status"><span className="ok-mark">Released.</span><p>Everything still locked went to the recipient; no checker signature was needed.</p></div>}
      {released === "0" && <div className="banner bad" role="alert"><span className="bad-mark">Not released.</span><p>The release transaction failed on devnet. Try again in a minute.</p></div>}
      <h1 className="title-sm">{meta?.title ?? `Lock ${short(address)}`}</h1>
      <p className="sub">{earned} of {lock.tranches.length} milestones earned. {lock.fallbackDone ? `The release date (${when(lock.fallbackTs)}) has passed and everything not earned has gone to the recipient.` : `Anything not earned is released to the recipient on ${when(lock.fallbackTs)}.`}</p>
      {meta?.label && <p className="muted small">{meta.label}</p>}
      {notUserCaption(meta?.token) && <p className="labels small"><strong>{notUserCaption(meta?.token)}.</strong></p>}
      <div className="badge-row">
        <img src={`/badge/${address}`} alt={`${COPY.name} badge: ${earned} of ${lock.tranches.length} milestones earned`} height={20} />
        <span>Badge for this lock: <span className="mono-addr">/badge/{short(address)}</span></span>
      </div>
      <nav aria-label="On this page"><ul className="jump">
        <li><a href="#milestones">Milestones</a></li>
        <li><a href="#verdicts">Verdicts</a></li>
        <li><a href="#who-signs">Who signs?</a></li>
        <li><a href="#rule">The rule</a></li>
      </ul></nav>

      <h2 id="milestones" className="section-h">Milestones</h2>
      <table className="log stack">
        <thead><tr><th>Milestone</th><th>Slice</th><th>Status</th></tr></thead>
        <tbody>
          {lock.tranches.map((t, i) => {
            const rel = lock.releasedMask & (1 << i);
            const last = [...v.verdicts].reverse().find((r) => r.tranche === i);
            const byDate = rel && lock.fallbackDone && !(last?.outcome === Outcome.EARNED);
            return (
              <tr key={i}>
                <td>{i + 1}. {words(i)}</td>
                <td>{amt(t)} tokens{meta?.standIn ? ` (${COPY.standInLabel})` : ""}</td>
                <td>{rel ? (byDate ? <span className="st">Released by date</span> : <><span className="st earned">Earned</span> {last ? when(last.recordedTs) : ""}</>) : last ? <><span className={`st ${statusCls(last.outcome)}`}>{COPY.outcome[last.outcome]}</span>: {REASON_LABEL[last.reason as Reason]}</> : "Not checked yet"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2 id="verdicts" className="section-h">Verdicts, newest first</h2>
      {lastRun && <p className="muted small">The watcher last checked this lock at {when(lastRun.at)}: {lastRun.outcome.replace("_", " ").toLowerCase()} ({lastRun.reason.toLowerCase()}); {lastRun.tx ? "recorded on chain" : "same verdict as the newest record below, so logged only"}. <Link href="/watcher">Run log</Link></p>}
      {v.verdicts.length === 0 && <p className="muted">No verdicts yet. The checker writes one here each time it judges a milestone, including &ldquo;not yet&rdquo;.</p>}
      {newestFirst.slice(0, SHOWN).map(card)}
      {newestFirst.length > SHOWN && (
        <details className="more"><summary>{newestFirst.length - SHOWN} earlier verdict{newestFirst.length - SHOWN === 1 ? "" : "s"}</summary>{newestFirst.slice(SHOWN).map(card)}</details>
      )}
      {rerunResult && (
        <div className="panel" id="rerun">
          <h3>Rerun: {rerunResult.outcome}</h3>
          <p>{rerunResult.explanation}</p>
          {rerunResult.mask && <HourStrip mask={rerunResult.mask} label={rerunResult.explanation} />}
          <p><span className={`tag ${rerunResult.matches ? "ok" : ""}`}>{rerunResult.matches ? "Matches the recorded verdict" : "Differs from the recorded verdict"}</span></p>
          <p className="muted small">{COPY.rerunLabel} {COPY.attribution}.</p>
        </div>
      )}

      {liveReview && (
        <>
          <h2 className="section-gap">The agent&rsquo;s latest review</h2>
          <p className="muted small">The watcher has the agent review this token after the hold window runs. It can hold a slice back, never release one.</p>
          <ReviewPanel r={liveReview} title="The agent's latest review of this token" />
        </>
      )}

      <h2 id="who-signs" className="section-gap">Who signs?</h2>
      <div className="panel signs">
        <dl className="facts">
          <dt>Checker key</dt><dd><a className="mono-addr" href={ex("address", config.checker.toBase58())}>{config.checker.toBase58()}</a></dd>
          <dt>Changing the checker</dt><dd>{config.pendingChecker ? `A change is pending; it can apply after ${when(config.pendingAfter)}.` : "No change pending. Any change waits 48 hours, in public, before it applies."}</dd>
          <dt>Releases paused</dt><dd>{config.paused ? "Yes (the date below still applies)" : "No"}</dd>
          <dt>Release date</dt><dd>{when(lock.fallbackTs)}. After it, anyone can release everything still locked to the recipient; no checker signature is needed.{lock.fallbackDone ? " Done: released by date." : ""}
            {now >= lock.fallbackTs && !lock.fallbackDone && (
              <form action={releaseNow}><input type="hidden" name="lock" value={address} /><button className="button" type="submit">Release after the date (anyone)</button></form>
            )}</dd>
          <dt>Recipient</dt><dd><a className="mono-addr" href={ex("address", lock.recipient.toBase58())}>{lock.recipient.toBase58()}</a>{lock.recipient.equals(lock.owner) ? " (the team itself)" : ""}</dd>
          <dt>Program</dt><dd>{v.upgradeAuthority ? `${COPY.upgradeableLabel}: upgrade key ${short(v.upgradeAuthority)}` : "Immutable: no one can change the program"}</dd>
          {meta?.teamWallets && <><dt>Team wallets checked</dt><dd>{meta.teamWallets.length === 0 ? "None listed or found." : meta.teamWallets.map((t: any) => <span key={t.address}><a href={meta?.token === "staged" ? ex("address", t.address) : `https://solscan.io/account/${t.address}`}>{short(t.address)}</a> ({t.source}). </span>)}</dd></>}
          <dt>Still locked</dt><dd>{Number(v.vaultBalance ?? 0).toLocaleString("en-US")} tokens{meta?.standIn ? ` (${COPY.standInLabel})` : ""}</dd>
        </dl>
      </div>

      <h2 id="rule" className="section-gap">The rule</h2>
      {rule ? (
        <>
          <p><span className={`tag ${ruleOk ? "ok" : ""}`}>{ruleOk ? "Fingerprint matches the one written into the lock" : "Fingerprint does NOT match the lock"}</span></p>
          <p className="muted small">Fingerprint (sha256 of this exact text): <span className="mono-addr">{hashHex}</span>. {meta?.token === "staged" ? "This rule points at a synthetic market, so it can't be run again on CoinGecko data." : "Anyone with a CoinGecko key can run the checker again on this rule."}</p>
          <pre className="rule">{JSON.stringify(rule, null, 2)}</pre>
        </>
      ) : <p className="muted">This lock&rsquo;s rule hasn&rsquo;t been published here. Its fingerprint is <span className="mono-addr">{hashHex}</span>.</p>}
      <p className="muted small"><a href={ex("address", address)}>This lock on Solana Explorer</a> · {COPY.attribution}</p>
    </>
  );
}
