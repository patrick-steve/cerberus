import { notFound } from "next/navigation";
import Link from "next/link";
import { COPY, notUserCaption } from "@/lib/copy";
import { loadCase, fmtDate, sfWords, STREAMFLOW_CASES, StreamflowCase, ICO_CASES, IcoCase } from "@/lib/cases";
import { HourStrip, StripLegend } from "@/components/HourStrip";

export function generateStaticParams() { return [...STREAMFLOW_CASES, ...ICO_CASES].map((name) => ({ name })); }

const TX_LABEL: Record<string, string> = { dust_buy: "The dust buy", trigger: "Streamflow's unlock (price written and tokens released)", withdrawal: "The withdrawal" };

export default async function Case({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (ICO_CASES.includes(name)) { const ic = loadCase<IcoCase>(name); if (!ic) notFound(); return <IcoCaseView c={ic} />; }
  const c = STREAMFLOW_CASES.includes(name) ? loadCase<StreamflowCase>(name) : null;
  if (!c) notFound();
  return (
    <>
      <p className="muted"><Link href="/">Home</Link></p>
      <h1>{c.token}, {fmtDate(c.replayedAt)}</h1>
      <p className="labels muted small">{COPY.replayCardLabel}{notUserCaption(c.token) && <><br />{notUserCaption(c.token)}</>}</p>
      <section className="case">
        <div className="row">
          <div className="who">Streamflow&rsquo;s price lock<span>created {fmtDate(c.lockCreated)}</span></div>
          <div><div className="verdict opened">Opened</div><p>{sfWords(c.streamflow)}</p></div>
        </div>
        <div className="row">
          <div className="who">The same lock under {COPY.name}<span>checked at the second it opened</span></div>
          <div>
            <div className="verdict not_yet">{COPY.outcomeByName[c.ours.outcome]}</div>
            <p><strong>{c.ours.reason}.</strong> {c.ours.explanation}</p>
            <HourStrip mask={c.evidence.hourMask} label={c.ours.explanation} />
            <StripLegend />
          </div>
        </div>
      </section>
      <div className="panel">
        <h3>What was checked</h3>
        <dl className="facts">
          <dt>Pools counted</dt><dd>{c.pools.length}</dd>
          <dt>Traded hours in the window</dt><dd>{c.evidence.tradedHours} of {c.evidence.fullHours}</dd>
          <dt>Hours at or above the target</dt><dd>{c.evidence.hoursAtOrAbove}</dd>
          <dt>Not applied to past windows</dt><dd>The real-trader and team-funding checks need live trade lists, which CoinGecko keeps for a short time.</dd>
        </dl>
      </div>
      <div className="panel">
        <h3>Transactions</h3>
        <ul>{Object.entries(c.txs).map(([k, tx]) => <li key={k}><a href={`https://solscan.io/tx/${tx}`}>{TX_LABEL[k] ?? k}</a></li>)}</ul>
        <p className="muted small">{c.label}. The target is the lock&rsquo;s own, read from Streamflow&rsquo;s contract; it isn&rsquo;t shown here.</p>
      </div>
    </>
  );
}

function IcoCaseView({ c }: { c: IcoCase }) {
  const cls = c.ours.outcome.toLowerCase();
  return (
    <>
      <p className="muted"><Link href="/cases">All cases</Link></p>
      <h1>{c.token}: {c.milestone}</h1>
      <p className="labels muted small">{c.label}</p>
      <p className="lede">This team published a founder package that unlocks at multiples of its ICO price. Here is the same first milestone, {c.milestone}, judged by {COPY.name}&rsquo;s exact checker on CoinGecko&rsquo;s hourly data: did it hold for a full week, across the markets that count, at a moment the checker could confirm?</p>
      <section className="case">
        <div className="row">
          <div className="who">{c.milestone}<span>week of {fmtDate(c.holdWindow[0])} to {fmtDate(c.holdWindow[1])}</span></div>
          <div>
            <div className={`verdict ${cls}`}>{COPY.outcomeByName[c.ours.outcome]}</div>
            <p><strong>{c.ours.reason}.</strong> {c.ours.explanation}</p>
            <HourStrip mask={c.evidence.hourMask} label={c.ours.explanation} />
            <StripLegend />
          </div>
        </div>
      </section>
      <div className="panel">
        <h3>What was checked</h3>
        <dl className="facts">
          <dt>Markets counted</dt><dd>{c.pools.map((p) => `${p.name} on ${p.dex}`).join("; ")}</dd>
          <dt>Traded hours in the week</dt><dd>{c.evidence.tradedHours} of {c.evidence.fullHours}</dd>
          <dt>Hours at or above the milestone</dt><dd>{c.evidence.hoursAtOrAbove} of {c.evidence.tradedHours} (at least 90% needed)</dd>
          <dt>Which week</dt><dd>{c.windowChosen}</dd>
          {c.theirRule && <><dt>The team&rsquo;s own rule</dt><dd>{c.theirRule}</dd></>}
          <dt>Not applied to past windows</dt><dd>The real-trader and team-funding checks need live trade lists, which CoinGecko keeps for a short time. This is the price-hold test only.</dd>
        </dl>
        <p className="muted small">The ICO price is the team&rsquo;s public sale price; it isn&rsquo;t shown here. {COPY.attribution}.</p>
      </div>
    </>
  );
}
