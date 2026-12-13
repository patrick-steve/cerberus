import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { lookup, LookupResult } from "@/lib/lookup/streamflow";
import { COPY, notUserCaption } from "@/lib/copy";
import { MintField } from "@/components/MintField";
import { BAND_TITLE, Band, closer } from "@/lib/lookup/alerts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check a token's locks" };

const STATUS: Record<string, string> = {
  waiting: "Waiting on a price",
  "opened-on-price": "Opened on a price reading",
  "opened-on-time": "Opened by time",
  canceled: "Canceled",
  "closed-below-floor": "Closed below its floor",
};

function closestLine(locks: LookupResult["locks"]) {
  let best: Band | null = null;
  for (const l of locks) if (l.status === "waiting" && l.closeness && (!best || closer(l.closeness.band as Band, best))) best = l.closeness.band as Band;
  return best ? `Closest waiting lock right now: it ${BAND_TITLE[best]}.` : "CoinGecko has no market price for this token yet, so the feed can only report locks that open.";
}

export default async function Check({ searchParams }: { searchParams: Promise<{ mint?: string }> }) {
  const { mint } = await searchParams;
  let result: LookupResult | null = null;
  let error: string | null = null;
  if (mint) {
    try {
      new PublicKey(mint.trim());
      result = await lookup(mint.trim());
    } catch (e) {
      error = /Invalid public key|Non-base58/i.test(String(e))
        ? "That isn't a Solana token address. Paste the token's mint address."
        : "The live Solana network didn't answer. Try again in a minute.";
    }
  }
  return (
    <>
      <h1>Check a token&rsquo;s locks</h1>
      <p className="lede">Holding a Solana token? Paste its address to see whether its Streamflow locks can open all at once on one price reading, before that happens. This only reads the live Solana network; nothing moves.</p>
      <form className="check" action="/check">
        <label htmlFor="mint">Token address on Solana</label>
        <div><MintField defaultValue={mint ?? ""} placeholder="e.g. Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk" /></div>
        <button className="button" type="submit">Check locks</button>
      </form>
      {!mint && <p className="small">Try one: <Link href="/check?mint=EDkDcWMPCgP4CAT8JQjd2oeF4TN9akBU21xA8q29pump">zesty</Link>, whose lock opened on one tiny trade.</p>}
      {error && <div className="banner bad" role="alert"><span className="bad-mark">Couldn&rsquo;t check.</span><p>{error}</p></div>}
      {result && (
        <section aria-live="polite">
          <h2>{result.summary}</h2>
          {notUserCaption(result.mint) && <p className="labels small"><strong>{notUserCaption(result.mint)}.</strong> These are its existing Streamflow locks, read from the live Solana network.</p>}
          {result.locks.map((l) => (
            <div className="panel" key={l.contract.address} data-reveal>
              <p className={`small st ${l.status === "opened-on-price" ? "withheld" : ""}`}>{STATUS[l.status] ?? l.status}</p>
              <h3>{l.headline}</h3>
              {l.closeness && <p className="close-line">{l.closeness.words}</p>}
              <ul>{l.details.map((d) => <li key={d}>{d}</li>)}</ul>
              <a className="small check-link" href={l.explorer}>The lock contract on Solscan</a>
            </div>
          ))}
          {result.locks.some((l) => l.status === "waiting") && (
            <div className="panel alert-panel">
              <h3>Hear when one of these locks gets close, or the moment one opens</h3>
              <p>{closestLine(result.locks)} Add this feed to any feed reader, or to a Discord or Telegram feed bot. It posts when a waiting lock comes within 2 times of its target, and when a lock opens on a price reading. A slow climb gets a warning first; a wick can open a lock between two checks, and then the first post is the opening.</p>
              <p><a className="button" href={`/check/feed?mint=${result.mint}`}>Follow these locks</a></p>
              <p className="small muted">The feed checks the live Solana network and CoinGecko market data at most every 15 minutes. It shows how close each lock is, never a price.</p>
            </div>
          )}
          {result.locks.some((l) => l.status === "waiting") && (
            <div className="actions"><Link className="button" href={`/create?mint=${result.mint}`}>Move this to an earned lock</Link></div>
          )}
          <p className="muted small">Lock data: read from Streamflow&rsquo;s contracts on Solana. Market data: {COPY.attribution}.</p>
        </section>
      )}
    </>
  );
}
