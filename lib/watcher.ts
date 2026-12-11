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
import { storeGet, storePut, storeList, keys } from "./store";
import { canonicalRule, Rule } from "./checker/rule";
import { check, publicEvidence } from "./checker/check";
import { explain, REASON_LABEL, Reason } from "./checker/reasons";

const RECORD_EVERY = 6 * 3600;
const MIN_SOL = 0.03;

export interface RunEntry {
  id: string; at: number; lock: string; title: string; tranche: number | null;
  outcome: string; reason: string; explanation: string; action: string; tx: string | null;
}

function log(e: Omit<RunEntry, "id">): RunEntry {
  const id = `${new Date(e.at * 1000).toISOString().replace(/[:.]/g, "-")}-${e.lock.slice(0, 6)}-${e.tranche ?? "x"}`;
  const r = { id, ...e };
  storePut(keys.run(id), r);
  return r;
}

export function watchedLocks(): string[] {
  return storeList("locks").map((k) => k.slice("locks/".length)).filter((a) => storeGet(keys.lockMeta(a))?.watch === true);
}

export async function watchOnce(only?: string[]): Promise<RunEntry[]> {
  const out: RunEntry[] = [];
  for (const address of only ?? watchedLocks()) {
    const meta = storeGet(keys.lockMeta(address)) ?? {};
    const title = meta.title ?? address.slice(0, 8);
    const now = Math.floor(Date.now() / 1000);
    const base = { at: now, lock: address, title };
    let v = await readLock(address).catch(() => null);
    if (!v) { out.push(log({ ...base, tranche: null, outcome: "—", reason: "Lock not readable", explanation: "Devnet didn't return this lock; will try again next pass.", action: "none", tx: null })); continue; }
    const key = new PublicKey(address);
    const n = v.lock.tranches.length;
    const all = (1 << n) - 1;
    if ((v.lock.releasedMask & all) === all || v.lock.fallbackDone) continue; // nothing left to judge

    if (now >= v.lock.fallbackTs) {
      const r = await releaseAfterDate(key, v.lock);
      out.push(log({ ...base, tranche: null, outcome: "Released by date", reason: "Date reached", explanation: "The lock's date has passed, so everything still locked went to the recipient. No checker signature was needed.", action: r.ok ? "released" : `release failed: ${JSON.stringify(r.err)}`, tx: r.ok ? r.explorer : null }));
      continue;
    }

    const hashHex = v.lock.ruleHash.toString("hex");
    const rule = storeGet<Rule>(keys.rule(hashHex));
    if (!rule || createHash("sha256").update(canonicalRule(rule)).digest("hex") !== hashHex) {
      out.push(log({ ...base, tranche: null, outcome: "—", reason: "Rule missing", explanation: "This lock's rule isn't published, so it can't be checked.", action: "none", tx: null }));
      continue;
    }
    if (rule.mode !== "live") continue; // replay locks are judged once, at creation
    // The hold window can never start before the lock itself existed.
    const effective: Rule = { ...rule, start: Math.max(rule.start, v.lock.createdTs) };
    const T = now - (now % 60);

    for (let t = 0; t < n; t++) {
      if (v.lock.releasedMask & (1 << t)) continue;
      const verdict = await check(effective, t, T, now);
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
            storePut(keys.verdict(address, v.lock.verdictSeq), {
              lock: address, seq: v.lock.verdictSeq, tranche: t, outcome: Outcome[verdict.outcome], reason: REASON_LABEL[verdict.reason as Reason],
              explanation: sentence, evidence: publicEvidence(verdict.evidence), tx, checkedAt: T, windowEnd: T, source: "watcher",
            });
            v = (await readLock(address))!; // seq moved on
          } else action = `record failed: ${JSON.stringify(r.err)}`;
        }
      }
      out.push(log({ ...base, tranche: t, outcome: Outcome[verdict.outcome], reason: REASON_LABEL[verdict.reason as Reason], explanation: sentence, action, tx }));
      if (verdict.outcome !== Outcome.EARNED) break; // higher milestones can't hold if this one didn't
    }
  }
  return out;
}

export function runLog(limit = 100): RunEntry[] {
  return storeList("runs").slice(-limit).reverse().map((k) => storeGet<RunEntry>(k)!).filter(Boolean);
}
