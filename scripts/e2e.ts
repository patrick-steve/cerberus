// Riskiest step, end to end on devnet:
//   1. one lock created (devnet test token standing in for the real token, 4 tranches, fallback date),
//   2. one verdict computed from real CoinGecko data by the deterministic checker and signed,
//   3. the verdict recorded onchain; if EARNED, exactly that tranche is released.
// Usage: tsx scripts/e2e.ts <case.json>
// Prints outcome, reason and plain-word explanation only: never a price.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { conn, loadKeypair, send, readAccount, explorerAddr } from "../lib/chain/devnet";
import { PROGRAM_ID, configPda, initConfigIx, decodeConfig, lockPda, createLockIx, decodeLock, verdictMessage, ed25519Ix, recordVerdictIx, verdictPda, decodeVerdict, Outcome } from "../lib/chain/program";
import { checkerPublicKey, signVerdict } from "../lib/checker/signer";
import { Rule, DEFAULT_SCREENS, ruleHash, validateRule, canonicalRule } from "../lib/checker/rule";
import { check, publicEvidence } from "../lib/checker/check";
import { explain, REASON_LABEL } from "../lib/checker/reasons";
import { stats } from "../lib/checker/cg";

interface Case {
  label: string; // e.g. "ZEC (wrapped), Sep 2026"
  mint: string;
  pools: string[];
  start: string; // ISO; replay: when the lock is treated as created
  baseline: [string, string];
  holdHours: number;
  milestones: number[]; // multiples of baseline
  checkAt: string; // ISO window end T for tranche 0
}

const ts = (s: string) => Math.floor(Date.parse(s) / 1000);
const c: Case = JSON.parse(readFileSync(process.argv[2], "utf8"));
const payer = loadKeypair();
const owner = payer; // the team, in this test
const now = Math.floor(Date.now() / 1000);
const out: any = { case: c.label, program: PROGRAM_ID.toBase58(), steps: [] };
const log = (k: string, v: any) => { out.steps.push({ [k]: v }); console.log(k, typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))); };

// ---- 0. config (once): pin the checker key
const checker = checkerPublicKey(true);
let confData = await readAccount(configPda(), (d) => true, 1);
if (!confData) {
  const r = await send([initConfigIx(payer.publicKey, checker)], [payer]);
  log("init_config", r.explorer);
  confData = await readAccount(configPda());
}
const conf = decodeConfig(confData!);
if (!conf.checker.equals(checker)) throw new Error("pinned checker differs from local checker key");
log("checker_pinned", conf.checker.toBase58());

// ---- 1. the rule (replay mode: windows are in the past and labelled as a replay)
const rule: Rule = {
  v: 1, network: "solana", mint: c.mint, pools: c.pools, start: ts(c.start), mode: "replay",
  baseline: { start: ts(c.baseline[0]), end: ts(c.baseline[1]) }, hold_hours: c.holdHours,
  milestones: c.milestones.map((x) => ({ x })), screens: DEFAULT_SCREENS, team_wallets: [],
  fallback_ts: now + 365 * 86400,
};
const problems = validateRule(rule);
if (problems.length) throw new Error("rule invalid: " + problems.join("; "));
const hash = ruleHash(rule);
log("rule_hash", hash.toString("hex"));

// ---- 2. devnet test token standing in for the real one, and the lock
const DEC = 6;
const mint = await createMint(conn, payer, payer.publicKey, null, DEC);
const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payer, mint, owner.publicKey);
const TOTAL = 40_000_000n * 10n ** BigInt(DEC); // "40% of supply" in the story; 4 tranches of 25%
await mintTo(conn, payer, mint, ownerAta.address, payer, TOTAL);
const recipient = owner.publicKey; // self-lock, as in 58 of 66 readable Streamflow triggers
const id = BigInt(now);
const lock = lockPda(owner.publicKey, mint, id);
const vault = getAssociatedTokenAddressSync(mint, lock, true);
const n = c.milestones.length;
const amounts = Array.from({ length: n }, () => TOTAL / BigInt(n));
const createRes = await send(
  [
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, vault, lock, mint),
    createLockIx({ owner: owner.publicKey, mint, id, recipient, ruleHash: hash, fallbackTs: BigInt(rule.fallback_ts), amounts, vaultToken: vault, ownerToken: ownerAta.address }),
  ],
  [payer],
);
log("create_lock", { ok: createRes.ok, tx: createRes.explorer, lock: explorerAddr(lock), err: createRes.err });
if (!createRes.ok) { console.log(createRes.logs.join("\n")); process.exit(1); }
const lockState = decodeLock((await readAccount(lock))!);
log("locked", { tranches: lockState.tranches.length, vault: (await getAccount(conn, vault)).amount.toString() });

// ---- 3. the checker, on real CoinGecko data
const T = ts(c.checkAt);
const v = await check(rule, 0, T);
const sentence = explain(v.reason, v.evidence);
log("verdict", { outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: sentence });
log("evidence", publicEvidence(v.evidence));
log("coingecko_calls", { ...stats });

// ---- 4. sign and record
const seq = lockState.verdictSeq;
const msg = verdictMessage({
  lock, seq, tranche: 0, outcome: v.outcome, reason: v.reason, ruleHash: hash, recipient,
  amount: v.outcome === Outcome.EARNED ? amounts[0] : 0n, windowEnd: BigInt(T), expiry: BigInt(now + 600),
});
const sig = signVerdict(msg);
const recipientAta = getAssociatedTokenAddressSync(mint, recipient);
const before = (await getAccount(conn, recipientAta)).amount;
const rec = await send([ed25519Ix(checker, msg, sig), recordVerdictIx({ submitter: payer.publicKey, lock, seq, vaultToken: vault, recipientToken: recipientAta })], [payer]);
log("record_verdict", { ok: rec.ok, tx: rec.explorer, err: rec.err, cu: rec.computeUnits, logs: rec.logs.filter((l) => /VERDICT|REJECT/.test(l)) });
const recData = await readAccount(verdictPda(lock, seq));
const after = (await getAccount(conn, recipientAta, "confirmed")).amount;
const lockAfter = decodeLock((await readAccount(lock, (d) => !!d && decodeLock(d).verdictSeq > seq))!);
log("onchain_record", recData ? { ...decodeVerdict(recData), signature: undefined, lock: lock.toBase58(), submitter: undefined } : null);
log("released_to_recipient", (after - before).toString());
log("lock_after", { releasedMask: lockAfter.releasedMask, verdictSeq: lockAfter.verdictSeq, vault: (await getAccount(conn, vault)).amount.toString() });

mkdirSync("runs", { recursive: true });
const file = `runs/e2e-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
out.rule = JSON.parse(canonicalRule(rule));
writeFileSync(file, JSON.stringify(out, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2));
console.log("saved", file);
