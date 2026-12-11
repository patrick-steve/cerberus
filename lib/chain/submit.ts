// Sign a verdict with the checker key and record it on the lock (anyone may submit; the payer pays).
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { verdictMessage, ed25519Ix, recordVerdictIx, releaseFallbackIx, Outcome, LockState } from "./program";
import { checkerPublicKey, signVerdict } from "../checker/signer";
import { conn, loadKeypair, send } from "./devnet";

export async function recordVerdict(lockAddr: PublicKey, lock: LockState, v: { tranche: number; outcome: Outcome; reason: number; windowEnd: number }) {
  const payer = loadKeypair();
  const checker = checkerPublicKey(false);
  const now = Math.floor(Date.now() / 1000);
  const amount = v.outcome === Outcome.EARNED ? lock.tranches[v.tranche] : 0n;
  const msg = verdictMessage({
    lock: lockAddr, seq: lock.verdictSeq, tranche: v.tranche, outcome: v.outcome, reason: v.reason,
    ruleHash: lock.ruleHash, recipient: lock.recipient, amount, windowEnd: BigInt(v.windowEnd), expiry: BigInt(now + 600),
  });
  const recipientToken = getAssociatedTokenAddressSync(lock.mint, lock.recipient, true);
  return send([
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, recipientToken, lock.recipient, lock.mint),
    ed25519Ix(checker, msg, signVerdict(msg)),
    recordVerdictIx({ submitter: payer.publicKey, lock: lockAddr, seq: lock.verdictSeq, vaultToken: lock.vaultToken, recipientToken }),
  ], [payer]);
}

export async function releaseAfterDate(lockAddr: PublicKey, lock: LockState) {
  const payer = loadKeypair();
  const recipientToken = getAssociatedTokenAddressSync(lock.mint, lock.recipient, true);
  return send([
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, recipientToken, lock.recipient, lock.mint),
    releaseFallbackIx(payer.publicKey, lockAddr, lock.vaultToken, recipientToken),
  ], [payer]);
}

export async function payerSol() {
  return (await conn.getBalance(loadKeypair().publicKey)) / 1e9;
}
