import { COPY } from "@/lib/copy";
import type { Review } from "@/lib/reviewer";
import { unhyphen } from "@/lib/plain";

const TOOL_WORDS: Record<string, string> = {
  market_profile: "Listed every market",
  trading_patterns: "Read the trading patterns",
  wallet_funding: "Followed a wallet's money",
  funder_reach: "Checked how many traders one wallet funded",
  common_funders: "Looked for a shared funder",
};
// The agent sometimes names its tools in its own text; show the plain label instead.
const plainTools = (t: string) => unhyphen(t).replace(/\b(market_profile|trading_patterns|wallet_funding|funder_reach|common_funders)\b/g, (m) => TOOL_WORDS[m]?.toLowerCase() ?? m);
const WEIGHT: Record<string, string> = { clears: "Clears", neutral: "Neutral", concern: "Concern" };
const WEIGHT_CLS: Record<string, string> = { clears: "ok", neutral: "", concern: "warn" };
const when = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", ", ") + " UTC";

export function ReviewPanel({ r, title = "The agent's review" }: { r: Review; title?: string }) {
  const verdict = r.error ? "No review" : r.withhold ? "Concern: holds the share back" : r.conclusion === "concern" ? "Concern, not enough to hold back" : "No concern found";
  const cls = r.error ? "not_yet" : r.withhold ? "withheld" : r.conclusion === "concern" ? "not_yet" : "earned";
  return (
    <section className="review" aria-label={title}>
      <h3>{title}</h3>
      <p className="muted small">
        {r.context === "watcher" ? "Run by the watcher on its own" : r.context === "hunt" ? "Run while looking for a demo case" : "Run on request"} · {when(r.at)} · {r.steps.length} investigation step{r.steps.length === 1 ? "" : "s"} · confidence {r.confidence}
      </p>
      <div className={`verdict ${cls}`}>{verdict}</div>
      <p className="headline">{plainTools(r.headline)}</p>
      <p className="only-hold"><b>It can only hold a release back.</b> It can never cause one: a release still needs every fixed check to pass and the checker&rsquo;s signature.</p>
      {r.cutShort && <p className="only-hold"><b>This review ran out of time.</b> It can still hold a release back, but it can&rsquo;t clear one: the watcher reruns it before any payout.</p>}
      {r.why && <p>{plainTools(r.why)}</p>}
      {r.steps.length > 0 && (
        <>
          <h4>What it looked at</h4>
          {r.steps.some((s) => s.tool === "market_profile") && <p className="muted small">The agent reads up to 12 of the largest markets at a time, so its count can differ from the full market list above.</p>}
          <ol className="trail">
            {r.steps.map((s, i) => (
              <li key={i}><span><span className="tool">{TOOL_WORDS[s.tool] ?? s.tool}</span><span className="input">{s.input}</span><span className="saw">{s.saw}</span></span></li>
            ))}
          </ol>
        </>
      )}
      {r.findings.length > 0 && (
        <details className="more">
          <summary>What it concluded, question by question ({r.findings.length})</summary>
          <table className="log">
            <thead><tr><th>Question</th><th>Looked at</th><th>Found</th><th>Weight</th></tr></thead>
            <tbody>
              {r.findings.map((f, i) => (
                <tr key={i}><td>{plainTools(f.question)}</td><td>{plainTools(f.looked_at)}</td><td>{plainTools(f.found)}</td><td><span className={`tag ${WEIGHT_CLS[f.weight] ?? ""}`}>{WEIGHT[f.weight] ?? f.weight}</span></td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <p className="muted small">
        The agent ({r.model}) works from CoinGecko data and sees counts, shares, ages and wallet links, never prices. Holding a share back counts only when the agent is highly confident and names a concern it found. {COPY.attribution}.
      </p>
    </section>
  );
}
