// Display helpers for addresses and market names (no prices). Shortened addresses are 4+4 characters;
// when two in the same row could be mistaken for each other, both get 6+6.
export const short4 = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const short6 = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;

/** Addresses in `addrs` that share their first or last 4 characters with another one. */
export function lookAlikes(addrs: string[]): Set<string> {
  const u = [...new Set(addrs.filter(Boolean))];
  const out = new Set<string>();
  for (let i = 0; i < u.length; i++) for (let j = i + 1; j < u.length; j++) {
    if (u[i].slice(0, 4) === u[j].slice(0, 4) || u[i].slice(-4) === u[j].slice(-4)) { out.add(u[i]); out.add(u[j]); }
  }
  return out;
}

/** A funding trail row: the buyer's short form and the trail sentence, with look-alikes widened to 6+6. */
export function trailRow(t: { wallet: string; path?: string[]; words: string }, known: string[] = []) {
  const all = [t.wallet, ...(t.path ?? []), ...known];
  const alike = lookAlikes(all.filter((a) => t.words.includes(short4(a)) || a === t.wallet));
  let words = t.words;
  for (const a of alike) words = words.split(short4(a)).join(short6(a));
  return { buyer: alike.has(t.wallet) ? short6(t.wallet) : short4(t.wallet), words };
}

/** "ANT / USDC on meteora", plus the pool's short address when the same name and venue appear more than once. */
export function poolLabels<T extends { name: string; dex: string; address?: string }>(pools: T[]): string[] {
  const n = new Map<string, number>();
  for (const p of pools) n.set(`${p.name}|${p.dex}`, (n.get(`${p.name}|${p.dex}`) ?? 0) + 1);
  const alike = lookAlikes(pools.filter((p) => (n.get(`${p.name}|${p.dex}`) ?? 0) > 1).map((p) => p.address ?? ""));
  return pools.map((p) => `${p.name} on ${p.dex}${(n.get(`${p.name}|${p.dex}`) ?? 0) > 1 && p.address ? ` (${alike.has(p.address) ? short6(p.address) : short4(p.address)})` : ""}`);
}

/** "3 hours" or "2 days", for how much older a review is than the data beside it. */
export const gapWords = (s: number) => { const h = Math.round(s / 3600); return h >= 48 ? `${Math.round(h / 24)} days` : `${h} hour${h === 1 ? "" : "s"}`; };
