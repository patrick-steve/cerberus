// Read-only lock status for lock services, launch platforms and wallets: GET /api/locks/<address>.
import { PublicKey } from "@solana/web3.js";
import { lockStatus } from "@/lib/lockStatus";

export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS", "Cache-Control": "public, max-age=30" };

export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  try { new PublicKey(address); } catch { return Response.json({ error: "Not a Solana address." }, { status: 400, headers: CORS }); }
  const s = await lockStatus(address, new URL(req.url).origin).catch(() => null);
  if (!s) return Response.json({ error: "No Cerberus lock at this address on Solana devnet." }, { status: 404, headers: CORS });
  return Response.json(s, { headers: CORS });
}
export const OPTIONS = () => new Response(null, { headers: CORS });
