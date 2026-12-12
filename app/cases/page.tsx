import Link from "next/link";
import { CASES_PAGE as P } from "@/lib/casesPlain";
import { ProofBlock, PROOF } from "@/components/ProofBlock";
import { BACKTEST_CASES as BT, BACKTEST_COUNT_URL } from "@/lib/backtest";
import { COPY } from "@/lib/copy";
import "../plain.css";

// Words: Longtail/pages-plain.md, "## /cases" (marketing), verbatim. Section 2 is the landing's 4-team block, word for word.
export const metadata = { title: "Cases" };
const LABEL = "Replay of what Cerberus would have done, on past price data, as of 12 Dec 2026. These teams don’t use Cerberus. This shows when Cerberus’s price test would have passed, not what they were actually paid. Data by CoinGecko API.";

export default function Cases() {
  return (
    <div className="p-page">
      <header className="p-top">
        <h1>{P.title}</h1>
        <p className="p-lede">{P.lede}</p>
      </header>

      <section className="p-sec" aria-labelledby="spike-h">
        <h2 id="spike-h" className="p-h2">{P.spikeHead}</h2>
        <p className="p-intro">{P.spikeIntro}</p>
        <table className="p-cmp">
          <thead><tr>{P.spikeCols.map((h, i) => <th key={h} scope="col" className={i === 2 ? "is-c" : undefined}>{h}</th>)}</tr></thead>
          <tbody>
            {P.spikeRows.map((r) => (
              <tr key={r.name}>
                <th scope="row"><Link href={`/cases/${r.name}`}>{r.lock}<span aria-hidden="true"> →</span></Link></th>
                <td data-label={P.spikeCols[1]}><span className="p-out"><i className="p-dot opened" aria-hidden="true" />{r.happened}</span></td>
                <td data-label={P.spikeCols[2]} className="is-c"><span className="p-out"><i className="p-dot locked" aria-hidden="true" />{r.under}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="p-label">{P.spikeLabel}</p>
      </section>

      {/* The backtest on all 137 Streamflow price locks (N57 to N60, marketing verbatim). The landing band links here. */}
      <section className="p-sec p-bt" id="backtest" aria-labelledby="backtest-h">
        <h2 id="backtest-h" className="p-h2">{BT.head}</h2>
        <p className="p-intro">{BT.lead}</p>
        <div className="p-bt-parts">
          {BT.parts.map((part) => (
            <div key={part.head} className="p-bt-part">
              <h3 className="p-h3">{part.head}</h3>
              {part.intro && <p className="p-bt-intro">{part.intro}</p>}
              <ul className="p-bt-list">{part.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
        <div className="p-bt-one">
          <h3 className="p-h3">{BT.one.head}</h3>
          <p>{BT.one.text}</p>
        </div>
        <div className="p-bt-part p-bt-not">
          <h3 className="p-h3">{BT.not.head}</h3>
          <ul className="p-bt-list">
            {BT.not.items.map((t) => <li key={t}>{t}</li>)}
            <li>Rerun it: <code className="mono">{BT.rerun}</code>. <a className="p-bt-count" href={BACKTEST_COUNT_URL}>Count it yourself<span aria-hidden="true"> →</span></a></li>
          </ul>
        </div>
        <p className="p-label">{COPY.attribution}.</p>
      </section>

      <section className="p-sec" aria-labelledby="deals-h">
        <h2 id="deals-h" className="p-h2">{P.dealsHead}</h2>
        <h3 className="p-h3">{PROOF.head}</h3>
        <p className="p-intro">{PROOF.sub}</p>
        <div className="p-proof"><ProofBlock link /></div>
        <p className="p-take p-wait">{PROOF.wait}</p>
        <p className="p-take">{PROOF.takeaway}</p>
        <p className="p-take p-tradeoff"><b>{PROOF.tradeoff[0]}</b> {PROOF.tradeoff[1]}</p>
        <p className="p-label">{LABEL}</p>
      </section>

      <section className="p-sec" id="held-back" aria-labelledby="held-h">
        <h2 id="held-h" className="p-h2">What a held-back payout looks like</h2>
        <p className="p-take">The price target was met, but 92% of the buying came from wallets the team funded (the limit is 25%), so the share stayed locked. The checker signed that decision and the program recorded it on Solana.</p>
        <p className="p-take"><Link href="/lock/7d5aNyK1cTznS4B4wf7teXPwPAtvpP7cxqYyZtg5eRoM">See the held-back lock<span aria-hidden="true"> →</span></Link></p>
        <p className="p-label">Illustration: staged on Solana’s test network with our own wallets. The market and trades are made up, because the test network has no CoinGecko market.</p>
      </section>
    </div>
  );
}
