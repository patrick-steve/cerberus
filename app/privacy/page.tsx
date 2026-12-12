import Link from "next/link";

export const metadata = { title: "Privacy" };

// Facts only, each checked against the code by the build session (12 Dec 2026). Approved by marketing.
export default function Privacy() {
  return (
    <article className="legal-page">
      <p className="crumb"><Link href="/">&lsaquo; Home</Link></p>
      <h1>Privacy</h1>
      <p className="lede">Cerberus is a hackathon demo running on Solana devnet.</p>
      <dl className="legal-list">
        <div><dt>Tracking</dt><dd>The app has no analytics, no cookies and no tracking scripts. It is hosted on Vercel, which keeps its own standard request logs.</dd></div>
        <div><dt>What we store</dt><dd>Lock records and rules, drafts, verdicts, watcher runs, agent reviews and cached CoinGecko market data, in Upstash Redis or the project&rsquo;s data files.</dd></div>
        <div><dt>What you type</dt><dd>The sentence you type on <Link href="/create">Create a lock</Link> is sent to Anthropic&rsquo;s API (Claude) to draft the rule, so don&rsquo;t type anything private. The agent&rsquo;s reading of it is cached, keyed by a hash of the text.</dd></div>
        <div><dt>Market data</dt><dd>Market data is fetched from CoinGecko.</dd></div>
        <div><dt>Public by design</dt><dd>Locks, verdicts and transactions are public on Solana devnet.</dd></div>
        <div><dt>Advice</dt><dd>Nothing on this site is financial advice.</dd></div>
      </dl>
    </article>
  );
}
