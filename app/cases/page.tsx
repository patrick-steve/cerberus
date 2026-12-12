import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, fmtDate, ICO_CASES, IcoCase, STREAMFLOW_CASES, StreamflowCase } from "@/lib/cases";

export const metadata = { title: "Cases" };

export default function Cases() {
  const ico = ICO_CASES.map((n) => loadCase<IcoCase>(n)).filter((c): c is IcoCase => !!c);
  const sf = STREAMFLOW_CASES.map((n) => ({ n, c: loadCase<StreamflowCase>(n) })).filter((x) => !!x.c);
  return (
    <>
      <h1>Cases</h1>
      <h2>MetaDAO founder packages, replayed</h2>
      <p>These teams published founder packages that unlock at multiples of their ICO price. Their minimum unlock time hasn&rsquo;t passed, so these are counterfactuals: what {COPY.name}&rsquo;s checker would have said about the first milestone, 2× the ICO price, on CoinGecko&rsquo;s hourly data.</p>
      <table className="log">
        <thead><tr><th>Team</th><th>Milestone</th><th>Week judged</th><th>Verdict</th></tr></thead>
        <tbody>{ico.map((c) => (
          <tr key={c.name}>
            <td><Link href={`/cases/${c.name}`}>{c.token}</Link></td>
            <td>{c.milestone}</td>
            <td>{fmtDate(c.holdWindow[0])} to {fmtDate(c.holdWindow[1])}</td>
            <td><strong>{COPY.outcomeByName[c.ours.outcome]}</strong>: {c.ours.reason}. {c.evidence.hoursAtOrAbove} of {c.evidence.tradedHours} traded hours held.</td>
          </tr>))}</tbody>
      </table>
      <p className="labels muted small">Replay on CoinGecko data · counterfactual: these teams&rsquo; minimum unlock time hasn&rsquo;t passed · not {COPY.name} users · {COPY.attribution}</p>

      <h2 style={{ marginTop: "2rem" }}>Streamflow price locks that opened</h2>
      <ul>{sf.map(({ n, c }) => <li key={n}><Link href={`/cases/${n}`}>{c!.token}</Link></li>)}</ul>
    </>
  );
}
