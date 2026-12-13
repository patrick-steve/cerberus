// Holder alerts for /check: how close the market is to each waiting Streamflow price lock's target.
// The market price comes from CoinGecko and the target from the lock contract; both stay inside this
// module. Only a band leaves it ("within 25%", "would need to double"), never a price.
import { cgGet } from "../checker/cg";
import { storeGet, storePut } from "../store";

export type Band = "at" | "within25" | "within50" | "double" | "five" | "far";

const ORDER: Band[] = ["far", "five", "double", "within50", "within25", "at"]; // later = closer

export const BAND_TITLE: Record<Band, string> = {
  at: "is at or above its target now",
  within25: "is within 25% of its target",
  within50: "is within 50% of its target",
  double: "would need to double to reach its target",
  five: "would need to rise 2 to 5 times to reach its target",
  far: "would need to rise more than 5 times to reach its target",
};

const WICK = " One wick can cover a gap like that: the one that opened zesty’s lock printed 37 times the real price.";
/** CoinGecko’s price and the lock’s own price source are read separately, so the band is a guide, not the lock’s own reading. */
export const BAND_NOTE = "How close is measured on CoinGecko market data; the lock’s own price source reads the market separately and can differ a little.";

/** Current market price in USD from CoinGecko (cached 10 minutes), or null if CoinGecko has none. */
export async function marketUsd(mint: string): Promise<number | null> {
  try {
    const t = await cgGet(`/onchain/networks/solana/tokens/${mint}`, {}, { ttlSec: 600 });
    const p = Number(t?.data?.attributes?.price_usd);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/** Symbol from the same cached CoinGecko call, for feed titles. */
export async function tokenSymbol(mint: string): Promise<string | null> {
  try {
    const t = await cgGet(`/onchain/networks/solana/tokens/${mint}`, {}, { ttlSec: 600 });
    return t?.data?.attributes?.symbol ?? null;
  } catch {
    return null;
  }
}

export function bandOf(need: number): Band {
  if (need <= 1) return "at";
  if (need <= 1.25) return "within25";
  if (need <= 1.5) return "within50";
  if (need <= 2) return "double";
  if (need <= 5) return "five";
  return "far";
}

/** need = target / market: how many times the market must rise for the lock to open. */
export function closeness(targetUsd: number, market: number | null): { band: Band; words: string } | null {
  if (!market || !(targetUsd > 0)) return null;
  const need = targetUsd / market;
  const band = bandOf(need);
  const words =
    band === "at" ? "On CoinGecko market data, the price is at or above this lock’s target now. It opens as soon as its price source writes a reading."
    : band === "within25" ? "On CoinGecko market data, the price is within 25% of this lock’s target. A small spike could open it."
    : band === "within50" ? "On CoinGecko market data, the price is within 50% of this lock’s target. One spike could open it."
    : need <= 37 ? `On CoinGecko market data, the price ${BAND_TITLE[band]}.${WICK}`
    : `On CoinGecko market data, the price would need to rise about ${Math.round(need).toLocaleString("en-US")} times to reach its target, far beyond even the wick that opened zesty’s lock (37 times).`;
  return { band, words };
}

export const closer = (a: Band, b: Band) => ORDER.indexOf(a) > ORDER.indexOf(b);

/** Remember when each lock entered its current band, so a feed item keeps a stable date. */
export async function bandSince(contract: string, band: Band, now: number): Promise<number> {
  const k = `alerts/${contract}`;
  const prev = await storeGet<{ band: Band; since: number }>(k).catch(() => null);
  if (prev && prev.band === band) return prev.since;
  await storePut(k, { band, since: now }).catch(() => {});
  return now;
}
