import { notFound } from "next/navigation";
import Link from "next/link";
import { COPY, notUserCaption } from "@/lib/copy";
import { loadCase, fmtDate, sfWords, STREAMFLOW_CASES, StreamflowCase, ICO_CASES, IcoCase } from "@/lib/cases";
import { HourStrip, StripLegend } from "@/components/HourStrip";
import { theirRule, atUtc, icoVerdict } from "../theirs";

export function generateStaticParams() { return [...STREAMFLOW_CASES, ...ICO_CASES].map((name) => ({ name })); }

const TX_LABEL: Record<string, string> = { dust_buy: "The dust buy", trigger: "Streamflow's unlock (price written and tokens released)", withdrawal: "The withdrawal" };

// Case-specific facts from VERIFIED-NUMBERS.md (N42), shown beside the verdict they explain.
const EXTRA: Record<string, string> = {
  credible: "Its daily high touched 2× on 24 days, so a lock that opens on one price reading would have opened. Its daily closes never held 2× for 7 days in a row (CoinGecko daily candles, deepest pool).",
};

export default async function Case({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (ICO_CASES.includes(name)) { const ic = loadCase<IcoCase>(name); if (!ic) notFound(); return <IcoCaseView c={ic} />; }
  const c = STREAMFLOW_CASES.includes(name) ? loadCase<StreamflowCase>(name) : null;
  if (!c) notFound();
  return (
    <>
      <p className="crumb"><Link href="/cases">&lsaquo; All cases</Link></p>
      <h1 className="title-sm">{c.token}, {fmtDate(c.replayedAt)}</h1>
      <p className="sub">A Streamflow price lock that opened on one price reading, and the same moment checked by {COPY.name}&rsquo;s seven day rule.</p>
      <section className="stage" aria-label="Verdicts">
        <div className="stage-grid even">
          <div className="stage-col">
            <p className="who-line">Streamflow&rsquo;s price lock, created {fmtDate(c.lockCreated)}</p>
            <div className="verdict xl opened">Opened</div>
            <p className="because">{sfWords(c.streamflow)}</p>
          </div>
          <div className="stage-col">
            <p className="who-line">The same lock under {COPY.name}, checked at the second it opened</p>
            <div className={`verdict xl ${c.ours.outcome.toLowerCase()}`}>{COPY.outcomeByName[c.ours.outcome]}</div>
            <p className="because"><strong>{c.ours.reason}.</strong> {c.ours.explanation}</p>
            <div className="strip-wrap"><HourStrip mask={c.evidence.hourMask} label={c.ours.explanation} /><StripLegend /></div>
          </div>
        </div>
        <p className="labels">{COPY.replayCardLabel}{notUserCaption(c.token) && <><br />{notUserCaption(c.token)}</>}</p>
      </section>
      <div className="panel" data-reveal>
        <h3>What was checked</h3>
        <dl className="facts">
          <dt>Pools counted</dt><dd>{c.pools.length}</dd>
          <dt>Traded hours in the window</dt><dd>{c.evidence.tradedHours} of {c.evidence.fullHours}</dd>
          <dt>Hours at or above the target</dt><dd>{c.evidence.hoursAtOrAbove}</dd>
          <dt>Not applied to past windows</dt><dd>The real trader and team funding checks need live trade lists, which CoinGecko keeps for a short time.</dd>
        </dl>
      </div>
      <div className="panel" data-reveal>
        <h3>Transactions</h3>
        <ul>{Object.entries(c.txs).map(([k, tx]) => <li key={k}><a href={`https://solscan.io/tx/${tx}`}>{TX_LABEL[k] ?? k}</a></li>)}</ul>
        <p className="muted small">{c.label}. The target is the lock&rsquo;s own, read from Streamflow&rsquo;s contract; it isn&rsquo;t shown here.</p>
      </div>
    </>
  );
}

function IcoCaseView({ c }: { c: IcoCase }) {
  const cls = c.ours.outcome.toLowerCase();
  const earned = c.ours.outcome === "EARNED";
  const t = theirRule(c);
  return (
    <>
      <p className="crumb"><Link href="/cases">&lsaquo; All cases</Link></p>
      <h1 className="title-sm">{c.token}: the first milestone, {c.milestone}</h1>
      <p className="sub">The team&rsquo;s founder package unlocks at multiples of its ICO price. Did {c.milestone} hold for a full week, across the markets that count, at a moment {COPY.name}&rsquo;s checker could confirm?</p>
      <section className="stage" aria-label="Verdict">
        <div className={`stage-grid${t ? "" : " even"}`}>
          <div className="stage-col">
            <p className="who-line">{COPY.name}&rsquo;s seven day hold, checked every 15 minutes</p>
            <div className={`verdict xl cf ${cls}`}>{icoVerdict(c.ours.outcome)}</div>
            <p className="when-line">{earned ? atUtc(c.holdWindow[1], fmtDate) : `Never held a week, so it would never have earned. Its best week: ${fmtDate(c.holdWindow[0])} to ${fmtDate(c.holdWindow[1])}`}</p>
            <p className="because"><strong>{c.ours.reason}.</strong> {c.ours.explanation}</p>
            {EXTRA[c.name] && <p className="detail more-line">{EXTRA[c.name]}</p>}
            <div className="strip-wrap"><HourStrip mask={c.evidence.hourMask} label={c.ours.explanation} /><StripLegend /></div>
          </div>
          {t && (
            <div className="stage-col">
              <p className="who-line">Their own rule: a 90 day average of hourly closes, on the MetaDAO pool alone</p>
              <div className="verdict lg">{t.reached ?? "Never reached 2×"}</div>
              {t.daysAfter !== null && t.daysAfter > 0 && <p className="gap-note">{t.daysAfter} days after {COPY.name}</p>}
              <p className="detail">{t.reached ? t.detail : `${t.rest}.`}</p>
            </div>
          )}
        </div>
        <p className="labels">{c.label}</p>
      </section>
      <div className="panel">
        <h3>What was checked</h3>
        <dl className="facts">
          <dt>Markets counted</dt><dd>{c.pools.map((p) => `${p.name} on ${p.dex}`).join("; ")}</dd>
          <dt>Traded hours in the week</dt><dd>{c.evidence.tradedHours} of {c.evidence.fullHours}</dd>
          <dt>Hours at or above the milestone</dt><dd>{c.evidence.hoursAtOrAbove} of {c.evidence.tradedHours} (at least 90% needed)</dd>
          <dt>Which week</dt><dd>{c.windowChosen}</dd>
          <dt>Not applied to past windows</dt><dd>The real trader and team funding checks need live trade lists, which CoinGecko keeps for a short time. This is the price hold test only.</dd>
        </dl>
        <p className="muted small">The ICO price is the team&rsquo;s public sale price; it isn&rsquo;t shown here. {COPY.attribution}.</p>
      </div>
    </>
  );
}
