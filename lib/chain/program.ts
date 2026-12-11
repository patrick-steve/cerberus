// Client for the earned_lock Solana program (program/src/lib.rs). Byte layouts here must
// match the Rust program exactly; the devnet test matrix exercises every path.
import {
  PublicKey,
  SystemProgram,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  TransactionInstruction,
  Ed25519Program,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

export const PROGRAM_ID = new PublicKey(
  process.env.LOCK_PROGRAM_ID ?? "AC2ZMsAa8D66rFC8xstVi3Zbsgra7YCkNNGXp9fLiiVE",
);

export const DOMAIN = Buffer.from("LKVRDv01");
export const MSG_LEN = 168;
export const LOCK_LEN = 272;
export const REC_LEN = 176;
export const CONF_LEN = 114;

export enum Outcome {
  NOT_YET = 0,
  EARNED = 1,
  WITHHELD = 2,
}

const u64le = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
const i64le = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(n);
  return b;
};
const u32le = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};

// ---------------------------------------------------------------- PDAs
export const configPda = (programId = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];

export const lockPda = (owner: PublicKey, mint: PublicKey, id: bigint, programId = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("lock"), owner.toBuffer(), mint.toBuffer(), u64le(id)],
    programId,
  )[0];

export const verdictPda = (lock: PublicKey, seq: number, programId = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync([Buffer.from("verdict"), lock.toBuffer(), u32le(seq)], programId)[0];

// ---------------------------------------------------------------- instructions
export function initConfigIx(admin: PublicKey, checker: PublicKey, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: true },
      { pubkey: configPda(programId), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from([0]), checker.toBuffer()]),
  });
}

const adminIx = (tag: number, admin: PublicKey, extra: Buffer, programId = PROGRAM_ID) =>
  new TransactionInstruction({
    programId,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: false },
      { pubkey: configPda(programId), isSigner: false, isWritable: true },
    ],
    data: Buffer.concat([Buffer.from([tag]), extra]),
  });
export const proposeCheckerIx = (admin: PublicKey, next: PublicKey) => adminIx(1, admin, next.toBuffer());
export const cancelCheckerIx = (admin: PublicKey) => adminIx(3, admin, Buffer.alloc(0));
export const setPausedIx = (admin: PublicKey, paused: boolean) => adminIx(4, admin, Buffer.from([paused ? 1 : 0]));
export const applyCheckerIx = (programId = PROGRAM_ID) =>
  new TransactionInstruction({
    programId,
    keys: [{ pubkey: configPda(programId), isSigner: false, isWritable: true }],
    data: Buffer.from([2]),
  });

export interface CreateLockArgs {
  owner: PublicKey;
  mint: PublicKey;
  id: bigint;
  recipient: PublicKey;
  ruleHash: Buffer; // 32 bytes
  fallbackTs: bigint;
  amounts: bigint[]; // per tranche, base units
  vaultToken: PublicKey; // ATA of the lock PDA (created beforehand, empty)
  ownerToken: PublicKey;
}

export function createLockIx(a: CreateLockArgs, programId = PROGRAM_ID) {
  if (a.ruleHash.length !== 32) throw new Error("rule hash must be 32 bytes");
  const lock = lockPda(a.owner, a.mint, a.id, programId);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: a.owner, isSigner: true, isWritable: true },
      { pubkey: lock, isSigner: false, isWritable: true },
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: a.vaultToken, isSigner: false, isWritable: true },
      { pubkey: a.ownerToken, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([
      Buffer.from([5]),
      u64le(a.id),
      a.recipient.toBuffer(),
      a.ruleHash,
      i64le(a.fallbackTs),
      Buffer.from([a.amounts.length]),
      ...a.amounts.map(u64le),
    ]),
  });
}

export interface VerdictFields {
  programId?: PublicKey;
  lock: PublicKey;
  seq: number;
  tranche: number;
  outcome: Outcome;
  reason: number;
  ruleHash: Buffer;
  recipient: PublicKey;
  amount: bigint;
  windowEnd: bigint;
  expiry: bigint;
}

/** The exact 168-byte message the checker signs. No price is ever part of it. */
export function verdictMessage(v: VerdictFields): Buffer {
  const m = Buffer.concat([
    DOMAIN,
    (v.programId ?? PROGRAM_ID).toBuffer(),
    v.lock.toBuffer(),
    u32le(v.seq),
    Buffer.from([v.tranche, v.outcome]),
    (() => {
      const b = Buffer.alloc(2);
      b.writeUInt16LE(v.reason);
      return b;
    })(),
    v.ruleHash,
    v.recipient.toBuffer(),
    u64le(v.amount),
    i64le(v.windowEnd),
    i64le(v.expiry),
  ]);
  if (m.length !== MSG_LEN) throw new Error(`verdict message is ${m.length} bytes, expected ${MSG_LEN}`);
  return m;
}

