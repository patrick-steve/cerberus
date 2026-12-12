import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { lookup, LookupResult } from "@/lib/lookup/streamflow";
import { COPY, notUserCaption } from "@/lib/copy";
import { MintField } from "@/components/MintField";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check a token's locks" };

const STATUS: Record<string, string> = {
  waiting: "Waiting on a price",
  "opened-on-price": "Opened on a price reading",
  "opened-on-time": "Opened by time",
  canceled: "Canceled",
  "closed-below-floor": "Closed below its floor",
};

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
              <ul>{l.details.map((d) => <li key={d}>{d}</li>)}</ul>
              <a className="small check-link" href={l.explorer}>The lock contract on Solscan</a>
            </div>
          ))}
          {result.locks.some((l) => l.status === "waiting") && (
            <div className="actions"><Link className="button" href={`/create?mint=${result.mint}`}>Move this to an earned lock</Link></div>
          )}
          <p className="muted small">Lock data: read from Streamflow&rsquo;s contracts on Solana. Market data: {COPY.attribution}.</p>
        </section>
      )}
    </>
  );
}
