// Send the transaction the team's wallet signed, then publish the lock.
import { finishWalletLock } from "@/lib/chain/walletLock";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  let body: { lock?: string; signed?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Send JSON." }, { status: 400 }); }
  try {
    return Response.json(await finishWalletLock(String(body.lock ?? ""), String(body.signed ?? "")));
  } catch (e) {
    return Response.json({ error: String((e as Error).message).slice(0, 300) }, { status: 400 });
  }
}
