// One-off: put the USELESS devnet run's rule, lock description and verdict evidence into the store.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { storePut, keys } from "../lib/store";
import { canonicalRule } from "../lib/checker/rule";

const f = readdirSync("runs").filter((x) => x.startsWith("e2e-")).sort().pop()!;
const run = JSON.parse(readFileSync(`runs/${f}`, "utf8"));
const step = (k: string) => run.steps.find((s: any) => k in s)?.[k];
const rule = run.rule;
const hash = createHash("sha256").update(canonicalRule(rule)).digest("hex");
if (hash !== step("rule_hash")) throw new Error("rule hash mismatch");
const lock = step("onchain_record").lock;
await storePut(keys.rule(hash), rule);
await storePut(keys.lockMeta(lock), {
  lock, title: "USELESS replay lock", token: "USELESS", mode: "replay", standIn: true,
  label: "Hypothetical [NAME] rule on USELESS, replayed on CoinGecko data for 4 to 11 Sep 2026. The devnet token stands in for USELESS: no USELESS tokens moved.",
  milestoneWords: ["2× its mid-August average", "4× its mid-August average", "8× its mid-August average", "16× its mid-August average"],
  createTx: step("create_lock").tx, ruleHash: hash,
});
const v = step("verdict");
await storePut(keys.verdict(lock, 0), { lock, seq: 0, tranche: 0, outcome: v.outcome, reason: v.reason, explanation: v.explanation, evidence: step("evidence"), tx: step("record_verdict").tx, checkedAt: rule.start, windowEnd: step("onchain_record").windowEnd, source: "replay" });
console.log("seeded", lock, hash.slice(0, 12));
