// Devnet test matrix for the earned_lock program. Verdicts here are signed by the real pinned
// checker key with chosen outcomes: this tests the PROGRAM's rules (binding, replay, release,
// fallback, admin), not the checker's market judgement (see scripts/replay.ts for that).
// Every rejection is sent with skipPreflight so it lands onchain as a failed transaction.
import { writeFileSync, mkdirSync } from "node:fs";
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { randomBytes, generateKeyPairSync, sign as edSign } from "node:crypto";
import { conn, loadKeypair, send, readAccount, SendResult } from "../lib/chain/devnet";
import { lockPda, createLockIx, decodeLock, verdictMessage, ed25519Ix, recordVerdictIx, releaseFallbackIx, closeLockIx, proposeCheckerIx, applyCheckerIx, cancelCheckerIx, setPausedIx, configPda, decodeConfig, Outcome, VerdictFields, PROGRAM_ID } from "../lib/chain/program";
import { checkerPublicKey, signVerdict } from "../lib/checker/signer";

const payer = loadKeypair();
const checker = checkerPublicKey();
const now = () => Math.floor(Date.now() / 1000);
const results: any[] = [];

async function expect(name: string, want: "accept" | "reject", r: SendResult, wantCode?: number) {
  const code = (r.err as any)?.InstructionError?.[1]?.Custom;
  const pass = want === "accept" ? r.ok : !r.ok && (wantCode === undefined || code === wantCode || (wantCode === -1 && r.err !== null));
  const why = r.logs.find((l) => /REJECT|VERDICT|FALLBACK|LOCKED|closed|failed/.test(l)) ?? JSON.stringify(r.err);
  results.push({ name, want, pass, ok: r.ok, code: code ?? null, why, tx: r.explorer });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}  (${want}${code !== undefined ? ", code " + code : ""})  ${why}`);
}

async function newLock(fallbackInSec = 365 * 86400, n = 4) {
  const mint = await createMint(conn, payer, payer.publicKey, null, 6);
  const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
  const amounts = Array.from({ length: n }, (_, i) => BigInt((i + 1) * 1_000_000));
  const total = amounts.reduce((a, b) => a + b, 0n);
  await mintTo(conn, payer, mint, ownerAta.address, payer, total);
  const id = BigInt(Date.now());
  const lock = lockPda(payer.publicKey, mint, id);
  const vault = getAssociatedTokenAddressSync(mint, lock, true);
  const ruleHash = randomBytes(32);
  const r = await send(
    [createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, vault, lock, mint),
     createLockIx({ owner: payer.publicKey, mint, id, recipient: payer.publicKey, ruleHash, fallbackTs: BigInt(now() + fallbackInSec), amounts, vaultToken: vault, ownerToken: ownerAta.address })],
    [payer],
  );
  return { r, mint, lock, vault, ruleHash, amounts, recipientAta: ownerAta.address, total };
}
type L = Awaited<ReturnType<typeof newLock>>;

const seqOf = async (l: L) => decodeLock((await readAccount(l.lock))!).verdictSeq;
function fields(l: L, seq: number, o: Partial<VerdictFields> = {}): VerdictFields {
  return { lock: l.lock, seq, tranche: 0, outcome: Outcome.EARNED, reason: 0, ruleHash: l.ruleHash, recipient: payer.publicKey, amount: l.amounts[0], windowEnd: BigInt(now()), expiry: BigInt(now() + 600), ...o };
}
const submit = (l: L, msg: Buffer, sig: Buffer, seq: number, opts: { pub?: PublicKey; recipientAta?: PublicKey; lockOverride?: L } = {}) => {
  const target = opts.lockOverride ?? l;
  return send(
    [ed25519Ix(opts.pub ?? checker, msg, sig), recordVerdictIx({ submitter: payer.publicKey, lock: target.lock, seq, vaultToken: target.vault, recipientToken: opts.recipientAta ?? target.recipientAta })],
    [payer],
  );
};
const balance = async (a: PublicKey) => (await getAccount(conn, a, "confirmed")).amount;

// ---------------------------------------------------------------------------------------------
const ONLY_FALLBACK = process.argv.includes("--fallback-only");
const A = await newLock();
await expect("create_lock with 4 tranches and a fallback date", "accept", A.r);
if (!ONLY_FALLBACK) {
const B = await newLock();

// 1. valid EARNED releases exactly tranche 0
{
  const seq = await seqOf(A);
  const m = verdictMessage(fields(A, seq));
  const before = await balance(A.recipientAta);
  await expect("EARNED tranche 1 releases it", "accept", await submit(A, m, signVerdict(m), seq));
  const moved = (await balance(A.recipientAta)) - before;
  results.push({ name: "released amount equals tranche 1 exactly", pass: moved === A.amounts[0], moved: moved.toString() });
  console.log(`${moved === A.amounts[0] ? "PASS" : "FAIL"}  released ${moved} = tranche ${A.amounts[0]}`);
}
// 2. replay the same verdict
{
  const m = verdictMessage(fields(A, 0));
  await expect("replayed verdict (old sequence number)", "reject", await submit(A, m, signVerdict(m), 0), -1);
}
let seq = await seqOf(A);
// 3. tampered amount: sign tranche amount, submit with a bigger amount
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1] }));
  const sig = signVerdict(m);
  const t = Buffer.from(m); t.writeBigUInt64LE(A.total, 144);
  await expect("tampered amount, original signature", "reject", await submit(A, t, sig, seq), -1);
}
// 4. flipped outcome: NOT_YET signed, EARNED submitted
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, outcome: Outcome.NOT_YET, amount: 0n }));
  const sig = signVerdict(m);
  const t = Buffer.from(m); t[77] = Outcome.EARNED; t.writeBigUInt64LE(A.amounts[1], 144);
  await expect("flipped outcome NOT_YET -> EARNED, original signature", "reject", await submit(A, t, sig, seq), -1);
}
// 5. wrong signer
{
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pub = new PublicKey((publicKey.export({ format: "der", type: "spki" }) as Buffer).subarray(12));
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1] }));
  await expect("EARNED signed by a key that is not the pinned checker", "reject", await submit(A, m, edSign(null, m, privateKey), seq, { pub }), 3);
}
// 6. verdict for lock A submitted against lock B
{
  const m = verdictMessage(fields(A, 0, { tranche: 1, amount: A.amounts[1] }));
  await expect("verdict for another lock", "reject", await submit(A, m, signVerdict(m), 0, { lockOverride: B }), 6);
}
// 7. already-released tranche
{
  const m = verdictMessage(fields(A, seq, { tranche: 0, amount: A.amounts[0] }));
  await expect("EARNED for an already-released tranche", "reject", await submit(A, m, signVerdict(m), seq), 25);
}
// 8. tranche that doesn't exist
{
  const m = verdictMessage(fields(A, seq, { tranche: 7, amount: 1n }));
  await expect("EARNED for a tranche that doesn't exist", "reject", await submit(A, m, signVerdict(m), seq), 24);
}
// 9. wrong recipient token account (a stranger's)
{
  const stranger = Keypair.generate();
  const sAta = await getOrCreateAssociatedTokenAccount(conn, payer, A.mint, stranger.publicKey);
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1] }));
  await expect("valid EARNED paid into a stranger's account", "reject", await submit(A, m, signVerdict(m), seq, { recipientAta: sAta.address }), 30);
  const m2 = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1], recipient: stranger.publicKey }));
  await expect("EARNED signed for a different recipient", "reject", await submit(A, m2, signVerdict(m2), seq, { recipientAta: sAta.address }), 8);
}
// 10. expired
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1], expiry: BigInt(now() - 5) }));
  await expect("expired verdict", "reject", await submit(A, m, signVerdict(m), seq), 9);
}
// 11. wrong rule hash
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1], ruleHash: randomBytes(32) }));
  await expect("verdict for a different rule", "reject", await submit(A, m, signVerdict(m), seq), 7);
}
// 12. wrong amount for the tranche (correctly signed)
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1] + 1n }));
  await expect("EARNED with an amount that isn't the tranche", "reject", await submit(A, m, signVerdict(m), seq), 27);
}
// 13. no Ed25519 instruction
{
  const r = await send([recordVerdictIx({ submitter: payer.publicKey, lock: A.lock, seq, vaultToken: A.vault, recipientToken: A.recipientAta })], [payer]);
  await expect("verdict without the signature-check instruction", "reject", r, 1);
}
// 14. NOT_YET and WITHHELD record, move nothing
for (const [o, label] of [[Outcome.NOT_YET, "NOT_YET"], [Outcome.WITHHELD, "WITHHELD"]] as const) {
  seq = await seqOf(A);
  const before = await balance(A.recipientAta);
  const m = verdictMessage(fields(A, seq, { tranche: 1, outcome: o, reason: o === Outcome.WITHHELD ? 20 : 11, amount: 0n }));
  await expect(`${label} writes a public record`, "accept", await submit(A, m, signVerdict(m), seq));
  const moved = (await balance(A.recipientAta)) - before;
  results.push({ name: `${label} moves nothing`, pass: moved === 0n });
  console.log(`${moved === 0n ? "PASS" : "FAIL"}  ${label} moved ${moved}`);
}
seq = await seqOf(A);
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, outcome: Outcome.NOT_YET, amount: 5n }));
  await expect("NOT_YET carrying an amount", "reject", await submit(A, m, signVerdict(m), seq), 27);
}
// 15. pause blocks EARNED, not records
await expect("admin pauses releases", "accept", await send([setPausedIx(payer.publicKey, true)], [payer]));
{
  const m = verdictMessage(fields(A, seq, { tranche: 1, amount: A.amounts[1] }));
  await expect("EARNED while paused", "reject", await submit(A, m, signVerdict(m), seq), 17);
}
await expect("admin unpauses", "accept", await send([setPausedIx(payer.publicKey, false)], [payer]));
// 16. checker key changes: non-admin, timelock, cancel
{
  const stranger = Keypair.generate();
  await send([SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: stranger.publicKey, lamports: 5_000_000 })], [payer]);
  await expect("non-admin proposes a new checker", "reject", await send([proposeCheckerIx(stranger.publicKey, stranger.publicKey)], [stranger]), 14);
  await expect("admin proposes a new checker (48 h timelock starts)", "accept", await send([proposeCheckerIx(payer.publicKey, stranger.publicKey)], [payer]));
  await expect("apply the new checker before 48 h", "reject", await send([applyCheckerIx()], [payer]), 16);
  await expect("admin cancels the pending change", "accept", await send([cancelCheckerIx(payer.publicKey)], [payer]));
  const conf = decodeConfig((await readAccount(configPda()))!);
  const same = conf.checker.equals(checker) && conf.pendingChecker === null;
  results.push({ name: "checker unchanged after cancel", pass: same });
  console.log(`${same ? "PASS" : "FAIL"}  checker unchanged after cancel`);
}
} // end of !ONLY_FALLBACK
// 17. fallback: before and after the date; close
{
  await expect("fallback before the date", "reject", await send([releaseFallbackIx(payer.publicKey, A.lock, A.vault, A.recipientAta)], [payer]), 28);
  const C = await newLock(25);
  await expect("create_lock with a fallback date 25 s away", "accept", C.r);
  await expect("close while tranches are still locked", "reject", await send([closeLockIx(payer.publicKey, C.lock, C.vault)], [payer]), 29);
  await new Promise((r) => setTimeout(r, 35_000));
  const before = await balance(C.recipientAta);
  const stranger = Keypair.generate();
  await send([SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: stranger.publicKey, lamports: 5_000_000 })], [payer]);
  await expect("anyone releases everything after the fallback date", "accept", await send([releaseFallbackIx(stranger.publicKey, C.lock, C.vault, C.recipientAta)], [stranger]));
  const moved = (await balance(C.recipientAta)) - before;
  results.push({ name: "fallback released the whole remainder", pass: moved === C.total });
  console.log(`${moved === C.total ? "PASS" : "FAIL"}  fallback moved ${moved} of ${C.total}`);
  const seqC = await seqOf(C);
  const m = verdictMessage(fields(C, seqC, { tranche: 1, amount: C.amounts[1] }));
  await expect("EARNED after the fallback released everything", "reject", await submit(C, m, signVerdict(m), seqC), 25);
  await expect("owner closes the emptied lock", "accept", await send([closeLockIx(payer.publicKey, C.lock, C.vault)], [payer]));
}

const all = results.every((r) => r.pass);
mkdirSync("runs", { recursive: true });
writeFileSync(ONLY_FALLBACK ? "runs/matrix-fallback.json" : "runs/matrix-latest.json", JSON.stringify({ program: PROGRAM_ID.toBase58(), at: new Date().toISOString(), allPass: all, note: "Verdicts signed by the pinned checker key with chosen outcomes: tests the program's rules, not market judgement.", results }, null, 2));
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} as expected. ALL PASS: ${all}`);
