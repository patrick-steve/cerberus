// Create a devnet lock for a drafted rule. Devnet can't hold the real token, so the lock holds a
// stand-in devnet token, one slice per milestone; the rule, data and verdicts are real.
import { createHash } from "node:crypto";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { conn, loadKeypair, send } from "./devnet";
import { lockPda, createLockIx } from "./program";
import { canonicalRule, Rule, validateRule } from "../checker/rule";
import { storePut, storeList, storeGetMany, keys } from "../store";
import type { PoolReview } from "../checker/pools";
import type { TeamWallet } from "../checker/team";

const DEC = 6;
const SLICE = 1_000_000n * 10n ** BigInt(DEC);

export async function createDevnetLock(rule: Rule, meta: { title: string; token: string; label: string; milestoneWords: string[]; pools: PoolReview[]; team: TeamWallet[]; watch: boolean; createdBy?: string }) {
  const problems = validateRule(rule);
  if (problems.length) throw new Error(problems.join("; "));
  const payer = loadKeypair();
  const hash = createHash("sha256").update(canonicalRule(rule)).digest();
  const standIn = await createMint(conn, payer, payer.publicKey, null, DEC);
  const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payer, standIn, payer.publicKey);
  await mintTo(conn, payer, standIn, ownerAta.address, payer, SLICE * BigInt(rule.milestones.length));
  const id = BigInt(Date.now());
  const lock = lockPda(payer.publicKey, standIn, id);
  const vault = getAssociatedTokenAddressSync(standIn, lock, true);
  const r = await send([
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, vault, lock, standIn),
    createLockIx({ owner: payer.publicKey, mint: standIn, id, recipient: payer.publicKey, ruleHash: hash, fallbackTs: BigInt(rule.fallback_ts), amounts: rule.milestones.map(() => SLICE), vaultToken: vault, ownerToken: ownerAta.address }),
  ], [payer]);
  if (!r.ok) throw new Error(`create failed: ${JSON.stringify(r.err)}`);
  await storePut(keys.rule(hash.toString("hex")), rule);
  await storePut(keys.lockMeta(lock.toBase58()), {
    lock: lock.toBase58(), title: meta.title, token: meta.token, mode: rule.mode, standIn: true, watch: meta.watch, label: meta.label,
    milestoneWords: meta.milestoneWords, teamWallets: meta.team, pools: meta.pools.filter((p) => p.kept).map(({ address, name, dex }) => ({ address, name, dex })),
    poolsLeftOut: meta.pools.filter((p) => !p.kept).length, createTx: r.explorer, ruleHash: hash.toString("hex"), createdBy: meta.createdBy ?? "script", createdAt: Math.floor(Date.now() / 1000),
  });
  return { lock: lock.toBase58(), tx: r.explorer, hash: hash.toString("hex") };
}

/** Locks created from the web page in the last hour: caps how fast the demo wallet can be spent. */
export async function webLocksLastHour() {
  const now = Math.floor(Date.now() / 1000);
  return (await storeGetMany(await storeList("locks"))).filter((m) => m?.createdBy === "web" && now - (m.createdAt ?? 0) < 3600).length;
}
