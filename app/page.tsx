import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, StreamflowCase, IcoCase } from "@/lib/cases";
import { icoVerdict } from "@/app/cases/theirs";
import Vault from "@/components/landing/Vault";
import Scroll from "@/components/landing/Scroll";
import { CountUp } from "@/components/landing/CountUp";
import { TaglineReveal } from "@/components/landing/TaglineReveal";
import "@/components/landing/landing.css";

// Words: Longtail/landing-pitch.md, "FINAL PLAIN LANDING (12 Dec)", verbatim (marketing). Numbers: VERIFIED-NUMBERS.md only
// (ids in comments). No prices anywhere. One story in 8 screens, built around the vault (components/landing/Vault.tsx):
// the vault lives in the hero, the how-it-works diagram and the close; [data-slot] marks where it sits in each.

// Marketing's plain label, on every replay card and on the comparison.
const REPLAY_LABEL = "Replay of what Cerberus would have done, on past price data. These teams don’t use Cerberus, and none of their payouts is due yet. Data by CoinGecko API.";
const RISK = "Runs on Solana devnet, Solana’s test network. Free to try, no wallet needed: we lock a stand-in test token for you.";
const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}`;

// Screen 4: each step's callout is anchored to one part of the vault (Vault.tsx reads data-co).
const STEPS: [string, string, string][] = [
  ["lock", "Lock.", "The team locks its tokens until an end date."],
  ["watch", "Watch.", "Every 15 minutes, Cerberus checks the price, only on markets big and old enough to trust."], // N33
  ["hold", "Hold.", "A price target counts only after the price stays above it for a whole week. Brief dips are allowed; a one-off spike isn’t enough."], // N31, N32
  ["release", "Pay out.", "Then that share is released. If over a quarter of the buying traces back to wallets the team funded, it’s held back."], // N29
];

// Screen 5: the same 4 teams in every row. Which teams each rule would pay (shown as lit names, decoration only).
const TEAMS = ["Rip Cars", "Umbra", "Avici", "Credible"];
const ROWS: { rule: string; line: string; pays: string[]; spike?: boolean }[] = [
  { rule: "Pay on any spike", line: "would even pay the team whose price only spiked.", pays: TEAMS, spike: true }, // N42
  { rule: "Cerberus (a week held)", line: "would pay 3 of 4, the three whose price really held.", pays: ["Rip Cars", "Umbra", "Avici"] }, // N44, N45
  { rule: "Their own rule (a three month average)", line: "would pay 1 of 4, and 54 days later than Cerberus.", pays: ["Rip Cars"] }, // N45
];
const CARDS: [string, string, string][] = [
  ["ripcars", "Real growth", "Held double for a week. Cerberus would have paid 54 days sooner than their own rule."], // N45
  ["credible", "Only spikes", "Touched double on 24 days but never held a week. A spike lock would have paid; Cerberus wouldn’t have."], // N42
  ["umbra", "Just enough", "Held a week, just over the bar. Cerberus would have paid; their own rule hasn’t got there yet."], // N44
  ["avici", "Held", "Held a week. Cerberus would have paid; their own rule hasn’t got there yet."], // N44
];

const FAQ: [string, string][] = [
  ["What is Cerberus?", "A lock for a crypto team’s own tokens. Some are released early when the price hits a target, but only after the price holds there for a week. On the end date, everything is released."],
  ["Why wait a week?", "Because a price can jump for a minute on one small market. A week is much harder to fake, and real growth still gets paid."],
  ["Which prices count?", "Only markets big enough and old enough to trust. Small or brand-new markets are left out, and Cerberus shows why."],
  // N24 update, N29
  ["What if the team buys its own token to push the price up?", "Cerberus traces where the biggest buyers’ money came from. If over a quarter of the buying traces back to wallets the team funded, the payout is held back. It’s a screen, not proof."],
  // N23
  ["Who controls it?", "The tokens sit in a program on Solana. Our checker approves early payouts, and changing who approves them takes 48 hours’ notice. After the end date, anyone can release the tokens, with no approval needed. In this test version we can still update the program; a real launch would lock it."],
  ["Is this real money?", "Not yet. It runs on Solana’s test network with stand-in tokens. The team cases are replays on past price data. Nothing here is financial advice."],
];

export default function Home() {
  const z = loadCase<StreamflowCase>("zesty")!;
  const cases = Object.fromEntries(CARDS.map(([n]) => [n, loadCase<IcoCase>(n)!]));

  return (
    <div className="landing">
      <Scroll />
      <Vault />

      {/* 1. Hero: the vault centred, the words above and the actions below it. */}
      <section className="l-hero" data-scene="hero" data-frame aria-labelledby="hero-h">
        <div className="l-hero-top" data-enter>
          <h1 id="hero-h" className="l-gradient">{COPY.tagline}</h1>
          <p className="l-lede">Some crypto teams get paid in their own token when its price hits a target. Cerberus pays them only after the price holds there for a week, so a one-off spike can&rsquo;t pay anyone out.</p>
        </div>
        <div className="l-slot" data-slot="hero" aria-hidden="true" />
        <div className="l-hero-foot" data-enter>
          <a className="button quiet" href="#how">See how it works</a>
          <Link className="button" href="/create">Try it free</Link>
        </div>
      </section>

      {/* 2. The problem as one picture: the real zesty lock, 9 Jul 2025 (zesty case, N22). */}
      <section className="l-screen l-problem" data-scene="problem" aria-labelledby="problem-h">
        <h2 id="problem-h" className="l-head">One tiny trade. 90 seconds. 20 million tokens.</h2>
        <figure className="l-tl" data-draw>
          <ol className="l-tl-steps">
            <li className="n1"><span className="l-tl-mark" aria-hidden="true"><i className="l-tl-dot" /></span><p>Someone bought a crumb of the token, for less than a cent.</p></li>
            <li className="n2">
              <span className="l-tl-mark" aria-hidden="true"><i className="l-tl-spike" /><b className="l-tl-big">37×</b></span>
              <p>One market showed its price 37 times higher than everywhere else.</p>
            </li>
            <li className="n3"><span className="l-tl-mark" aria-hidden="true"><i className="l-tl-dot" /><b className="l-tl-big">20M</b></span><p>90 seconds later, the team&rsquo;s lock released 20 million tokens.</p></li>
          </ol>
          <span className="l-tl-span" aria-hidden="true"><b>90 s</b></span>
          <figcaption>A real lock on a popular Solana lock service, Streamflow, 9 Jul 2025.</figcaption>
        </figure>
        <p className="l-take">A lock like this opens on a single price reading. Nothing checks whether that price was real, or whether it lasted.</p>
        <a className="l-link" href={tx(z.txs.withdrawal)}>See it on the Solana record<span aria-hidden="true"> →</span></a>
      </section>

      {/* 3. How big: two figures (N9, N6 as a floor). */}
      <section className="l-screen l-size" data-scene="size" aria-labelledby="size-h">
        <h2 id="size-h" className="l-head">It&rsquo;s not one token.</h2>
        <div className="l-figs">
          <p className="l-fig">
            <span className="l-fig-n"><CountUp value={1091} /> <small>of 1,221</small></span>
            <span className="l-fig-t"> active price locks won&rsquo;t end until after the year 2096. A price is the only realistic way they ever open.</span>
          </p>
          <p className="l-fig">
            <span className="l-fig-n"><CountUp value={137} />+</span>
            <span className="l-fig-t"> have already opened on a price.</span>
          </p>
        </div>
        <p className="l-source">Our count of price locks on the Solana lock service Streamflow, from Solana&rsquo;s public records, Dec 2026.</p>
      </section>

      {/* 4. The fix: the exploded vault, a leader line from each part to its step. */}
      <section className="l-how" id="how" data-scene="how" data-step="1" aria-labelledby="how-h">
        <div className="l-pin l-stage" data-frame>
          <h2 id="how-h" className="l-head">How Cerberus works</h2>
          <div className="l-slot" data-slot="how" aria-hidden="true" />
          <ol className="l-steps">
            {STEPS.map(([co, b, t], i) => (
              <li key={co} className="co" data-co={co} data-n={i + 1} data-side={i % 2 ? "r" : "l"}>
                <span className="co-n" aria-hidden="true">{i + 1}</span>
                <p><b>{b}</b> {t}</p>
              </li>
            ))}
          </ol>
          <p className="l-note">On the end date, everything is released. No one can keep the tokens locked forever.</p>
          <div className="co-layer" aria-hidden="true">
            <svg className="co-svg">{STEPS.map(([co]) => <path key={co} data-line={co} pathLength={1} />)}</svg>
            {STEPS.map(([co], i) => <span key={co} className="co-dot" data-dot={co}>{i + 1}</span>)}
          </div>
        </div>
      </section>

      {/* 5. Does it work: the same 4 MetaDAO deals under three rules, then one card each (N42, N44, N45). */}
      <section className="l-screen l-proof" data-scene="proof" aria-labelledby="proof-h">
        <header className="l-headblock">
          <h2 id="proof-h" className="l-head">We tested it on 4 real teams&rsquo; pay deals.</h2>
          <p className="l-intro">On a Solana launch platform, MetaDAO, founders get tokens when the price doubles. We replayed four of these deals, hour by hour.</p>
        </header>
        <div className="l-compare">
          <ul className="l-rows">
            {ROWS.map((r) => (
              <li key={r.rule} className={r.spike ? "is-spike" : undefined}>
                <h3>{r.rule}</h3>
                <span className="l-chips" aria-hidden="true">
                  {TEAMS.map((t) => <i key={t} className={r.pays.includes(t) ? (r.spike && t === "Credible" ? "on spike" : "on") : undefined}>{t}</i>)}
                </span>
                <p>{r.line}</p>
              </li>
            ))}
          </ul>
          <p className="l-label">{REPLAY_LABEL}</p>
        </div>
        <div className="l-cards">
          {CARDS.map(([n, mean, line]) => {
            const c = cases[n];
            const earned = c.ours.outcome === "EARNED";
            return (
              <article key={n} className="l-card">
                <h3>{c.token}</h3>
                <p className="l-mean">{mean}</p>
                <p className={`verdict ${earned ? "earned" : "not_yet"}`}>{icoVerdict(c.ours.outcome)}</p>
                <p className="l-card-line">{line}</p>
                <p className="l-label">{REPLAY_LABEL}</p>
              </article>
            );
          })}
        </div>
        <Link className="l-link" href="/cases">See the full cases<span aria-hidden="true"> →</span></Link>
      </section>

      {/* 6. The AI helper. */}
      <section className="l-screen l-agent" data-scene="agent" aria-labelledby="agent-h">
        <h2 id="agent-h" className="l-head">Set it up in one sentence.</h2>
        <p className="l-big">Describe the lock in your own words. An AI writes the exact rule and reads it back to you. It also looks for tricks the rules miss, like someone trading with themselves. It can only ever hold a payout back, never trigger one.</p>
      </section>

      {/* 7. Close: the open vault, the word reveal and the one action. */}
      <section className="l-close" data-scene="close" data-frame aria-labelledby="close-h">
        <div className="l-slot" data-slot="close" aria-hidden="true" />
        <div className="l-close-copy">
          <TaglineReveal id="close-h" text={"Growth that holds gets paid. Spikes don’t."} />
          <Link className="button" href="/create">Try it free</Link>
          <p className="risk">{RISK}</p>
          <p className="l-label"><a href={COPY.attributionUrl}>{COPY.attribution}</a></p>
        </div>
      </section>

      {/* 8. FAQ: a solid band, so the vault never sits under an answer. */}
      <section className="l-faq" aria-labelledby="faq-h">
        <h2 id="faq-h" className="l-head">Common questions</h2>
        <dl className="l-faq-list">
          {FAQ.map(([q, a]) => <div key={q} data-reveal><dt>{q}</dt><dd>{a}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
