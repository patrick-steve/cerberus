// Solana Action (Blink) for a Cerberus lock. GET shows the lock's status in any Action-aware wallet or
// site. After the end date, POST returns a transaction anyone can sign to release what's left to the
// lock's recipient (the program's date release needs no checker). The server pays the network fee.
import { PublicKey, Transaction, ComputeBudgetProgram } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { lockStatus } from "@/lib/lockStatus";
import { readLock } from "@/lib/chain/read";
import { releaseFallbackIx } from "@/lib/chain/program";
import { conn, loadKeypair } from "@/lib/chain/devnet";

export const dynamic = "force-dynamic";
const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET,
};
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const err = (message: string, status = 400) => Response.json({ message }, { status, headers: HEADERS });

export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  try { new PublicKey(address); } catch { return err("Not a Solana address."); }
  const origin = new URL(req.url).origin;
  const s = await lockStatus(address, origin).catch(() => null);
  if (!s) return err("No Cerberus lock at this address on Solana devnet.", 404);
  const head = s.status === "released" ? "Fully paid out." : `Locked. ${s.status.charAt(0).toUpperCase()}${s.status.slice(1)}.`;
  const h = s.holdHours, window = !h ? "the whole hold" : h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`;
  const long = new Date(s.endDate * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const description = `${head} Early shares pay only when the price holds for ${window} on CoinGecko data. After ${long}, anyone can release what's left. Solana's test network, test tokens.`;
  const base = { type: "action", icon: `${origin}/opengraph-image.png`, title: `${s.title} · Cerberus`, description };
  if (s.canReleaseNow) {
    return Response.json({ ...base, label: "Release to the recipient", links: { actions: [{ type: "transaction", label: "Release to the recipient", href: `${origin}/api/actions/lock/${address}` }] } }, { headers: HEADERS });
  }
  return Response.json({ ...base, label: s.afterEndDate ? "Already released" : `Locked until ${day(s.endDate).slice(0, 10)}`, disabled: true }, { headers: HEADERS });
}

export async function POST(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  let account: PublicKey;
  try { account = new PublicKey(String(((await req.json()) as { account?: string }).account ?? "")); } catch { return err("Send the signing wallet as account."); }
  let lockAddr: PublicKey;
  try { lockAddr = new PublicKey(address); } catch { return err("Not a Solana address."); }
  const v = await readLock(address).catch(() => null);
  if (!v) return err("No Cerberus lock at this address on Solana devnet.", 404);
  const now = Math.floor(Date.now() / 1000);
  if (now < v.lock.fallbackTs) return err(`This lock can't be released by date until ${day(v.lock.fallbackTs)}.`);
  if (v.lock.fallbackDone || v.lock.tranches.every((_, i) => v.lock.releasedMask & (1 << i))) return err("Everything in this lock has already been released.");
  const payer = loadKeypair();
  const recipientToken = getAssociatedTokenAddressSync(v.lock.mint, v.lock.recipient, true);
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, recipientToken, v.lock.recipient, v.lock.mint),
    releaseFallbackIx(account, lockAddr, v.lock.vaultToken, recipientToken),
  );
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
  tx.partialSign(payer);
  return Response.json({
    type: "transaction",
    transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"),
    message: "Released what was left to the lock's recipient. Cerberus paid the network fee.",
  }, { headers: HEADERS });
}

export const OPTIONS = () => new Response(null, { headers: HEADERS });
