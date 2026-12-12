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
      <p>These teams published founder packages that unlock at multiples of their ICO price, judged by a 90-day average after a long minimum wait. These are counterfactuals: the first time {COPY.name}&rsquo;s checker, run every 15 minutes on CoinGecko&rsquo;s hourly data, would have marked 2× the ICO price earned.</p>
      <table className="log">
        <thead><tr><th>Team</th><th>Milestone</th><th>Week judged</th><th>{COPY.name}</th><th>Their 90-day rule</th></tr></thead>
        <tbody>{ico.map((c) => (
          <tr key={c.name}>
            <td><Link href={`/cases/${c.name}`}>{c.token}</Link></td>
            <td>{c.milestone}</td>
            <td>{fmtDate(c.holdWindow[0])} to {fmtDate(c.holdWindow[1])}{c.ours.outcome !== "EARNED" && <span className="muted"> (its best week; never earned)</span>}</td>
            <td><strong>{COPY.outcomeByName[c.ours.outcome]}</strong>: {c.ours.reason}. {c.evidence.hoursAtOrAbove} of {c.evidence.tradedHours} traded hours held.</td>
            <td className="small">{c.theirRule?.replace(/^Their own rule, a 90-day average of hourly closes on the MetaDAO pool alone, /, "").replace(/^./, (x) => x.toUpperCase())}</td>
          </tr>))}</tbody>
      </table>
      <p className="labels muted small">Replay on CoinGecko data · counterfactuals: each case page says why · not {COPY.name} users · {COPY.attribution}</p>

      <h2 style={{ marginTop: "2rem" }}>Streamflow price locks that opened</h2>
      <ul>{sf.map(({ n, c }) => <li key={n}><Link href={`/cases/${n}`}>{c!.token}</Link></li>)}</ul>
    </>
  );
}
