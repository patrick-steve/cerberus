// The watcher: on each pass, for every lock it is asked to watch, it judges the next milestones
// from CoinGecko data, saves the evidence, and acts on chain by itself:
//   - EARNED: signs and records the verdict, which releases the slice in the same transaction;
//   - NOT YET / WITHHELD: records it on chain when the verdict changes or every 6 hours
//     (each record costs rent), and always logs it;
//   - after the lock's date: releases everything still locked (no checker needed).
// Every pass writes one run-log line per decision: time, verdict, reason, transaction link.
import { PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { readLock } from "./chain/read";
import { Outcome } from "./chain/program";
import { recordVerdict, releaseAfterDate, payerSol } from "./chain/submit";
import { storeGet, storeGetMany, storePut, storeList, storeLease, storeTouch, keys } from "./store";
import { canonicalRule, Rule } from "./checker/rule";
import { check, publicEvidence } from "./checker/check";
import { explain, REASON_LABEL, Reason } from "./checker/reasons";
import { agentAvailable } from "./agent";
import { reviewToken, saveReview, latestReview, Review, ReviewContext, REVIEW_LIMITS } from "./reviewer";

const RECORD_EVERY = 6 * 3600;
const MIN_SOL = 0.03;
// The host stops a pass at 300 s. A lock is only started while there is still time to finish it
// (a capped check plus, at worst, an onchain record), and the locks checked longest ago go first,
// so a pass cut short today is picked up by the next one and every pass ends with its heartbeat.
const START_CUTOFF_MS = 150_000;
const CHECK_CAP_MS = 90_000;
const LANES = 3;
const ORDER_KEY = "watch/last-started";

/** The read-only price check, capped. Resolves null if it runs over (the next pass retries). */
async function cappedCheck(...args: Parameters<typeof check>): Promise<Awaited<ReturnType<typeof check>> | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => { timer = setTimeout(() => r(null), CHECK_CAP_MS); });
  try { return await Promise.race([check(...args), late]); }
  finally { clearTimeout(timer); }
}

export interface RunEntry {
  id: string; at: number; lock: string; title: string; tranche: number | null;
  outcome: string; reason: string; explanation: string; action: string; tx: string | null;
  review?: { mint: string; headline: string; conclusion: string; withhold: boolean; confidence: string; tools: number; costUsd: number; at: number; fresh: boolean; changed: boolean };
}

async function log(e: Omit<RunEntry, "id">): Promise<RunEntry> {
  const id = `${new Date(e.at * 1000).toISOString().replace(/[:.]/g, "-")}-${e.lock.slice(0, 6)}-${e.tranche ?? "x"}`;
  const r = { id, ...e };
  await storePut(keys.run(id), r);
  return r;
}

export async function watchedLocks(): Promise<string[]> {
  const ks = await storeList("locks");
  const metas = await storeGetMany(ks);
  return ks.map((k) => k.slice("locks/".length)).filter((_, i) => metas[i]?.watch === true);
}

/** Locks the watcher finished (paid out in full or released on their end date) and stopped watching. */
export async function finishedLocks(): Promise<{ address: string; how: "date" | "earned"; at: number }[]> {
  const ks = await storeList("locks");
  const metas = await storeGetMany<any>(ks);
  return ks.map((k, i) => ({ address: k.slice("locks/".length), f: metas[i]?.finished }))
    .filter((x) => x.f).map((x) => ({ address: x.address, how: x.f.how, at: x.f.at })).sort((a, b) => b.at - a.at);
}

/** One guarded pass: skipped (null) when another watcher holds the lease, so the PC watcher,
 *  the hosted schedule and the daily cron never write the same decision twice. */
export async function watchOnce(only?: string[], opts: { origin?: string } = {}): Promise<RunEntry[] | null> {
  const release = await storeLease("watch", 600);
  if (!release) return null;
  try {
    const out = await watchPass(only, opts);
    await storeTouch("watch", Math.floor(Date.now() / 1000));
    return out;
  } finally {
    await release();
  }
}

