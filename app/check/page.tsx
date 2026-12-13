import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { lookupCached, LookupResult, pct } from "@/lib/lookup/streamflow";
import { COPY, notUserCaption } from "@/lib/copy";
import { MintField } from "@/components/MintField";
import { BAND_TITLE, BAND_NOTE, Band, closer } from "@/lib/lookup/alerts";
import { cerberusLocksFor, CerberusLockRow } from "@/lib/lookup/cerberusLocks";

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
  return best ? `Closest waiting lock right now: it ${BAND_TITLE[best]}.` : "No waiting lock here can be compared with a CoinGecko market price, so the feed can only report locks that open.";
}

function buyerLine(r: LookupResult) {
  const w = r.locks.filter((l) => l.status === "waiting");
  if (!w.length) return r.locks.length ? "No Streamflow price lock on this token is still waiting on a price." : "No Streamflow price lock found for this token.";
  const live = w.filter((l) => !l.neverPriced);
  const known = w.every((l) => l.share !== undefined);
  const share = w.reduce((a, l) => a + (l.share ?? 0), 0);
  const held = known ? `, holding ${pct(share)} of the supply` : "";
  const s = (n: number) => (n === 1 ? "" : "s");
  const open = live.length === 0 ? "None has a working price account, so in practice they open by time."
    : live.length === w.length ? `${w.length === 1 ? "It" : "Each"} can open all at once on one price reading.`
    : `${live.length} can open all at once on one price reading; ${w.length - live.length} ${w.length - live.length === 1 ? "has" : "have"} never had a price written, so in practice open by time.`;
  return `${w.length} Streamflow price lock${s(w.length)} still waiting${held}. ${open}`;
}

function LockPanel({ l }: { l: LookupResult["locks"][number] }) {
  return (
    <div className="panel" data-reveal>
      <p className={`small st ${l.status === "opened-on-price" ? "withheld" : ""}`}>{STATUS[l.status] ?? l.status}</p>
      <h3>{l.headline}</h3>
      {l.closeness && <p className="close-line">{l.closeness.words}</p>}
      <ul>{l.details.map((d) => <li key={d}>{d}</li>)}</ul>
      <a className="small check-link" href={l.explorer}>The lock contract on Solscan</a>
    </div>
  );
}

export default async function Check({ searchParams }: { searchParams: Promise<{ mint?: string }> }) {
  const { mint } = await searchParams;
  let result: LookupResult | null = null;
  let error: string | null = null;
  let ours: CerberusLockRow[] = [];
  if (mint) {
    try {
      new PublicKey(mint.trim());
      [result, ours] = await Promise.all([lookupCached(mint.trim()), cerberusLocksFor(mint.trim())]);
    } catch (e) {
      error = /Invalid public key|Non-base58/i.test(String(e))
        ? "That isn't a Solana token address. Paste the token's mint address."
        : "The live Solana network didn't answer. Try again in a minute.";
    }
  }
  const big = result ? result.locks.filter((l) => l.share === undefined || l.share >= 0.001) : [];
  const tiny = result ? result.locks.filter((l) => l.share !== undefined && l.share < 0.001) : [];
  return (
    <>
      <h1>Check a token&rsquo;s locks</h1>
      <p className="lede">Buying or holding a Solana token? Paste its address to see which of its Streamflow price locks can open all at once on one price reading, how much of the supply they hold, and how close each is to opening. This only reads; nothing moves.</p>
      <form className="check" action="/check">
        <label htmlFor="mint">Token address on Solana</label>
        <div><MintField defaultValue={mint ?? ""} placeholder="e.g. Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk" /></div>
        <button className="button" type="submit">Check locks</button>
      </form>
      {!mint && <p className="small">Try one: <Link href="/check?mint=EDkDcWMPCgP4CAT8JQjd2oeF4TN9akBU21xA8q29pump">zesty</Link>, whose lock opened on one tiny trade.</p>}
      {error && <div className="banner bad" role="alert"><span className="bad-mark">Couldn&rsquo;t check.</span><p>{error}</p></div>}
      {result && (
        <section aria-live="polite">
          <div className="panel buyer-panel">
            <h2>{buyerLine(result)}</h2>
            <p>A lock keeps tokens off the market until it opens. One that opens on a single price reading can be opened by one spike, and its tokens can then be sold. One that waits for the price to hold a week, with buying that doesn&rsquo;t trace back to wallets the team funded, can&rsquo;t. The share of supply says how much is at stake: anyone can lock a few tokens, so a tiny lock tells you little.</p>
            <p className="small muted">This reads Streamflow price locks only, not time vesting or other lock services. It checks the locks, and is not advice on whether to buy.</p>
          </div>
          {notUserCaption(result.mint) && <p className="labels small"><strong>{notUserCaption(result.mint)}.</strong> These are its existing Streamflow locks, read from the live Solana network.</p>}
          {big.map((l) => <LockPanel key={l.contract.address} l={l} />)}
          {tiny.length > 0 && (
            <details className="panel tiny-locks">
              <summary>{tiny.length} more lock{tiny.length === 1 ? "" : "s"}, each under 0.1% of the supply</summary>
              {tiny.map((l) => <LockPanel key={l.contract.address} l={l} />)}
            </details>
          )}
          {result.locks.some((l) => l.status === "waiting") && (
            <div className="panel alert-panel">
              <h3>Hear when one of these locks gets close, or the moment one opens</h3>
              <p>{closestLine(result.locks)} Add this feed to any feed reader, or to a Discord or Telegram feed bot. It posts when a waiting lock comes within 2 times of its target, and when a lock opens on a price reading. A slow climb gets a warning first; a wick can open a lock between two checks, and then the first post is the opening.</p>
              <p><a className="button" href={`/check/feed?mint=${result.mint}`}>Follow these locks</a></p>
              <p className="small muted">The feed checks the live Solana network and CoinGecko market data at most every 15 minutes. It shows how close each lock is, never a price. {BAND_NOTE}</p>
            </div>
          )}
          {result.locks.some((l) => l.status === "waiting") && (
            <p className="small">Is one of these your lock? <Link href={`/create?mint=${result.mint}`}>Move it to an earned lock</Link>.</p>
          )}
          {ours.length > 0 && (
            <section aria-labelledby="ours-h" className="section-gap">
              <h2 id="ours-h">Cerberus demo locks watching this token</h2>
              <p className="small muted">These hold a test token on Solana&rsquo;s test network and watch this token&rsquo;s real market. This token&rsquo;s team doesn&rsquo;t use Cerberus; they show what a buyer would see if it did.</p>
              {ours.map((o) => (
                <div className="panel" key={o.address}>
                  <h3><Link href={`/lock/${o.address}`}>{o.name}</Link></h3>
                  <p>Opens early only after the price holds for the set time on the markets the checker trusts, and after the AI review finds no sign the team funded the buying. {o.state}</p>
                  <p className="check-badge"><img src={`/badge/${o.address}`} alt={`Cerberus badge for ${o.name}`} height={20} /> <span className="small">The badge a team can show holders, linked to this lock.</span></p>
                </div>
              ))}
            </section>
          )}
          <p className="muted small">Lock data: read from Streamflow&rsquo;s contracts on Solana. Market data: {COPY.attribution}.</p>
        </section>
      )}
    </>
  );
}
