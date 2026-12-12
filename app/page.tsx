import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, fmtDate, sfWords, EarnedCase, StreamflowCase } from "@/lib/cases";
import { HourStrip, StripLegend } from "@/components/HourStrip";

export default function Home() {
  const z = loadCase<StreamflowCase>("zesty")!;
  const u = loadCase<EarnedCase>("useless")!;
  const u2 = u.milestones[0];
  return (
    <>
      <h1>{COPY.tagline}</h1>
      <p className="lede">
        A team locks its own tokens. Each slice can come out early, but only when the market has held a milestone for
        a whole week, across every pool where the token trades, on real trades the team didn&rsquo;t make. Whatever
        hasn&rsquo;t been earned comes out on a fixed date anyway.
      </p>

      <section className="case" aria-labelledby="zesty-h">
        <header>
          <h2 id="zesty-h">zesty, {fmtDate(z.replayedAt)}</h2>
          <Link href="/cases/zesty">The full case</Link>
        </header>
        <p className="labels">{COPY.replayCardLabel}</p>
        <div className="row">
          <div className="who">Streamflow&rsquo;s price lock<span>one price reading at the target</span></div>
          <div><div className="verdict opened">Opened</div><p>{sfWords(z.streamflow)}</p></div>
        </div>
        <div className="row">
          <div className="who">The same lock under {COPY.name}<span>the lock&rsquo;s own target, held for 7 days</span></div>
          <div>
            <div className="verdict not_yet">{COPY.outcomeByName[z.ours.outcome]}</div>
            <p>{z.ours.explanation}</p>
            <HourStrip mask={z.evidence.hourMask} label={z.ours.explanation} />
          </div>
        </div>
      </section>

      <section className="case" aria-labelledby="useless-h">
        <header>
          <h2 id="useless-h">USELESS, {fmtDate(u.holdWindow[0])} to {fmtDate(u.holdWindow[1])}</h2>
          <Link href="/lock/Ckkt1SqDFrJJhdNDh2HrJzzRQYKefqZh7dc9yxkw5EJj">The devnet lock</Link>
        </header>
        <p className="labels">{COPY.replayCardLabel}<br />{COPY.hypotheticalLabel}<br />{COPY.notUserLabel("USELESS")}</p>
        <div className="row">
          <div className="who">Milestone 1<span>2× its mid-August average</span></div>
          <div>
            <div className="verdict earned">{COPY.outcomeByName[u2.outcome]}</div>
            <p>{u2.explanation}</p>
            <HourStrip mask={u2.evidence.hourMask} label={u2.explanation} />
          </div>
        </div>
        {u.milestones.slice(1).map((m) => (
          <div className="row" key={m.milestone}>
            <div className="who">Milestone {u.milestones.indexOf(m) + 1}<span>{m.milestone}× its mid-August average</span></div>
            <div><div className={`verdict ${m.outcome.toLowerCase()}`}>{COPY.outcomeByName[m.outcome]}</div><p>{m.explanation}</p></div>
          </div>
        ))}
        <StripLegend />
      </section>

      <div className="actions">
        <Link className="button" href="/create">Create a lock</Link>
        <Link className="button quiet" href="/check">Check a token&rsquo;s locks</Link>
      </div>
      <p className="muted small">
        Other replays: <Link href="/cases/0x">0x, 28 Aug 2026</Link> and <Link href="/cases/fkeupw">FkeuPW, 1 Jul 2026</Link>.
        What a withheld milestone looks like: <Link href="/lock/7d5aNyK1cTznS4B4wf7teXPwPAtvpP7cxqYyZtg5eRoM">an illustration staged on devnet with our own wallets</Link>.
        The checker at work: <Link href="/watcher">the watcher&rsquo;s run log</Link>.
      </p>
    </>
  );
}
