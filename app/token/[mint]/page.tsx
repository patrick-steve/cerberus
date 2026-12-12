import { notFound } from "next/navigation";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { marketEvidence } from "@/lib/checker/market";
import { COPY, notUserCaption } from "@/lib/copy";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const END: Record<string, string> = { team: "Team-linked", hub: "Stops at an exchange or service", unlinked: "No team link found", "no-funding-found": "Funded before the look-back" };

export default async function Token({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  try { new PublicKey(mint); } catch { notFound(); }
  const e = await marketEvidence(mint);
  const f = e.funding;
  return (
    <>
      <p className="muted"><Link href={`/check?mint=${mint}`}>This token&rsquo;s existing locks</Link></p>
      <h1>What the checker sees on this token now</h1>
      {notUserCaption(mint) && <p className="labels small"><strong>{notUserCaption(mint)}.</strong> Shown as an example of a live check only.</p>}
      <p className="lede">Before any milestone counts, the checker decides which markets to trust and whether the buying is real. This is that judgement on live CoinGecko data, as of {new Date(e.at * 1000).toISOString().slice(11, 16)} UTC.</p>
      {e.problems.map((p) => <p key={p} role="alert">{p}</p>)}

      <h2>Markets</h2>
      <p>{e.pools.filter((p) => p.kept).length} of {e.pools.length} markets count. The rest are left out because a small trade could move them, they are too new, or they trade a different token.</p>
      <table className="log">
        <thead><tr><th>Market</th><th>Counted?</th><th>Why</th></tr></thead>
        <tbody>{e.pools.slice(0, 6).map((p) => (
          <tr key={p.address}><td>{p.name} <span className="muted">on {p.dex}</span></td><td>{p.kept ? "Counted" : "Left out"}</td><td>{p.why}</td></tr>
        ))}</tbody>
      </table>
      {e.pools.length > 6 && (
        <details className="more"><summary>The other {e.pools.length - 6} markets</summary>
          <table className="log"><tbody>{e.pools.slice(6).map((p) => (
            <tr key={p.address}><td>{p.name} <span className="muted">on {p.dex}</span></td><td>{p.kept ? "Counted" : "Left out"}</td><td>{p.why}</td></tr>
          ))}</tbody></table>
        </details>
      )}

      <h2 style={{ marginTop: "2rem" }}>Real trading</h2>
      <div className="panel">
        <dl className="facts">
          <dt>Distinct traders</dt><dd>{e.traders} wallets made {e.trades} trades in the latest {e.coverageHours} hours of trades CoinGecko returns</dd>
          <dt>Team wallets</dt><dd>{e.team.length ? e.team.map((t) => <span key={t.address}><a href={`https://solscan.io/account/${t.address}`}>{short(t.address)}</a> ({t.source}). </span>) : "None found. A team adds its own when it creates a lock."}</dd>
          {f && <><dt>Who bought</dt><dd>{f.buyers} buying wallets; the top {f.traced} made {pct(f.tracedShare)} of the buying</dd>
            <dt>Team-linked buying</dt><dd>{pct(f.teamLinkedShare)}, counting wallets the team funded up to {f.config.maxHops} hops and {f.config.lookbackDays} days back. A milestone is withheld above 25%.</dd></>}
        </dl>
      </div>

      {f && f.trails.length > 0 && (
        <>
          <h2>Where the top buyers&rsquo; money came from</h2>
          <table className="log">
            <thead><tr><th>Buyer</th><th>Share of buying</th><th>Trail</th></tr></thead>
            <tbody>{f.trails.map((t) => (
              <tr key={t.wallet}>
                <td><a href={`https://solscan.io/account/${t.wallet}`}>{short(t.wallet)}</a></td>
                <td>{pct(t.buyShare)}</td>
                <td><strong>{END[t.end]}.</strong> {t.words}</td>
              </tr>))}</tbody>
          </table>
          <p className="muted small">An exchange or service here is a wallet that received SOL from 25 or more different wallets in 30 days; past it, money can&rsquo;t be traced to one owner. {COPY.attribution}.</p>
        </>
      )}
      <div className="actions"><Link className="button" href={`/create?mint=${mint}`}>Create a lock on this token</Link></div>
    </>
  );
}
