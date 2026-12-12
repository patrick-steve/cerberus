// Loads the committed replay results (runs/cases/*.json), written by scripts/replay*.ts.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export interface StreamflowCase {
  name: string; token: string; mint: string; pools: string[]; replayedAt: string; lockCreated: string;
  streamflow: string; ours: { outcome: string; reason: string; explanation: string };
  evidence: Record<string, any>; txs: Record<string, string>; label: string;
}
export interface EarnedCase {
  name: string; token: string; mint: string; pools: { address: string; name: string; dex: string }[];
  holdWindow: [string, string]; baselineWindow: [string, string];
  milestones: { milestone: number; outcome: string; reason: string; explanation: string; evidence: Record<string, any> }[];
  label: string;
}

export function loadCase<T = StreamflowCase>(name: string): T | null {
  if (!/^[a-z0-9-]+$/.test(name)) return null;
  const f = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "runs", "cases", `${name}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : null;
}

export const STREAMFLOW_CASES = ["zesty", "0x", "fkeupw"];

/** MetaDAO founder packages replayed with the exact checker; milestone = a multiple of the public ICO price (never shown). */
export interface IcoCase {
  name: string; token: string; mint: string; kind: "ico-replay"; milestone: string;
  pools: { address: string; name: string; dex: string }[]; holdWindow: [string, string]; windowChosen: string; replayedAt: number;
  ours: { outcome: string; reason: string; explanation: string }; evidence: any; label: string; theirRule?: string;
}
export const ICO_CASES = ["ripcars", "credible", "umbra", "avici"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (iso: string) => { const d = new Date(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
/** Streamflow's side in words, without repeating the "Opened" label above it. */
export const sfWords = (s: string) => s.replace(/^Opened:\s*/, "").replace(/(\d)x\b/g, "$1×").replace(/^./, (c) => c.toUpperCase());
