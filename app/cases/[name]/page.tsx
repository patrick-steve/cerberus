import { notFound } from "next/navigation";
import { unhyphen } from "@/lib/plain";
import Link from "next/link";
import { loadCase, STREAMFLOW_CASES, StreamflowCase, ICO_CASES, IcoCase } from "@/lib/cases";
import { CASE_PLAIN, NOT_TESTED, SPIKE_LABEL, dealLabel, TX_PLAIN } from "@/lib/casesPlain";
import { HourStrip, StripLegend } from "@/components/HourStrip";
import "../../plain.css";

// One pattern for all seven cases (Longtail/pages-plain.md, marketing, verbatim): the meaning first, the decision
// as a badge, what happened, their own rule (or what Cerberus would have done), the evidence, what this doesn't
// test, and the complete label. The checker's own sentence stays as small print under the evidence.
export function generateStaticParams() { return [...STREAMFLOW_CASES, ...ICO_CASES].map((name) => ({ name })); }
export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const c = loadCase<IcoCase | StreamflowCase>(name);
  return { title: c ? `${c.token} case` : "Case" };
}

export default async function Case({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const p = CASE_PLAIN[name];
  const c = p && (ICO_CASES.includes(name) || STREAMFLOW_CASES.includes(name)) ? loadCase<IcoCase & Partial<StreamflowCase>>(name) : null;
  if (!p || !c) notFound();
  const txs = p.kind === "spike" ? Object.entries(c.txs ?? {}) : [];

  return (
    <article className="p-page p-case">
      <p className="p-crumb"><Link href="/cases"><span aria-hidden="true" className="p-back">←</span>All cases</Link></p>
      <header className="p-top">
        <p className="p-kicker">{c.token}</p>
        <h1 className="p-meaning">{p.meaning}</h1>
        {p.descriptor && <p className="p-descriptor">{p.descriptor}</p>}
        <div className="p-badges">
          {p.badges.map((b) => <span key={b.text} className={`p-badge ${b.tone}`}><i className="p-dot" aria-hidden="true" />{b.text}</span>)}
        </div>
      </header>

      <div className="p-blocks">
        <section className="p-block">
          <h2>What happened</h2>
          <p>{p.happened}</p>
          {p.sowhat && <p className="p-sowhat"><b>{p.sowhat[0]}</b> {p.sowhat[1]}</p>}
          {p.wait && <p className="p-take p-wait">{p.wait}</p>}
        </section>
        {p.second && (
          <section className="p-block">
            <h2>{p.second.head}</h2>
            <p>{p.second.text}</p>
            {p.note && <p className="p-aside">{p.note}</p>}
          </section>
        )}
      </div>

      <section className="p-block p-evidence">
        <h2>The evidence</h2>
        {p.evidence && <ul className="p-facts">{p.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
        {txs.length > 0 && (
          <p className="p-txs">Transactions: {txs.map(([k, tx], i) => <span key={k}>{i > 0 && " · "}<a href={`https://solscan.io/tx/${tx}`}>{TX_PLAIN[k] ?? k}</a></span>)}</p>
        )}
        {p.buyer && (
          <div id="buyer" className="p-buyer">
            <h3>{p.buyer.head}</h3>
            <p>{p.buyer.text}</p>
          </div>
        )}
        <div className="strip-wrap p-strip"><HourStrip mask={c.evidence.hourMask} label={unhyphen(c.ours.explanation)} /><StripLegend mask={c.evidence.hourMask} /></div>
        <p className="p-exact">The checker&rsquo;s exact words: {c.ours.reason}. {unhyphen(c.ours.explanation)}</p>
      </section>

      <section className="p-block">
        <h2>What this doesn&rsquo;t test</h2>
        <p>{NOT_TESTED}</p>
      </section>

      <p className="p-label">{p.kind === "deal" ? dealLabel(c.token) : SPIKE_LABEL}</p>
    </article>
  );
}
