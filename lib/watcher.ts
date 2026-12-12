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
import { reviewToken, saveReview, latestReview, Review, REVIEW_LIMITS } from "./reviewer";

const RECORD_EVERY = 6 * 3600;
const MIN_SOL = 0.03;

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

/** One guarded pass: skipped (null) when another watcher holds the lease, so the PC watcher,
 *  the hosted schedule and the daily cron never write the same decision twice. */
export async function watchOnce(only?: string[]): Promise<RunEntry[] | null> {
  const release = await storeLease("watch", 600);
  if (!release) return null;
  try {
    const out = await watchPass(only);
    await storeTouch("watch", Math.floor(Date.now() / 1000));
    return out;
  } finally {
    await release();
  }
}

async function watchPass(only?: string[]): Promise<RunEntry[]> {
  const out: RunEntry[] = [];
  for (const address of only ?? (await watchedLocks())) {
    const meta = (await storeGet(keys.lockMeta(address))) ?? {};
    const title = meta.title ?? address.slice(0, 8);
    const now = Math.floor(Date.now() / 1000);
    const base = { at: now, lock: address, title };
    let v = await readLock(address).catch(() => null);
    if (!v) { out.push(await log({ ...base, tranche: null, outcome: "—", reason: "Lock not readable", explanation: "Devnet didn't return this lock; will try again next pass.", action: "none", tx: null })); continue; }
    const key = new PublicKey(address);
    const n = v.lock.tranches.length;
    const all = (1 << n) - 1;
    if ((v.lock.releasedMask & all) === all || v.lock.fallbackDone) continue; // nothing left to judge

    if (now >= v.lock.fallbackTs) {
      const r = await releaseAfterDate(key, v.lock);
      out.push(await log({ ...base, tranche: null, outcome: "Released by date", reason: "Date reached", explanation: "The lock's date has passed, so everything still locked went to the recipient. No checker signature was needed.", action: r.ok ? "released" : `release failed: ${JSON.stringify(r.err)}`, tx: r.ok ? r.explorer : null }));
      continue;
    }

    const hashHex = v.lock.ruleHash.toString("hex");
    const rule = await storeGet<Rule>(keys.rule(hashHex));
    if (!rule || createHash("sha256").update(canonicalRule(rule)).digest("hex") !== hashHex) {
      out.push(await log({ ...base, tranche: null, outcome: "—", reason: "Rule missing", explanation: "This lock's rule isn't published, so it can't be checked.", action: "none", tx: null }));
      continue;
    }
    if (rule.mode !== "live") continue; // replay locks are judged once, at creation
    // The hold window can never start before the lock itself existed.
    const effective: Rule = { ...rule, start: Math.max(rule.start, v.lock.createdTs) };
    const T = now - (now % 60);

    for (let t = 0; t < n; t++) {
      if (v.lock.releasedMask & (1 << t)) continue;
      const verdict = await check(effective, t, T, now);
      // The agent reviewer: only once the window has run, and it can only hold a slice back.
      let review: Review | null = null, fresh = false, agentChanged = false;
      if (agentAvailable() && verdict.reason !== Reason.WINDOW_NOT_ELAPSED && verdict.reason !== Reason.DATA_ERROR) {
        const prev = await latestReview(rule.mint);
        const maxAge = verdict.outcome === Outcome.EARNED ? 3600 : REVIEW_LIMITS.watcherEveryHours * 3600;
        if (prev && !prev.error && now - prev.at < maxAge) review = prev;
        else {
          const e = verdict.evidence;
          review = await reviewToken({
            mint: rule.mint, symbol: meta.token, teamWallets: rule.team_wallets,
            pools: (meta.pools ?? rule.pools.map((p: string) => ({ address: p, name: p.slice(0, 6), dex: "" }))).map((p: any) => ({ ...p, kept: true, why: "counted by the fixed checks" })),
            deterministic: `${explain(verdict.reason, e)} Traders: ${e.traders24h ?? "n/a"} wallets made ${e.trades24h ?? "n/a"} trades in the latest ${e.tradeCoverageHours ?? "n/a"} hours of trades. Team-linked share of buying: ${e.teamBuyShare === null ? "n/a" : Math.round(e.teamBuyShare * 100) + "%"} (top 10 buyers, 2 hops, 30 days).`,
          }, { context: "watcher", lock: address });
          await saveReview(review); fresh = true;
        }
        if (verdict.outcome === Outcome.EARNED && review.withhold) {
          verdict.outcome = Outcome.WITHHELD; verdict.reason = Reason.AGENT_FLAGGED; agentChanged = true;
        }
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
  return out;
}

export async function runLog(limit = 100): Promise<RunEntry[]> {
  const ks = (await storeList("runs")).slice(-limit).reverse();
  return (await storeGetMany<RunEntry>(ks)).filter((e): e is RunEntry => !!e);
}
