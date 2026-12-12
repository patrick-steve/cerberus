// Create a devnet lock whose rule watches a real Solana token live, and hand it to the watcher.
// The lock holds a stand-in devnet token (devnet can't hold the real one); the rule, data and
// verdicts are real. Usage:
//   tsx scripts/create-live-lock.ts <mint> <label> <holdHours> <x1,x2,...> [fallbackMinutes]
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { loadEnv } from "../lib/env";
import { conn, loadKeypair, send } from "../lib/chain/devnet";
import { lockPda, createLockIx } from "../lib/chain/program";
import { choosePools } from "../lib/checker/pools";
import { teamSet } from "../lib/checker/team";
import { canonicalRule, DEFAULT_SCREENS, Rule, validateRule } from "../lib/checker/rule";
import { storePut, keys } from "../lib/store";

loadEnv();
const [mint, label, hh, xs, fbMin] = process.argv.slice(2);
const payer = loadKeypair();
const now = Math.floor(Date.now() / 1000);
const start = now - (now % 60);
const pools = await choosePools(mint, start - 8 * 86400);
const team = await teamSet(mint);
const milestones = xs.split(",").map((x) => ({ x: Number(x) }));
const fallback = fbMin ? start + Number(fbMin) * 60 : start + 30 * 86400;
const rule: Rule = {
  v: 1, network: "solana", mint, pools: pools.map((p) => p.address), start, mode: "live",
  baseline: { start: start - 7 * 86400, end: start }, hold_hours: Number(hh), milestones,
  screens: DEFAULT_SCREENS, team_wallets: team.map((t) => t.address), fallback_ts: fallback,
};
const problems = validateRule(rule);
if (problems.length) throw new Error(problems.join("; "));
const hash = createHash("sha256").update(canonicalRule(rule)).digest();

const DEC = 6, SLICE = 1_000_000n * 10n ** BigInt(DEC);
const standIn = await createMint(conn, payer, payer.publicKey, null, DEC);
const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payer, standIn, payer.publicKey);
await mintTo(conn, payer, standIn, ownerAta.address, payer, SLICE * BigInt(milestones.length));
const id = BigInt(now);
const lock = lockPda(payer.publicKey, standIn, id);
const vault = getAssociatedTokenAddressSync(standIn, lock, true);
const r = await send([
  createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, vault, lock, standIn),
  createLockIx({ owner: payer.publicKey, mint: standIn, id, recipient: payer.publicKey, ruleHash: hash, fallbackTs: BigInt(fallback), amounts: milestones.map(() => SLICE), vaultToken: vault, ownerToken: ownerAta.address }),
], [payer]);
if (!r.ok) throw new Error(`create failed: ${JSON.stringify(r.err)} ${r.logs.slice(-4).join(" | ")}`);
await storePut(keys.rule(hash.toString("hex")), rule);
await storePut(keys.lockMeta(lock.toBase58()), {
  lock: lock.toBase58(), title: `${label} live lock`, token: label, mode: "live", standIn: true, watch: true,
  label: `Live rule on ${label}, judged by the watcher on CoinGecko data as it comes in. The lock holds a stand-in devnet token: no ${label} tokens move.${Number(hh) < 168 ? ` Demo setting: a ${hh}-hour hold window instead of 7 days, so a full cycle fits in the judging period.` : ""}`,
  milestoneWords: milestones.map((m) => `${m.x}× its average over the week before the lock`),
  teamWallets: team, pools: pools.map((p) => ({ address: p.address, name: p.name, dex: p.dex })),
  createTx: r.explorer, ruleHash: hash.toString("hex"),
});
console.log("lock", lock.toBase58(), "tx", r.explorer, "pools", pools.length, "team", team.length);