async function watchPass(only: string[] | undefined, opts: { origin?: string }): Promise<RunEntry[]> {
  const out: RunEntry[] = [];
  const started = Date.now();
  const lastStarted = (await storeGet<Record<string, number>>(ORDER_KEY)) ?? {};
  const list = only ?? (await watchedLocks()).sort((a, b) => (lastStarted[a] ?? 0) - (lastStarted[b] ?? 0));
  const queue = [...list];
  // Locks are judged LANES at a time: each check spends most of its time waiting on CoinGecko,
  // so this fits every lock in one pass. No lock starts after the cutoff; the rest go first next pass.
  const lane = async () => {
    while (queue.length && Date.now() - started <= START_CUTOFF_MS) await judgeLock(queue.shift()!);
  };
  await Promise.all(Array.from({ length: LANES }, lane));
  return out;

  async function judgeLock(address: string): Promise<void> {
      lastStarted[address] = Math.floor(Date.now() / 1000);
      await storePut(ORDER_KEY, lastStarted);
      const meta = (await storeGet(keys.lockMeta(address))) ?? {};
      const title = meta.title ?? address.slice(0, 8);
      const now = Math.floor(Date.now() / 1000);
      const base = { at: now, lock: address, title };
      let v = await readLock(address).catch(() => null);
      if (!v) { out.push(await log({ ...base, tranche: null, outcome: "—", reason: "Lock not readable", explanation: "Devnet didn't return this lock; will try again next pass.", action: "none", tx: null })); return; }
      const key = new PublicKey(address);
      const n = v.lock.tranches.length;
      const all = (1 << n) - 1;
      if ((v.lock.releasedMask & all) === all || v.lock.fallbackDone) {
        // nothing left to judge: record once how it finished and stop watching it
        if (meta.watch) await storePut(keys.lockMeta(address), { ...meta, watch: false, finished: { how: v.lock.fallbackDone ? "date" : "earned", at: now } });
        return;
      }

      if (now >= v.lock.fallbackTs) {
        const r = await releaseAfterDate(key, v.lock);
        out.push(await log({ ...base, tranche: null, outcome: "Released by date", reason: "Date reached", explanation: "The lock's date has passed, so everything still locked went to the recipient. No checker signature was needed.", action: r.ok ? "released" : `release failed: ${JSON.stringify(r.err)}`, tx: r.ok ? r.explorer : null }));
        return;
      }

      const hashHex = v.lock.ruleHash.toString("hex");
      const rule = await storeGet<Rule>(keys.rule(hashHex));
      if (!rule || createHash("sha256").update(canonicalRule(rule)).digest("hex") !== hashHex) {
        out.push(await log({ ...base, tranche: null, outcome: "—", reason: "Rule missing", explanation: "This lock's rule isn't published, so it can't be checked.", action: "none", tx: null }));
        return;
      }
      if (rule.mode !== "live") return; // replay locks are judged once, at creation
      // The hold window can never start before the lock itself existed.
      const effective: Rule = { ...rule, start: Math.max(rule.start, v.lock.createdTs) };
      const T = now - (now % 60);

      for (let t = 0; t < n; t++) {
        if (v.lock.releasedMask & (1 << t)) continue;
        const verdict = await cappedCheck(effective, t, T, now);
        if (!verdict) {
          lastStarted[address] = 0; // first in line next pass
          await storePut(ORDER_KEY, lastStarted);
          out.push(await log({ ...base, tranche: t, outcome: "—", reason: SKIPPED_CHECK, explanation: "Market data was too slow to answer this time; the next pass checks this lock first.", action: "none", tx: null }));
          break;
        }
        // The agent reviewer: only once the window has run, and it can only hold a share back.
        let review: Review | null = null, fresh = false, agentChanged = false, reviewPending = false;
        if (agentAvailable() && verdict.reason !== Reason.WINDOW_NOT_ELAPSED && verdict.reason !== Reason.DATA_ERROR) {
          const prev = await latestReview(rule.mint);
          const maxAge = verdict.outcome === Outcome.EARNED ? 3600 : REVIEW_LIMITS.watcherEveryHours * 3600;
          // A failed review is not retried for an hour, so an outage can't run up the bill.
          if (prev && now - prev.at < (prev.error ? Math.max(maxAge, 3600) : maxAge)) review = prev.error ? null : prev;
          else {
            const e = verdict.evidence;
            const ctx: ReviewContext = {
              mint: rule.mint, symbol: meta.token, teamWallets: rule.team_wallets,
              pools: (meta.pools ?? rule.pools.map((p: string) => ({ address: p, name: p.slice(0, 6), dex: "" }))).map((p: any) => ({ ...p, kept: true, why: "counted by the fixed checks" })),
              deterministic: `${explain(verdict.reason, e)} Traders: ${e.traders24h ?? "n/a"} wallets made ${e.trades24h ?? "n/a"} trades in the latest ${e.tradeCoverageHours ?? "n/a"} hours of trades. Team-linked share of buying: ${e.teamBuyShare === null ? "n/a" : Math.round(e.teamBuyShare * 100) + "%"} (top 10 buyers, 2 hops, 30 days).`,
            };
            if (opts.origin && process.env.VERCEL) {
              // On the host a review (1 to 3 minutes) runs in its own request, so this pass stays
              // inside its time limit. Until it lands, an earned slice waits: the agent can only hold back.
              reviewPending = true;
              review = prev && !prev.error ? prev : null;
              await dispatchReview(opts.origin, ctx, address);
            } else {
              review = await reviewToken(ctx, { context: "watcher", lock: address });
              await saveReview(review); fresh = true;
            }
          }
          if (verdict.outcome === Outcome.EARNED && review?.withhold) {
            verdict.outcome = Outcome.WITHHELD; verdict.reason = Reason.AGENT_FLAGGED; agentChanged = true;
          }
        }
        // An earned share is never paid without a finished agent review: while one is running, failed
        // recently, ran out of time or the agent is unavailable, it waits (fails closed). The end date still releases everything.
        if (verdict.outcome === Outcome.EARNED && (reviewPending || !review || review.error || review.cutShort)) {
          const why = reviewPending ? "the agent's review is running"
            : !agentAvailable() ? "the agent reviewer isn't available right now"
            : review?.cutShort ? "the agent's last review ran out of time before it could check everything; it is rerun within the hour"
            : "the agent's last review didn't finish; it is retried within the hour";
          out.push(await log({ ...base, tranche: t, outcome: "Waiting for review", reason: REASON_LABEL[verdict.reason as Reason], explanation: explain(verdict.reason, verdict.evidence),
            action: `not paid yet: the price test passed, and ${why}. The agent can hold the share back, never release it. The next pass decides.`, tx: null }));
          break;
        }
        const sentence = explain(verdict.reason, verdict.evidence);
        const last = [...v.verdicts].reverse().find((r) => r.tranche === t);
        const changed = !last || last.outcome !== verdict.outcome || last.reason !== verdict.reason;
        const due = !last || now - last.recordedTs >= RECORD_EVERY;
        let action = "logged only (same verdict as the last onchain record, under 6 hours ago)";
        let tx: string | null = null;
        if (verdict.outcome === Outcome.EARNED || changed || due) {
          if ((await payerSol()) < MIN_SOL) action = "not recorded: the submitting wallet is low on devnet SOL";
          else {
            const r = await recordVerdict(key, v.lock, { tranche: t, outcome: verdict.outcome, reason: verdict.reason, windowEnd: T });
            if (r.ok) {
              tx = r.explorer;
              action = verdict.outcome === Outcome.EARNED ? "recorded; the slice was released in the same transaction" : "recorded on chain";
              await storePut(keys.verdict(address, v.lock.verdictSeq), {
                lock: address, seq: v.lock.verdictSeq, tranche: t, outcome: Outcome[verdict.outcome], reason: REASON_LABEL[verdict.reason as Reason],
                explanation: sentence, evidence: publicEvidence(verdict.evidence), tx, checkedAt: T, windowEnd: T, source: "watcher",
                review: review ?? undefined,
              });
              v = (await readLock(address))!; // seq moved on
            } else action = `record failed: ${JSON.stringify(r.err)}`;
          }
        }
        out.push(await log({ ...base, tranche: t, outcome: Outcome[verdict.outcome], reason: REASON_LABEL[verdict.reason as Reason], explanation: sentence, action, tx,
          review: review ? { mint: review.mint, headline: review.headline, conclusion: review.conclusion, withhold: review.withhold, confidence: review.confidence, tools: review.steps.length, costUsd: review.usage.costUsd, at: review.at, fresh, changed: agentChanged } : undefined }));
        if (verdict.outcome !== Outcome.EARNED) break; // higher milestones can't hold if this one didn't
      }
  }
}

