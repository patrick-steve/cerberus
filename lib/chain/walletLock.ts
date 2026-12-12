// A lock owned by the team's own wallet. The server makes a test token and gives the wallet one
// slice per price target, then builds the create-lock transaction with the wallet as owner and
// recipient. The server pays the fee and, in the same transaction, sends the wallet exactly the
// rent the program takes from the owner for the lock account, so a fresh devnet wallet works.
// The wallet signs; nothing moves until it does. Payouts go to the wallet.
import { createHash } from "node:crypto";
import { ComputeBudgetProgram, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { conn, loadKeypair } from "./devnet";
import { lockPda, createLockIx, LOCK_LEN, PROGRAM_ID } from "./program";
import { canonicalRule, Rule, validateRule } from "../checker/rule";
import { storeGet, storePut, storeList, storeGetMany, keys } from "../store";

const DEC = 6;
const SLICE = 1_000_000n * 10n ** BigInt(DEC);

export interface PendingWalletLock {
  lock: string; wallet: string; rule: Rule; meta: Record<string, unknown>; message: string; at: number;
}

export async function prepareWalletLock(rule: Rule, wallet: PublicKey, meta: Record<string, unknown>) {
  const problems = validateRule(rule);
  if (problems.length) throw new Error(problems.join("; "));
  const payer = loadKeypair();
  const hash = createHash("sha256").update(canonicalRule(rule)).digest();
  const standIn = await createMint(conn, payer, payer.publicKey, null, DEC);
  const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payer, standIn, wallet);
  await mintTo(conn, payer, standIn, ownerAta.address, payer, SLICE * BigInt(rule.milestones.length));
  const id = BigInt(Date.now());
  const lock = lockPda(wallet, standIn, id);
  const vault = getAssociatedTokenAddressSync(standIn, lock, true);
  // Rent for the lock account, plus the minimum a wallet must keep if it had no SOL before.
  const rent = await conn.getMinimumBalanceForRentExemption(LOCK_LEN);
  const floor = (await conn.getBalance(wallet)) > 0 ? 0 : await conn.getMinimumBalanceForRentExemption(0);
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: wallet, lamports: rent + floor }),
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, vault, lock, standIn),
    createLockIx({ owner: wallet, mint: standIn, id, recipient: wallet, ruleHash: hash, fallbackTs: BigInt(rule.fallback_ts), amounts: rule.milestones.map(() => SLICE), vaultToken: vault, ownerToken: ownerAta.address }),
  );
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
  tx.partialSign(payer);
  const message = tx.serializeMessage().toString("base64");
  const pending: PendingWalletLock = {
    lock: lock.toBase58(), wallet: wallet.toBase58(), rule, at: Math.floor(Date.now() / 1000), message,
    meta: { ...meta, ruleHash: hash.toString("hex") },
  };
  await storePut(`pending/${lock.toBase58()}`, pending);
  return { lock: lock.toBase58(), tx: tx.serialize({ requireAllSignatures: false }).toString("base64") };
}

/** Send the transaction the wallet signed, then publish the lock. Only the prepared message is accepted. */
export async function finishWalletLock(lockAddr: string, signedB64: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(lockAddr)) throw new Error("bad lock address");
  const p = await storeGet<PendingWalletLock>(`pending/${lockAddr}`);
  if (!p || (p as any).done) throw new Error("This lock wasn't prepared here, or it was already created.");
  const tx = Transaction.from(Buffer.from(signedB64, "base64"));
  if (tx.serializeMessage().toString("base64") !== p.message) throw new Error("The signed transaction isn't the one prepared.");
  const wallet = new PublicKey(p.wallet);
  const ownerSig = tx.signatures.find((s) => s.publicKey.equals(wallet));
  if (!ownerSig?.signature) throw new Error("The wallet didn't sign.");
  if (!tx.verifySignatures()) throw new Error("A signature doesn't match.");
  const signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
  const bh = await conn.getLatestBlockhash("confirmed");
  await conn.confirmTransaction({ signature, ...bh }, "confirmed");
  const info = await conn.getAccountInfo(new PublicKey(lockAddr), "confirmed");
  if (!info || !info.owner.equals(PROGRAM_ID) || info.data.length !== LOCK_LEN) throw new Error("The lock wasn't created on Solana.");
  const explorer = `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
  await storePut(keys.rule(String(p.meta.ruleHash)), p.rule);
  await storePut(keys.lockMeta(lockAddr), {
    lock: lockAddr, mode: p.rule.mode, standIn: true, ...p.meta, owner: p.wallet,
    createTx: explorer, createdBy: "wallet", createdAt: Math.floor(Date.now() / 1000),
  });
  await storePut(`pending/${lockAddr}`, { ...p, done: signature });
  return { lock: lockAddr, signature };
}

/** Wallet locks prepared in the last hour: each one spends a little of the demo wallet's devnet SOL. */
export async function walletPrepsLastHour() {
  const now = Math.floor(Date.now() / 1000);
  return (await storeGetMany<PendingWalletLock>(await storeList("pending"))).filter((m) => m && now - m.at < 3600).length;
}