export function ed25519Ix(checkerPub: PublicKey, message: Buffer, signature: Buffer) {
  return Ed25519Program.createInstructionWithPublicKey({
    publicKey: checkerPub.toBuffer(),
    message,
    signature,
  });
}

export interface RecordVerdictAccounts {
  submitter: PublicKey;
  lock: PublicKey;
  seq: number;
  vaultToken: PublicKey;
  recipientToken: PublicKey;
}

export function recordVerdictIx(a: RecordVerdictAccounts, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: a.submitter, isSigner: true, isWritable: true },
      { pubkey: configPda(programId), isSigner: false, isWritable: true },
      { pubkey: a.lock, isSigner: false, isWritable: true },
      { pubkey: verdictPda(a.lock, a.seq, programId), isSigner: false, isWritable: true },
      { pubkey: a.vaultToken, isSigner: false, isWritable: true },
      { pubkey: a.recipientToken, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([6]),
  });
}

export function releaseFallbackIx(
  caller: PublicKey,
  lock: PublicKey,
  vaultToken: PublicKey,
  recipientToken: PublicKey,
  programId = PROGRAM_ID,
) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: caller, isSigner: true, isWritable: false },
      { pubkey: lock, isSigner: false, isWritable: true },
      { pubkey: vaultToken, isSigner: false, isWritable: true },
      { pubkey: recipientToken, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([7]),
  });
}

export function closeLockIx(owner: PublicKey, lock: PublicKey, vaultToken: PublicKey, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: lock, isSigner: false, isWritable: true },
      { pubkey: vaultToken, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([8]),
  });
}

// ---------------------------------------------------------------- decoders
const pk = (d: Buffer, at: number) => new PublicKey(d.subarray(at, at + 32));

export interface ConfigState {
  admin: PublicKey;
  checker: PublicKey;
  pendingChecker: PublicKey | null;
  pendingAfter: number;
  paused: boolean;
}
export function decodeConfig(d: Buffer): ConfigState {
  if (d.length !== CONF_LEN || d.subarray(0, 8).toString() !== "LKCONF01") throw new Error("not a config account");
  const pending = d.subarray(73, 105);
  return {
    admin: pk(d, 9),
    checker: pk(d, 41),
    pendingChecker: pending.every((b) => b === 0) ? null : new PublicKey(pending),
    pendingAfter: Number(d.readBigInt64LE(105)),
    paused: d[113] === 1,
  };
}

export interface LockState {
  owner: PublicKey;
  recipient: PublicKey;
  mint: PublicKey;
  vaultToken: PublicKey;
  id: bigint;
  total: bigint;
  ruleHash: Buffer;
  fallbackTs: number;
  createdTs: number;
  tranches: bigint[];
  releasedMask: number;
  verdictSeq: number;
  fallbackDone: boolean;
}
export function decodeLock(d: Buffer): LockState {
  if (d.length !== LOCK_LEN || d.subarray(0, 8).toString() !== "LKLOCK01") throw new Error("not a lock account");
  const n = d[201];
  return {
    owner: pk(d, 9),
    recipient: pk(d, 41),
    mint: pk(d, 73),
    vaultToken: pk(d, 105),
    id: d.readBigUInt64LE(137),
    total: d.readBigUInt64LE(145),
    ruleHash: Buffer.from(d.subarray(153, 185)),
    fallbackTs: Number(d.readBigInt64LE(185)),
    createdTs: Number(d.readBigInt64LE(193)),
    tranches: Array.from({ length: n }, (_, i) => d.readBigUInt64LE(207 + 8 * i)),
    releasedMask: d[202],
    verdictSeq: d.readUInt32LE(203),
    fallbackDone: d[271] === 1,
  };
}

export interface VerdictRecord {
  lock: PublicKey;
  seq: number;
  tranche: number;
  outcome: Outcome;
  reason: number;
  windowEnd: number;
  expiry: number;
  amount: bigint;
  recordedTs: number;
  submitter: PublicKey;
  signature: Buffer;
}
export function decodeVerdict(d: Buffer): VerdictRecord {
  if (d.length !== REC_LEN || d.subarray(0, 8).toString() !== "LKVREC01") throw new Error("not a verdict record");
  return {
    lock: pk(d, 8),
    seq: d.readUInt32LE(40),
    tranche: d[44],
    outcome: d[45] as Outcome,
    reason: d.readUInt16LE(46),
    windowEnd: Number(d.readBigInt64LE(48)),
    expiry: Number(d.readBigInt64LE(56)),
    amount: d.readBigUInt64LE(64),
    recordedTs: Number(d.readBigInt64LE(72)),
    submitter: pk(d, 80),
    signature: Buffer.from(d.subarray(112, 176)),
  };
}