/** Hand the review to /api/watch/review through QStash (no retries, so a review is paid for once).
 *  At most one hand-off per token every 15 minutes. */
async function dispatchReview(origin: string, ctx: ReviewContext, lock: string) {
  const token = process.env.QSTASH_TOKEN, secret = process.env.WATCH_SECRET;
  if (!token || !secret) return;
  if (!(await storeLease(`review-dispatch-${ctx.mint}`, 900))) return; // left to expire on purpose
  const base = (process.env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, "");
  await fetch(`${base}/v2/publish/${origin}/api/watch/review`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Upstash-Retries": "0", "Upstash-Timeout": "290s", "Upstash-Forward-Authorization": `Bearer ${secret}` },
    body: JSON.stringify({ ctx, lock }),
  }).then((r) => console.log(`review hand-off for ${ctx.mint}: QStash ${r.status}`), (e) => console.log(`review hand-off for ${ctx.mint} failed: ${(e as Error).message}`));
}

/** A check the watcher started but couldn't finish in time: logged, but it says nothing about where a lock stands. */
export const SKIPPED_CHECK = "Check didn't finish";
export const isSkippedCheck = (e: RunEntry) => e.reason === SKIPPED_CHECK;

export async function runLog(limit = 100): Promise<RunEntry[]> {
  const ks = (await storeList("runs")).slice(-limit).reverse();
  return (await storeGetMany<RunEntry>(ks)).filter((e): e is RunEntry => !!e);
}
