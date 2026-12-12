import Link from "next/link";
import { loadCase, IcoCase } from "@/lib/cases";
import "./proof.css";

// Screen 5 (v3): how Cerberus would have helped, then one compact row per team (N42, N44, N45).
// Words: Longtail/landing-pitch.md, "### 5 (v3, 12 Dec…)", verbatim (marketing).
// A cell is [mark, words]: "pays" filled dot, "no" empty dot, "spike" the bad payout (red).
type Cell = ["pays" | "no" | "spike", string];
export const PROOF = {
  head: "What Cerberus would have done for 4 real teams",
  sub: "On MetaDAO, a Solana launch platform, founders get more tokens as the price rises. We replayed four of these deals at the same first target, double the sale price, hour by hour.",
  panels: [
    ["For founders: a fair test that decides sooner.", "A three month average can’t say yes before three months of trading. A week held can. For Rip Cars, that was 54 days sooner. Cerberus changes only the price test; the team’s minimum wait still applies."], // N44, N45, N51
    ["For holders: a spike can’t pay the team out.", "Credible touched double on 24 days but never held a week. A spike lock would have paid the team; Cerberus wouldn’t have."], // N42, N44
  ],
  cols: ["Team", "What happened", "Without Cerberus", "With Cerberus’s price test"],
  takeaway: "Cerberus’s price test passes when growth holds for a week. Not on a spike, and without waiting three months for an average.",
  // Judge run 2 (landing-pitch.md), N43/N55: Cerberus replaces only the price test; each team’s minimum wait stays.
  wait: "Cerberus changes the price test, not the wait. These deals also set a minimum wait before any share can unlock: 18 months for Umbra and Credible. Rip Cars’ was originally 18 months, until it removed it in Sep 2026. Cerberus would keep each team’s wait as agreed.",
  // Judge-review addition (landing-pitch.md, 12 Dec), N44, N45: fairness to holders, same weight as the takeaway.
  tradeoff: ["The tradeoff:", "a week is faster than three months, so a week that later fades still passes the first share’s price test, as with Umbra. Cerberus guards against spikes, not against every later dip. Each later share needs its own target to hold a week."] as [string, string],
};
const TABLE: { name: string; did: string; without: Cell; with: Cell }[] = [
  { name: "ripcars", did: "Doubled and held there for months.", without: ["pays", "Their three month average first reached double 54 days later. Most of that gap is the test’s length: a three month average needs three months of data."], with: ["pays", "Would pass 30 Aug 2026, after a week held."] }, // N44, N45, N51
  { name: "avici", did: "Held double for a week in June.", without: ["no", "Their own rule hasn’t reached it yet."], with: ["pays", "Would pass 18 Jun 2026."] }, // N44, N45
  { name: "umbra", did: "Held double for one week, just barely, then slipped back.", without: ["no", "Their own rule hasn’t reached it yet."], with: ["pays", "Would pass 10 Nov 2026, for the one week it held."] }, // N44, N45
  { name: "credible", did: "Touched double on 24 days, never for a week.", without: ["spike", "Their own rule hasn’t reached double either. A lock that opens on one price reading would have paid on any of those 24 days."], with: ["no", "Wouldn’t pass. A spike isn’t growth."] }, // N42, N44
];
const Mark = ({ c }: { c: Cell }) => <span className="l-out"><span className={`l-mark ${c[0]}`} aria-hidden="true" />{c[1]}</span>;

/** The two benefit panels and the per-team table. Headline, sub, takeaway and label are placed by each page. */
export function ProofBlock({ link = false }: { link?: boolean }) {
  return (
    <>
      <div className="l-panels">
        {PROOF.panels.map(([h, t]) => (
          <article key={h} className="l-panel">
            <h3>{h}</h3>
            <p>{t}</p>
          </article>
        ))}
      </div>
      <table className="l-table" aria-label={PROOF.head}>
        <colgroup><col className="c-team" /><col className="c-did" /><col /><col className="c-cerb" /></colgroup>
        <thead>
          <tr>{PROOF.cols.map((h, i) => <th key={h} scope="col" className={i === 3 ? "is-c" : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {TABLE.map((r) => {
            const token = loadCase<IcoCase>(r.name)?.token ?? r.name;
            return (
              <tr key={r.name}>
                <th scope="row">{link ? <Link href={`/cases/${r.name}`}>{token}</Link> : token}</th>
                <td className="is-did">{r.did}</td>
                <td data-label={PROOF.cols[2]}><Mark c={r.without} /></td>
                <td data-label={PROOF.cols[3]} className="is-c"><Mark c={r.with} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
