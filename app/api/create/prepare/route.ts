// Prepare a lock owned by the team's wallet: returns the transaction for the wallet to sign.
import { PublicKey } from "@solana/web3.js";
import { storeGet } from "@/lib/store";
import { prepareWalletLock, walletPrepsLastHour } from "@/lib/chain/walletLock";
import { COPY } from "@/lib/copy";
import type { Draft } from "@/lib/create";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const CAP = 10;

export async function POST(req: Request) {
  let body: { hash?: string; wallet?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Send JSON." }, { status: 400 }); }
  const hash = String(body.hash ?? "");
  if (!/^[0-9a-f]{64}$/.test(hash)) return Response.json({ error: "That draft wasn't found. Draft the lock again." }, { status: 400 });
  let wallet: PublicKey;
  try { wallet = new PublicKey(String(body.wallet ?? "")); if (!PublicKey.isOnCurve(wallet.toBytes())) throw 0; }
  catch { return Response.json({ error: "That isn't a wallet address." }, { status: 400 }); }
  const d = await storeGet<Draft & { at: number }>(`drafts/${hash}`);
  if (!d || Date.now() / 1000 - d.at > 1800) return Response.json({ error: "That draft is over 30 minutes old. Draft it again." }, { status: 400 });
  if ((await walletPrepsLastHour()) >= CAP) return Response.json({ error: `${CAP} wallet locks were prepared in the last hour, which is all the demo allows. Try again later.` }, { status: 429 });
  const sym = d.symbol ?? "this token";
  try {
    const r = await prepareWalletLock(d.rule, wallet, {
      title: `${d.symbol ?? "Token"} lock`, token: d.symbol ?? d.rule.mint.slice(0, 6), watch: true,
      label: `Live rule on ${sym}, judged by the watcher on CoinGecko data. Owned by the wallet that signed it; payouts go to that wallet. The lock holds a ${COPY.standInLabel}: no ${d.symbol ?? "real"} tokens move.${d.rule.hold_hours < 168 ? ` Demo setting: a ${d.rule.hold_hours} hour hold window.` : ""}`,
      milestoneWords: d.rule.milestones.map((m: any) => `${m.x}× its average over the week before the lock`),
      teamWallets: d.team, pools: d.pools.filter((p) => p.kept).map(({ address, name, dex }) => ({ address, name, dex })),
      poolsLeftOut: d.pools.filter((p) => !p.kept).length,
    });
    return Response.json(r);
  } catch (e) {
    return Response.json({ error: `Couldn't prepare the lock: ${String((e as Error).message).slice(0, 200)}` }, { status: 500 });
  }
}
