// CoinGecko Pro API client (onchain endpoints). The key goes only in the request header and is
// never logged, cached or returned. Responses are cached on disk under .cache/ (gitignored: raw
// CoinGecko data is never published). Past windows are cached for good; live reads for 30 s.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "../env";

const BASE = "https://pro-api.coingecko.com/api/v3";
const CACHE_DIR = process.env.CG_CACHE_DIR ?? (process.env.VERCEL ? "/tmp/cg" : path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".cache", "cg"));
export const stats = { net: 0, cached: 0, errors: 0 };
let last = 0;

function key(): string {
  loadEnv();
  const k = process.env.COINGECKO_API_KEY;
  if (!k) throw new Error("COINGECKO_API_KEY is not set");
  return k;
}

export class CgError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function cgGet<T = any>(p: string, params: Record<string, string | number | boolean> = {}, opts: { ttlSec?: number } = {}): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const url = `${BASE}${p}${qs ? "?" + qs : ""}`;
  const k = key();
  if (url.includes(k)) throw new Error("refusing: key in URL");
  const file = path.join(CACHE_DIR, createHash("md5").update(url).digest("hex") + ".json");
  const ttl = opts.ttlSec ?? Infinity;
  if (existsSync(file) && (ttl === Infinity || (Date.now() - statSync(file).mtimeMs) / 1000 < ttl)) {
    stats.cached++;
    return JSON.parse(readFileSync(file, "utf8"));
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = 130 - (Date.now() - last);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    stats.net++;
    let res: Response;
    try {
      // A stalled request fails after 20 s and is retried, instead of holding the whole pass.
      res = await fetch(url, { headers: { accept: "application/json", "x-cg-pro-api-key": k }, signal: AbortSignal.timeout(20_000) });
    } catch {
      stats.errors++;
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      stats.errors++;
      await new Promise((r) => setTimeout(r, res.status === 429 ? 8000 : 2000));
      continue;
    }
    if (!res.ok) {
      stats.errors++;
      throw new CgError(res.status, `CoinGecko ${res.status} on ${p}`);
    }
    const body = await res.json();
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(file, JSON.stringify(body));
    return body as T;
  }
  throw new CgError(0, `CoinGecko unreachable on ${p}`);
}

/** [ts, open, high, low, close, volumeUsd], ts = candle start (unix s). */
export type Candle = [number, number, number, number, number, number];

export async function poolOhlcv(pool: string, tf: "minute" | "hour" | "day", beforeTs: number, limit: number, tokenMint: string, isPast: boolean): Promise<Candle[]> {
  const d = await cgGet(
    `/onchain/networks/solana/pools/${pool}/ohlcv/${tf}`,
    { aggregate: 1, before_timestamp: beforeTs, limit: Math.min(1000, limit), currency: "usd", token: tokenMint },
    { ttlSec: isPast ? Infinity : 30 },
  );
  const list: Candle[] = d?.data?.attributes?.ohlcv_list ?? [];
  return [...list].sort((a, b) => a[0] - b[0]);
}

export interface Trade {
  ts: number;
  kind: "buy" | "sell";
  usd: number;
  from: string;
  tx: string;
}

export async function poolTrades(pool: string, tokenMint: string): Promise<Trade[]> {
  const d = await cgGet(`/onchain/networks/solana/pools/${pool}/trades`, { token: tokenMint }, { ttlSec: 30 });
  return (d?.data ?? []).map((x: any) => ({
    ts: Math.floor(Date.parse(x.attributes.block_timestamp) / 1000),
    kind: x.attributes.kind,
    usd: Number(x.attributes.volume_in_usd),
    from: x.attributes.tx_from_address,
    tx: x.attributes.tx_hash,
  }));
}

export interface PoolInfo {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  createdTs: number;
  baseMint: string;
  quoteMint: string;
  volume24hUsd: number;
}

export async function tokenPools(mint: string): Promise<PoolInfo[]> {
  const d = await cgGet(`/onchain/networks/solana/tokens/${mint}/pools`, { page: 1 }, { ttlSec: 300 });
  return (d?.data ?? []).map((p: any) => ({
    address: p.attributes.address,
    name: p.attributes.name,
    dex: p.relationships?.dex?.data?.id ?? "",
    reserveUsd: Number(p.attributes.reserve_in_usd ?? 0),
    createdTs: p.attributes.pool_created_at ? Math.floor(Date.parse(p.attributes.pool_created_at) / 1000) : 0,
    baseMint: String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, ""),
    quoteMint: String(p.relationships?.quote_token?.data?.id ?? "").replace(/^solana_/, ""),
    volume24hUsd: Number(p.attributes.volume_usd?.h24 ?? 0),
  }));
}
