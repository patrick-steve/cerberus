import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, fmtDate, sfWords, ICO_CASES, IcoCase, STREAMFLOW_CASES, StreamflowCase } from "@/lib/cases";
import { theirRule, icoVerdict } from "./theirs";

export const metadata = { title: "Cases" };

export default function Cases() {
  const ico = ICO_CASES.map((n) => loadCase<IcoCase>(n)).filter((c): c is IcoCase => !!c);
  const sf = STREAMFLOW_CASES.map((n) => ({ n, c: loadCase<StreamflowCase>(n) })).filter((x): x is { n: string; c: StreamflowCase } => !!x.c);
  return (
    <>
      <h1>9 Solana teams (MetaDAO) promise their founders pay at 2× their sale price</h1>
      <p className="lede">
        We replayed four of their packages with {COPY.name}&rsquo;s exact checker, run every 15 minutes on CoinGecko&rsquo;s hourly data,
        and asked when 2× the ICO price would first have been earned. Each one is a counterfactual; its page says why.
      </p>

      <div className="list-head" aria-hidden="true"><span>Team</span><span>{COPY.name}, 7-day hold</span><span>Their own rule, 90-day average</span><span /></div>
      <ul className="case-list">
        {ico.map((c) => {
          const t = theirRule(c);
          const earned = c.ours.outcome === "EARNED";
          return (
            <li key={c.name}>
              <Link className="case-link" href={`/cases/${c.name}`}>
                <span className="team">{c.token}<span>{c.milestone}</span></span>
                <span className="ours">
                  <span className={`verdict ${c.ours.outcome.toLowerCase()}`}>{icoVerdict(c.ours.outcome)}</span>
                  <small>{earned ? `${/^The first check/.test(c.windowChosen) ? "Would first have earned" : "Would have earned at the earliest check the data allows,"} ${fmtDate(c.holdWindow[1])}; ${c.evidence.hoursAtOrAbove} of ${c.evidence.tradedHours} traded hours held` : `Never held a week, so it would never have earned; its best week held ${c.evidence.hoursAtOrAbove} of ${c.evidence.tradedHours} traded hours`}</small>
                </span>
                <span className="theirs">
                  {t?.reached ? <><b>Reached 2× on {t.reached}</b>{t.daysAfter !== null && <small>{t.daysAfter} days after {COPY.name}</small>}</> : <><b>Never reached 2×</b><small>{t?.rest}</small></>}
                </span>
                <span className="go" aria-hidden="true">&rsaquo;</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="list-labels">Replay on CoinGecko data · counterfactuals: each case page says why · not {COPY.name} users · {COPY.attribution}</p>

      <h2 style={{ marginTop: "4.5rem" }}>Streamflow price locks that opened on a spike</h2>
      <p className="sub">Real locks that released tokens on one price reading. The same moment, checked by {COPY.name}&rsquo;s 7-day rule.</p>
      <div className="list-head" aria-hidden="true"><span>Lock</span><span>{COPY.name}, at the second it opened</span><span>Streamflow&rsquo;s price lock</span><span /></div>
      <ul className="case-list">
        {sf.map(({ n, c }) => (
          <li key={n}>
            <Link className="case-link" href={`/cases/${n}`}>
              <span className="team">{c.token}<span>{fmtDate(c.replayedAt)}</span></span>
              <span className="ours">
                <span className={`verdict ${c.ours.outcome.toLowerCase()}`}>{COPY.outcomeByName[c.ours.outcome]}</span>
                <small>{c.ours.reason}</small>
              </span>
              <span className="theirs"><b className="st withheld">Opened</b><small>{sfWords(c.streamflow)}</small></span>
              <span className="go" aria-hidden="true">&rsaquo;</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="list-labels">{COPY.replayCardLabel}</p>
    </>
  );
}
