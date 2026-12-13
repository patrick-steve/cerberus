// One lock's public state, read from Solana devnet plus the published rule: what a lock service,
// a launch platform or a wallet needs to show it. No prices: outcomes, reasons, times and amounts.
import { readLock, earnedCount } from "./chain/read";
import { Outcome, PROGRAM_ID } from "./chain/program";
import { REASON_LABEL, Reason } from "./checker/reasons";
import { storeGet, keys } from "./store";
import { LOCK_PLAIN, plainTitle, walletTitle } from "./plain";

const ex = (kind: "address" | "tx", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

export async function lockStatus(address: string, origin: string) {
  const v = await readLock(address);
  if (!v) return null;
  const meta = await storeGet<any>(keys.lockMeta(address));
  const ruleHash = v.lock.ruleHash.toString("hex");
  const rule = await storeGet<any>(keys.rule(ruleHash));
  const now = Math.floor(Date.now() / 1000);
  const dec = v.decimals ?? 0;
  const amt = (b: bigint) => (Number(b) / 10 ** dec).toString();
  const targets = v.lock.tranches.map((a, i) => {
    const last = [...v.verdicts].reverse().find((r) => r.tranche === i);
    const released = !!(v.lock.releasedMask & (1 << i));
    return {
      index: i, multiple: rule?.milestones?.[i]?.x ?? null, amount: amt(a), released,
      met: released && v.verdicts.some((r) => r.tranche === i && r.outcome === Outcome.EARNED),
      lastDecision: last ? { outcome: Outcome[last.outcome], reason: REASON_LABEL[last.reason as Reason] ?? String(last.reason), at: last.recordedTs, record: ex("address", last.address) } : null,
    };
  });
  const met = earnedCount(v);
  const afterEnd = now >= v.lock.fallbackTs;
  const allOut = targets.every((t) => t.released);
  return {
    lock: address, page: `${origin}/lock/${address}`, title: LOCK_PLAIN[address]?.header ?? (meta?.createdBy === "wallet" ? walletTitle(meta?.token, address) : plainTitle(meta?.title)) ?? meta?.title ?? "Cerberus lock", network: "solana-devnet",
    program: PROGRAM_ID.toBase58(), owner: v.lock.owner.toBase58(), recipient: v.lock.recipient.toBase58(), token: v.lock.mint.toBase58(),
    status: allOut ? "released" : `${met} of ${targets.length} price targets met`,
    targets, holdHours: rule?.hold_hours ?? null, watchedToken: rule?.mint ?? null,
    endDate: v.lock.fallbackTs, afterEndDate: afterEnd, canReleaseNow: afterEnd && !v.lock.fallbackDone && !allOut,
    checkerKey: v.config.checker.toBase58(), paused: v.config.paused, programUpgradeable: !!v.upgradeAuthority,
    ruleHash, rule: rule ? `${origin}/lock/${address}#rule` : null,
    decisions: v.verdicts.map((r) => ({ target: r.tranche, outcome: Outcome[r.outcome], reason: REASON_LABEL[r.reason as Reason] ?? String(r.reason), at: r.recordedTs, record: ex("address", r.address) })),
    explorer: ex("address", address), aiReview: rule?.mint ? `${origin}/token/${rule.mint}#review` : null,
  };
}
