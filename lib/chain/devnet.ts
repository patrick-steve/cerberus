// Devnet plumbing: connection, payer, and a send that confirms and then reads the landed
// transaction back (retrying, since public RPCs can answer from a node behind our own write).
import { Connection, Keypair, Transaction, TransactionInstruction, PublicKey, Signer, ComputeBudgetProgram } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "../env";

loadEnv();
export const RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
// Each RPC request gives up after 30 s, so a stalled node can't hold a watcher pass past its time limit.
export const rpcFetch: typeof fetch = (u, init) => fetch(u, { ...init, signal: AbortSignal.timeout(30_000) });
export const conn = new Connection(RPC, { commitment: "confirmed", fetch: rpcFetch });
export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: PublicKey | string) => `https://explorer.solana.com/address/${a.toString()}?cluster=devnet`;

export function loadKeypair(file = process.env.PAYER_FILE ?? "secrets/payer.local.json"): Keypair {
  if (process.env.PAYER_SECRET_JSON) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.PAYER_SECRET_JSON)));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path.resolve(/*turbopackIgnore: true*/ process.cwd(), file), "utf8"))));
}

export interface SendResult {
  signature: string | null;
  ok: boolean;
  err: unknown;
  logs: string[];
  computeUnits: number | null;
  explorer: string | null;
}

/** Sends with skipPreflight so rejected transactions still land onchain as evidence. */
export async function send(ixs: TransactionInstruction[], signers: Signer[], opts: { skipPreflight?: boolean } = {}): Promise<SendResult> {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs);
  tx.feePayer = signers[0].publicKey;
  const bh = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = bh.blockhash;
  tx.sign(...signers);
  let signature: string | null = null;
  let sendErr: unknown = null;
  try {
    signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: opts.skipPreflight ?? true, maxRetries: 5 });
    await conn.confirmTransaction({ signature, ...bh }, "confirmed");
  } catch (e) {
    sendErr = String((e as Error).message ?? e).slice(0, 400);
  }
  let txr = null;
  for (let i = 0; signature && i < 25 && !txr; i++) {
    txr = await conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!txr) await new Promise((r) => setTimeout(r, 1200));
  }
  return {
    signature,
    ok: txr ? txr.meta?.err === null : false,
    err: txr ? txr.meta?.err : sendErr,
    logs: txr?.meta?.logMessages ?? [],
    computeUnits: txr?.meta?.computeUnitsConsumed ?? null,
    explorer: signature ? explorerTx(signature) : null,
  };
}

/** Reads an account, retrying until `ready` accepts it (read-after-write on public RPCs). */
export async function readAccount(addr: PublicKey, ready: (d: Buffer | null) => boolean = (d) => d !== null, tries = 20): Promise<Buffer | null> {
  let d: Buffer | null = null;
  for (let i = 0; i < tries; i++) {
    const ai = await conn.getAccountInfo(addr, "confirmed");
    d = ai ? Buffer.from(ai.data) : null;
    if (ready(d)) return d;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return d;
}
