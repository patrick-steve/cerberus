// Public store for what the chain doesn't hold: each lock's rule JSON (verifiable against the
// rule hash onchain), each verdict's evidence (saved at check time), and the watcher's run log.
// Everything here is public by design and holds no price. Backend: files under data/store
// (committed demo data, read-only on the host) plus a writable directory (STORE_WRITE_DIR,
// /tmp on the host) for new writes. A hosted blob store can replace the writable part.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";

const READ_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "store");
const WRITE_DIR = process.env.STORE_WRITE_DIR ?? (process.env.VERCEL ? "/tmp/store" : READ_DIR);

const file = (dir: string, key: string) => {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("bad store key");
  return path.join(dir, key + ".json");
};

export function storeGet<T = any>(key: string): T | null {
  for (const dir of [WRITE_DIR, READ_DIR]) {
    const f = file(dir, key);
    if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  }
  return null;
}

export function storePut(key: string, value: unknown) {
  const f = file(WRITE_DIR, key);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(value, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2));
}

export function storeList(prefix: string): string[] {
  const out = new Set<string>();
  for (const dir of [READ_DIR, WRITE_DIR]) {
    const d = path.join(dir, prefix);
    if (existsSync(d)) for (const f of readdirSync(d)) if (f.endsWith(".json")) out.add(`${prefix}/${f.slice(0, -5)}`);
  }
  return [...out].sort();
}

export const keys = {
  rule: (hashHex: string) => `rules/${hashHex}`,
  verdict: (lock: string, seq: number) => `verdicts/${lock}-${seq}`,
  lockMeta: (lock: string) => `locks/${lock}`,
  run: (id: string) => `runs/${id}`,
};
