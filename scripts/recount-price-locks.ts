// Recount the site's Streamflow numbers from the published scan (data/streamflow-scan), no keys needed.
// How the scan was made: every account of Streamflow's price-based ("aligned") program
// aSTRM2NKoKxNnkmLWk9sz3k74gKBk9t7bpPrTGxMszH was read from the public Solana RPC on 12 Dec 2026
// and decoded with its stream and price account. "Opened on a price" = a lock-type contract
// (0 to 100% at one target) whose last price written by Streamflow's worker was at or above the
// target before any expiry. The files hold addresses and times only: no prices, no amounts.
// Spot-check any row on https://explorer.solana.com/address/<contract>.
import { readFileSync } from "node:fs";

const locks: { contract: string; mint: string | null; end: number }[] = JSON.parse(readFileSync("data/streamflow-scan/price-locks.json", "utf8"));
const opened: { contract: string; kind: string; mint: string; opened: number }[] = JSON.parse(readFileSync("data/streamflow-scan/opened-on-price.json", "utf8"));
const asOf = Date.parse("2026-12-12T00:00:00Z") / 1000, y2096 = Date.parse("2096-01-01T00:00:00Z") / 1000;
const mints = [...new Set(locks.map((l) => l.mint).filter((m): m is string => !!m))];
const active = locks.filter((l) => l.end > asOf);
const openedLocks = opened.filter((o) => o.kind === "lock");
const row = (n: string, v: string | number, what: string) => console.log(`${n.padEnd(4)} ${String(v).padEnd(14)} ${what}`);
row("N1", locks.length, "price-based contracts that exist today");
row("N2", mints.length, "distinct tokens across them");
row("N9", `${active.filter((l) => l.end > y2096).length} of ${active.length}`, "active price locks (end date after 12 Dec 2026) whose end date is after 2096");
row("N12", `${mints.filter((m) => m.endsWith("pump")).length + mints.filter((m) => m.endsWith("bonk")).length} of ${mints.length}`, "tokens from pump.fun (…pump) or LetsBonk (…bonk), which offer no lock of their own");
row("N6", openedLocks.length, "lock-type contracts that opened on a price (a floor: closed contracts can't be seen)");
row("N7", new Set(openedLocks.map((o) => o.mint)).size, "distinct tokens across them");
