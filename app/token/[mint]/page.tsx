import { notFound } from "next/navigation";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { marketEvidence, marketEvidenceQuick } from "@/lib/checker/market";
import { after } from "next/server";
import { COPY, notUserCaption } from "@/lib/copy";
import { redirect } from "next/navigation";
import { agentAvailable } from "@/lib/agent";
import { reviewToken, saveReview, latestReview, contextFromMarket, recentReviewCount, REVIEW_LIMITS } from "@/lib/reviewer";
import { ReviewPanel } from "@/components/Review";
import { fmtDate } from "@/lib/cases";
import { trailRow, poolLabels, gapWords } from "@/lib/addr";

async function askAgent(form: FormData) {
  "use server";
  const mint = String(form.get("mint") ?? "");
  try { new PublicKey(mint); } catch { redirect("/"); }
  const prev = await latestReview(mint);
  const now = Math.floor(Date.now() / 1000);
  if (!agentAvailable()) redirect(`/token/${mint}?agent=off#review`);
  if (prev && now - prev.at < REVIEW_LIMITS.perMintMinutes * 60) redirect(`/token/${mint}?agent=recent#review`);
  if ((await recentReviewCount(3600, "on-request")) >= REVIEW_LIMITS.perHourOnRequest || (await recentReviewCount(86400, "on-request")) >= REVIEW_LIMITS.perDayOnRequest) redirect(`/token/${mint}?agent=busy#review`);
  const e = await marketEvidence(mint);
  await saveReview(await reviewToken(contextFromMarket(e), { context: "on-request" }));
  redirect(`/token/${mint}#review`);
}
const AGENT_NOTE: Record<string, string> = {
  off: "The agent isn't set up on this server.",
  recent: `This token was reviewed in the last ${REVIEW_LIMITS.perMintMinutes} minutes; the latest review is below.`,
  busy: "The agent has reached its review limit for now. Try again later.",
};

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
// "ANT / USDC on meteora (AbCd…wXyZ)": the venue muted, the address only when the same name repeats.
const poolCell = (l: string) => { const m = l.match(/^(.*?) on (.*)$/); return m ? <>{m[1]} <span className="muted">on {m[2]}</span></> : l; };
const END: Record<string, string> = { team: "Team linked", hub: "Stops at an exchange or service", unlinked: "No team link found", "no-funding-found": "Funded before the look back" };

