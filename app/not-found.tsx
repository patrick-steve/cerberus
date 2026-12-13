import Link from "next/link";

export const metadata = { title: "Nothing here" };

// Branded 404 (landing-page-design B10): the mark, a plain sentence and real ways onward.
export default function NotFound() {
  return (
    <section className="lost" aria-labelledby="lost-h">
      <svg className="lost-mark" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2">
        <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="3" fill="var(--raised-2)" stroke="var(--line)" />
      </svg>
      <p className="lost-code">404</p>
      <h1 id="lost-h">Nothing here</h1>
      <p className="lede">That lock or page doesn&rsquo;t exist on Solana&rsquo;s test network.</p>
      <div className="actions">
        <Link className="button" href="/check">Check a token&rsquo;s locks</Link>
        <Link className="text-link" href="/cases">See the cases<span className="arr" aria-hidden="true">→</span></Link>
        <Link className="text-link" href="/">Back to home<span className="arr" aria-hidden="true">→</span></Link>
      </div>
    </section>
  );
}
