// ILLUSTRATION, staged on devnet with our own wallets: what a WITHHELD verdict looks like.
// Real devnet SOL transfers: a "team" wallet funds three buyer wallets (two directly, one through
// a middle wallet). The market and trades are synthetic (devnet has no CoinGecko market), so the
// checker's decide() runs on made-up candles in which the milestone held; the buyers the team
// funded make most of the buying, so the verdict is WITHHELD. The real checker key signs it and
// the program records it. Every page that shows it carries the illustration label.
import { Keypair, SystemProgram, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { loadEnv } from "../lib/env";
loadEnv();
const { conn, loadKeypair, send } = await import("../lib/chain/devnet");
const { createDevnetLock } = await import("../lib/chain/createLock");
const { readLock } = await import("../lib/chain/read");
const { recordVerdict } = await import("../lib/chain/submit");
const { decide, publicEvidence } = await import("../lib/checker/check");
const { DEFAULT_SCREENS } = await import("../lib/checker/rule");
const { explain, REASON_LABEL } = await import("../lib/checker/reasons");
const { Outcome } = await import("../lib/chain/program");
const { storePut, keys } = await import("../lib/store");
import type { Rule } from "../lib/checker/rule";
import type { Candle, Trade } from "../lib/checker/cg";
import type { FundingEvidence, BuyerTrail } from "../lib/checker/funding";
import { COPY } from "../lib/copy";

const payer = loadKeypair();
const team = Keypair.generate(), middle = Keypair.generate();
const buyers = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
const xfer = (from: Keypair, to: PublicKey, sol: number) => SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: Math.round(sol * LAMPORTS_PER_SOL) });

// 1. real funding trail on devnet
const steps: Record<string, string> = {};
let r = await send([xfer(payer, team.publicKey, 0.05)], [payer]); steps.fundTeam = r.explorer ?? "";
r = await send([xfer(team, buyers[0].publicKey, 0.01), xfer(team, buyers[1].publicKey, 0.01), xfer(team, middle.publicKey, 0.015)], [payer, team]); steps.teamFundsBuyers = r.explorer ?? "";
r = await send([xfer(middle, buyers[2].publicKey, 0.01)], [payer, middle]); steps.middleFundsBuyer3 = r.explorer ?? "";
console.log("funding trail", r.ok, steps);

// 2. rule + lock (stand-in token; synthetic market address)
const now = Math.floor(Date.now() / 1000), H = 3600;
const T = now - (now % 60);
const market = Keypair.generate().publicKey.toBase58();
const rule: Rule = {
  v: 1, network: "solana", mint: Keypair.generate().publicKey.toBase58(), pools: [market], start: T - 8 * 86400, mode: "live",
  baseline: { start: T - 15 * 86400, end: T - 8 * 86400 }, hold_hours: 168, milestones: [{ x: 2 }],
  screens: DEFAULT_SCREENS, team_wallets: [team.publicKey.toBase58()], fallback_ts: T + 365 * 86400,
};
const made = await createDevnetLock(rule, {
  title: "Withheld: an illustration", token: "staged", watch: false, createdBy: "script", pools: [{ address: market, name: "Staged market", dex: "none", kept: true, why: "synthetic" }],
  team: [{ address: team.publicKey.toBase58(), source: "the staged team wallet" }],
  label: `${COPY.stagedWithheldLabel}. The funding transfers are real devnet transactions between our own wallets; the market, candles and trades are synthetic, because devnet has no CoinGecko market. The verdict was signed by the real checker key and recorded by the program.`,
  milestoneWords: ["2× the staged baseline"],
});

// 3. synthetic market where the milestone held, and buying the team funded
const candles = (from: number, to: number, step: number, px: number): Candle[] => {
  const out: Candle[] = []; for (let t = Math.floor(from / step) * step; t + step <= to; t += step) out.push([t, px, px, px, px, 100]); return out;
};
const trades: Trade[] = [];
const bw = buyers.map((b) => b.publicKey.toBase58());
for (let i = 0; i < 160; i++) {
  const mine = i % 8 < 5; // 5 in 8 buys come from the funded wallets
  trades.push({ ts: T - 3600 + i * 20, kind: i % 2 ? "sell" : "buy", usd: mine && i % 2 === 0 ? 40 : 10, from: mine && i % 2 === 0 ? bw[i % 3] : `organic${i % 37}`, tx: `staged${i}` });
}
const buys = trades.filter((t) => t.kind === "buy"), total = buys.reduce((a, t) => a + t.usd, 0);
const share = (w: string) => buys.filter((t) => t.from === w).reduce((a, t) => a + t.usd, 0) / total;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const trails: BuyerTrail[] = [
  ...bw.slice(0, 2).map((w) => ({ wallet: w, buyShare: share(w), trades: buys.filter((t) => t.from === w).length, end: "team" as const, path: [w, team.publicKey.toBase58()], words: `${short(w)} was funded directly by team wallet ${short(team.publicKey.toBase58())}.` })),
  { wallet: bw[2], buyShare: share(bw[2]), trades: buys.filter((t) => t.from === bw[2]).length, end: "team", path: [bw[2], middle.publicKey.toBase58(), team.publicKey.toBase58()], words: `${short(bw[2])} was funded through ${short(middle.publicKey.toBase58())} by team wallet ${short(team.publicKey.toBase58())}.` },
];
const linked = trails.reduce((a, t) => a + t.buyShare, 0);
const funding: FundingEvidence = { windowStart: T - 3600, windowEnd: T, buyers: new Set(buys.map((t) => t.from)).size, traced: 3, tracedShare: linked, teamLinkedShare: linked, hubShare: 0, unlinkedShare: 0, trails, teamSet: [team.publicKey.toBase58()], config: { topBuyers: 10, lookbackDays: 30, maxHops: 2, hubSenders: 25 } };
const v = decide(rule, 0, {
  hourly: { [market]: candles(T - 170 * H, T, H, 3) }, baselineHourly: { [market]: candles(rule.baseline.start, rule.baseline.end, H, 1) },
  minutes: { [market]: candles(T - 1000 * 60, T, 60, 3) }, trades: { [market]: trades }, funding, errors: [],
}, T, true);
const sentence = explain(v.reason, v.evidence);
console.log("verdict", Outcome[v.outcome], REASON_LABEL[v.reason], sentence);
if (v.outcome !== Outcome.WITHHELD) throw new Error("staging did not produce WITHHELD");

// 4. sign and record with the real checker
const lv = (await readLock(made.lock))!;
const rec = await recordVerdict(new PublicKey(made.lock), lv.lock, { tranche: 0, outcome: v.outcome, reason: v.reason, windowEnd: T });
if (!rec.ok) throw new Error(`record failed ${JSON.stringify(rec.err)}`);
await storePut(keys.verdict(made.lock, 0), {
  lock: made.lock, seq: 0, tranche: 0, outcome: Outcome[v.outcome], reason: REASON_LABEL[v.reason], explanation: sentence,
  evidence: publicEvidence(v.evidence), tx: rec.explorer, checkedAt: T, windowEnd: T, source: "staged", cluster: "devnet", fundingTxs: steps,
});
console.log("lock", made.lock, "verdict tx", rec.explorer);