export default async function Token({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ agent?: string }> }) {
  const { mint } = await params;
  const { agent } = await searchParams;
  const review = await latestReview(mint);
  try { new PublicKey(mint); } catch { notFound(); }
  const e = await marketEvidenceQuick(mint, (fn) => after(fn));
  const f = e.funding;
  const labels = poolLabels(e.pools);
  return (
    <>
      <nav aria-label="On this page"><ul className="jump">
        <li><a href="#review">The agent&rsquo;s review</a></li>
        <li><a href="#markets">Markets</a></li>
        <li><a href="#trading">Real trading</a></li>
        <li><Link href={`/check?mint=${mint}`}>This token&rsquo;s existing locks</Link></li>
      </ul></nav>
      <h1>What the checker sees on this token now</h1>
      {notUserCaption(mint) && <p className="labels small"><strong>{notUserCaption(mint)}.</strong> Shown as an example of a live check only.</p>}
      <p className="lede">Before any price target counts, the checker decides which markets to trust and whether the buying is real. This is that judgement on live CoinGecko data, as of {new Date(e.at * 1000).toISOString().slice(11, 16)} UTC{Date.now() / 1000 - e.at >= 6 * 3600 ? ` on ${fmtDate(new Date(e.at * 1000).toISOString())}; fresh numbers load in the background, so reload in a minute` : ""}.</p>
      {e.problems.map((p) => <p key={p} role="alert">{p}</p>)}

      <h2 id="markets">Markets</h2>
      <p>{e.pools.filter((p) => p.kept).length} of {e.pools.length} markets count. The rest are left out because a small trade could move them, they are too new, or they trade a different token.</p>
      <table className="log stack">
        <thead><tr><th>Market</th><th>Counted?</th><th>Why</th></tr></thead>
        <tbody>{e.pools.slice(0, 6).map((p, i) => (
          <tr key={p.address}><td>{poolCell(labels[i])}</td><td>{p.kept ? "Counted" : "Left out"}</td><td>{p.why}</td></tr>
        ))}</tbody>
      </table>
      {e.pools.length > 6 && (
        <details className="more"><summary>The other {e.pools.length - 6} markets</summary>
          <table className="log"><tbody>{e.pools.slice(6).map((p, i) => (
            <tr key={p.address}><td>{poolCell(labels[i + 6])}</td><td>{p.kept ? "Counted" : "Left out"}</td><td>{p.why}</td></tr>
          ))}</tbody></table>
        </details>
      )}

      <h2 id="trading" className="section-gap">Real trading</h2>
      <div className="panel">
        <dl className="facts">
          <dt>Distinct traders</dt><dd>{e.traders} wallets made {e.trades} trades in the latest {e.coverageHours} hours of trades CoinGecko returns</dd>
          <dt>Wallets treated as team</dt><dd>{e.team.length ? e.team.map((t) => <span key={t.address}><a href={`https://solscan.io/account/${t.address}`}>{short(t.address)}</a> ({t.source}). </span>) : "None found. A team adds its own when it creates a lock."}</dd>
          {f && <><dt>Who bought</dt><dd>{f.buyers} buying wallets in those trades; the top {f.traced} made {pct(f.tracedShare)} of their buying</dd>
            <dt>Team linked buying</dt><dd>{pct(f.teamLinkedShare)}, counting wallets the team funded up to {f.config.maxHops} hops and {f.config.lookbackDays} days back. A payout is held back above 25%.</dd>
            {(() => { const old = Math.max(0, f.tracedShare - f.teamLinkedShare - f.hubShare - f.unlinkedShare); const ends = f.hubShare + old; return ends >= 0.05 ? <><dt>Couldn&rsquo;t be followed</dt><dd>{pct(ends)} of the buying: {pct(f.hubShare)} from wallets whose money trail stops at an exchange or service, {pct(old)} from wallets funded more than {f.config.lookbackDays} days ago. These count as not team linked; a screen, not proof.</dd></> : null; })()}</>}
        </dl>
      </div>

      {f && f.trails.length > 0 && (
        <>
          <h2>Where the top buyers&rsquo; money came from</h2>
          <table className="log">
            <thead><tr><th>Buyer</th><th>Share of buying</th><th>Trail</th></tr></thead>
            <tbody>{f.trails.map((t) => {
              const row = trailRow(t, e.team.map((x) => x.address));
              return (
                <tr key={t.wallet}>
                  <td><a href={`https://solscan.io/account/${t.wallet}`}>{row.buyer}</a></td>
                  <td>{pct(t.buyShare)}</td>
                  <td><strong>{END[t.end]}.</strong> {row.words}</td>
                </tr>
              );
            })}</tbody>
          </table>
          <p className="muted small">An exchange or service here is a wallet that received SOL from 25 or more different wallets in 30 days; past it, money can&rsquo;t be traced to one owner. {COPY.attribution}.</p>
        </>
      )}
      <h2 id="review" className="section-gap">The agent&rsquo;s judgement</h2>
      <p>The fixed checks above follow set rules. The agent reviewer goes further: it reads the trading patterns, follows buyers&rsquo; money past where the rules stop, and looks for one party behind the activity. It can hold a share back; it can never release one.</p>
      {agent && AGENT_NOTE[agent] && <p className="panel" role="status">{AGENT_NOTE[agent]}</p>}
      {review && e.at - review.at >= 3600 && <p className="muted small">This review ran at {new Date(review.at * 1000).toISOString().slice(11, 16)} UTC{e.at - review.at >= 86400 ? ` on ${fmtDate(new Date(review.at * 1000).toISOString())}` : ""}, {gapWords(e.at - review.at)} before the numbers above.</p>}
      {review ? <ReviewPanel r={review} title={`Agent review of ${review.symbol || "this token"}, ${fmtDate(new Date(review.at * 1000).toISOString())}, ${new Date(review.at * 1000).toISOString().slice(11, 16)} UTC`} /> : <p className="muted">No review of this token yet.</p>}
      {agentAvailable() && (
        <form action={askAgent}><input type="hidden" name="mint" value={mint} />
          <button className="button" type="submit">Ask the agent to review this token now</button>
          <span className="muted small"> Takes one to three minutes.</span>
        </form>
      )}
      <div className="actions"><Link className="text-link" href={`/create?mint=${mint}`}>Create a lock on this token<span className="arr" aria-hidden="true">→</span></Link></div>
    </>
  );
}
