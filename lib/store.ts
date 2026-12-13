// Public store for what the chain doesn't hold: each lock's rule JSON (verifiable against the
// rule hash onchain), each verdict's evidence (saved at check time), the watcher's run log and the
// agent's reviews. Everything here is public by design and holds no price.
//
// Backend: the committed demo data under data/store is always read (read-only on the host). New
// writes go to Upstash Redis when KV_REST_API_URL / KV_REST_API_TOKEN are set (on Vercel, and
// locally after `vercel env pull .env.local`), under the "cerberus:" prefix only. Without them,
// writes go to files (data/store locally, /tmp on a host), as before.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";

const READ_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "store");
const WRITE_DIR = process.env.STORE_WRITE_DIR ?? (process.env.VERCEL ? "/tmp/store" : READ_DIR);
const NS = "cerberus:";

let redis: Redis | null | undefined;
function kv(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  return redis;
}
export const storeBackend = () => (kv() ? "redis" : "files");

const checkKey = (key: string) => {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("bad store key");
  return key;
};
const file = (dir: string, key: string) => path.join(dir, checkKey(key) + ".json");
const prefixOf = (key: string) => key.slice(0, Math.max(0, key.lastIndexOf("/")));
const readFile = <T>(dir: string, key: string): T | null => {
  const f = file(dir, key);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};
const json = (value: unknown) => JSON.stringify(value, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2);

export async function storeGet<T = any>(key: string): Promise<T | null> {
  const r = kv();
  if (r) {
    const v = await r.get<string>(NS + checkKey(key));
    if (v != null) return JSON.parse(v);
  } else {
    const w = readFile<T>(WRITE_DIR, key);
    if (w) return w;
  }
  return readFile<T>(READ_DIR, key);
}

/** Several keys at once (one round trip on Redis). Missing keys come back as null. */
export async function storeGetMany<T = any>(ks: string[]): Promise<(T | null)[]> {
  const r = kv();
  if (!r || !ks.length) return Promise.all(ks.map((k) => storeGet<T>(k)));
  const out: (T | null)[] = [];
  for (let i = 0; i < ks.length; i += 200) {
    const part = ks.slice(i, i + 200);
    const vs = await r.mget<(string | null)[]>(...part.map((k) => NS + checkKey(k)));
    part.forEach((k, j) => out.push(vs[j] != null ? JSON.parse(vs[j] as string) : readFile<T>(READ_DIR, k)));
  }
  return out;
}

export async function storePut(key: string, value: unknown): Promise<void> {
  const r = kv();
  if (r) {
    await r.set(NS + checkKey(key), json(value));
    await r.sadd(NS + "idx:" + prefixOf(key), key);
    return;
  }
  const f = file(WRITE_DIR, key);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, json(value));
}

export async function storeList(prefix: string): Promise<string[]> {
  const out = new Set<string>();
  const d = path.join(READ_DIR, prefix);
  if (existsSync(d)) for (const f of readdirSync(d)) if (f.endsWith(".json")) out.add(`${prefix}/${f.slice(0, -5)}`);
  const r = kv();
  if (r) for (const k of await r.smembers(NS + "idx:" + prefix)) out.add(k);
  else {
    const w = path.join(WRITE_DIR, prefix);
    if (w !== d && existsSync(w)) for (const f of readdirSync(w)) if (f.endsWith(".json")) out.add(`${prefix}/${f.slice(0, -5)}`);
  }
  return [...out].sort();
}

export const keys = {
  rule: (hashHex: string) => `rules/${hashHex}`,
  verdict: (lock: string, seq: number) => `verdicts/${lock}-${seq}`,
  lockMeta: (lock: string) => `locks/${lock}`,
  run: (id: string) => `runs/${id}`,
};

/** A short exclusive lease (Redis SET NX EX), so two watchers never run a pass at once.
 *  Returns a release function, or null when another holder has it. Without Redis (local files),
 *  there is only one process, so the lease is always granted. */
export async function storeLease(name: string, seconds: number): Promise<(() => Promise<void>) | null> {
  const r = kv();
  if (!r) return async () => {};
  const key = NS + "lease:" + checkKey(name);
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const ok = await r.set(key, token, { nx: true, ex: seconds });
  if (ok !== "OK") return null;
  return async () => {
    // release only if we still hold it (a slow pass may have outlived its lease)
    if ((await r.get<string>(key)) === token) await r.del(key);
  };
}

/** When the last watcher pass finished (unix seconds), from any watcher. */
export async function storeTouch(name: string, at: number): Promise<void> {
  const r = kv();
  if (r) await r.set(NS + "beat:" + checkKey(name), String(at));
}
export async function storeBeat(name: string): Promise<number | null> {
  const r = kv();
  if (!r) return null;
  const v = await r.get<string>(NS + "beat:" + checkKey(name));
  return v ? Number(v) : null;
}

/** A short-lived cache entry (Redis SET EX, no index), for slow public reads such as /check's
 *  mainnet lookups. BigInts survive the round trip. Without Redis there is no cache. */
const BIG = "__bigint:";
export async function cacheGet<T = any>(key: string): Promise<T | null> {
  const r = kv();
  if (!r) return null;
  try {
    const v = await r.get<string>(NS + "cache:" + checkKey(key));
    return v == null ? null : JSON.parse(v, (_k, x) => (typeof x === "string" && x.startsWith(BIG) ? BigInt(x.slice(BIG.length)) : x));
  } catch { return null; }
}
export async function cachePut(key: string, value: unknown, seconds: number): Promise<void> {
  const r = kv();
  if (!r) return;
  try {
    await r.set(NS + "cache:" + checkKey(key), JSON.stringify(value, (_k, x) => (typeof x === "bigint" ? BIG + x.toString() : x)), { ex: seconds });
  } catch { /* a cache miss next time */ }
}
