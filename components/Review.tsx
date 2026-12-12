import { COPY } from "@/lib/copy";
import type { Review } from "@/lib/reviewer";

const TOOL_WORDS: Record<string, string> = {
  market_profile: "Listed every market",
  trading_patterns: "Read the trading patterns",
  wallet_funding: "Followed a wallet's money",
  common_funders: "Looked for a shared funder",
};
const WEIGHT: Record<string, string> = { clears: "Clears", neutral: "Neutral", concern: "Concern" };
const when = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", ", ") + " UTC";

export function ReviewPanel({ r, title = "The agent's review" }: { r: Review; title?: string }) {
  const verdict = r.error ? "No review" : r.withhold ? "Concern: holds the slice back" : r.conclusion === "concern" ? "Concern, not enough to hold back" : "No concern found";
  const cls = r.error ? "not_yet" : r.withhold ? "withheld" : r.conclusion === "concern" ? "not_yet" : "earned";
  return (
    <section className="review" aria-label={title}>
      <h3>{title}</h3>
      <p className="muted small">
        {r.context === "watcher" ? "Run by the watcher on its own" : r.context === "hunt" ? "Run while looking for a demo case" : "Run on request"} · {when(r.at)} · {r.steps.length} investigation step{r.steps.length === 1 ? "" : "s"} · confidence {r.confidence}
      </p>
      <div className={`verdict ${cls}`}>{verdict}</div>
      <p><strong>{r.headline}</strong></p>
      {r.why && <p>{r.why}</p>}
      {r.steps.length > 0 && (
        <>
          <h4>What it looked at</h4>
          <ol className="steps">
            {r.steps.map((s, i) => (
              <li key={i}><strong>{TOOL_WORDS[s.tool] ?? s.tool}</strong> <span className="muted">({s.input})</span>: {s.saw}</li>
            ))}
          </ol>
        </>
      )}
      {r.findings.length > 0 && (
        <>
          <h4>What it concluded</h4>
          <table className="log">
            <thead><tr><th>Question</th><th>Looked at</th><th>Found</th><th></th></tr></thead>
            <tbody>
              {r.findings.map((f, i) => (
                <tr key={i}><td>{f.question}</td><td>{f.looked_at}</td><td>{f.found}</td><td>{WEIGHT[f.weight]}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="muted small">
        The agent ({r.model}) can only hold a slice back. A release still needs every fixed check to pass and the checker&rsquo;s signature. It works from CoinGecko data and sees counts, shares, ages and wallet links, never prices. A hold-back counts only when the agent is highly confident and names a concern it found. {COPY.attribution}.
      </p>
    </section>
  );
}
