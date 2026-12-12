import Link from "next/link";
import { CASES_PAGE as P } from "@/lib/casesPlain";
import { ProofBlock, PROOF } from "@/components/ProofBlock";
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
    </div>
  );
}
