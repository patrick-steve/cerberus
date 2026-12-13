import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, StreamflowCase } from "@/lib/cases";
import Vault from "@/components/landing/Vault";
import Scroll from "@/components/landing/Scroll";
import { CountUp } from "@/components/landing/CountUp";
import { TaglineReveal } from "@/components/landing/TaglineReveal";
import { ProofBlock, PROOF } from "@/components/ProofBlock";
import { REPLAY_PAYOUT, AI_REVIEW_LANDING, AI_REVIEW_DEMO_MINT } from "@/lib/plain";
import { BACKTEST_BAND as BT, BACKTEST_COUNT_URL } from "@/lib/backtest";
import "@/components/landing/landing.css";

// Words: Longtail/landing-pitch.md, "FINAL PLAIN LANDING (12 Dec)", verbatim (marketing). Numbers: VERIFIED-NUMBERS.md only
// (ids in comments). No prices anywhere. One story in 8 screens, built around the vault (components/landing/Vault.tsx):
// the vault lives in the hero, the how-it-works diagram and the close; [data-slot] marks where it sits in each.

// Marketing's plain label under the comparison table.
const REPLAY_LABEL = "Replay of what Cerberus would have done, on past price data, as of 12 Dec 2026. These teams don’t use Cerberus. This shows when Cerberus’s price test would have passed, not what they were actually paid. Data by CoinGecko API.";
const RISK = "Runs on Solana’s test network. Free to try, no wallet needed: we lock a test token for you.";
const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}`;

// Screen 4: each step's callout is anchored to one part of the vault (Vault.tsx reads data-co).
const STEPS: [string, string, string][] = [
  ["lock", "Lock.", "The team locks its tokens until an end date."],
  ["watch", "Watch.", "Every 15 minutes, Cerberus checks the price, only on markets big and old enough to trust."], // N33
  ["hold", "Hold.", "A price target counts only after the price stays above it for a whole week. Brief dips are allowed; a single spike isn’t enough."], // N31, N32
  ["release", "Pay out.", "Then that share is released. If over a quarter of the buying traces back to wallets the team funded, it’s held back."], // N29
];


// Screens A and B: Longtail/landing-pitch.md, "## SCREENS A and B (12 Dec…)", verbatim (marketing).
// Judge-review addition (landing-pitch.md, 12 Dec): the adoption path, under the lock services card and as an FAQ item.
// Marketing, 12 Dec (status feed and Blink live). The release clause waits for build to confirm a real release through the Blink.
const ADOPT = "Built today: every lock has a public status feed and a Solana Action. A launch site or wallet can show a lock’s status in its own screens, and after the end date anyone can release a lock straight from its link; the tokens always go to the lock’s recipient. Not yet: no lock service or launch platform has plugged it in.";
const ADOPT_FAQ = "Today a team locks its tokens in Cerberus directly. Any lock service or launch platform can already read a lock’s status from its public feed (cerberus-mocha.vercel.app/api/locks/{address}), with no prices in it, and show it in its own screens. Asking Cerberus before releasing its own price locks would be the next step; that isn’t built. No lock service uses Cerberus yet.";
const CHANGES = {
  line: "If zesty’s lock had used Cerberus, those 20 million tokens would have stayed locked through the spike.", // N20
  small: "Replayed at the second the real lock opened: the price had held the target in 0 of 166 traded hours that week. Price hold test only.", // N20
  forYou: [
    ["Holders.", "A single spike can’t release locked tokens. zesty’s would have stayed locked through the spike."], // N20
    ["Founders.", "Real growth passes sooner. The test is a week held, not a three month average: for Rip Cars, 54 days sooner. Any minimum wait still applies."], // N45
    ["Lock services and launch platforms.", "1,091 of 1,221 active price locks can realistically only open on a price. With Cerberus, each would wait for a price that holds a week on markets you can trust.", ADOPT], // N9; adoption path: judge-review addition
  ] as [string, string, string?][],
};
const BUILT = {
  head: "Built on CoinGecko and Solana",
  cgHead: "Every decision starts with CoinGecko’s onchain data",
  cg: [
    ["Which markets can we trust?", "Every market for the token, with its depth, its age and the exact token it trades. Thin, very new or copycat markets are left out.", "/onchain/networks/solana/tokens/{mint}/pools"],
    ["Did the price really hold a week?", "Hourly and minute price history across every trusted market, checked every 15 minutes.", "/onchain/networks/solana/pools/{pool}/ohlcv"], // N33
    ["Are there real traders?", "The latest trades: at least 20 different wallets and 50 trades.", "/onchain/networks/solana/pools/{pool}/trades"], // N30
    ["Who paid for the buying?", "Where the 10 biggest buyers’ SOL came from, up to 2 hops back over 30 days.", "/onchain/networks/solana/wallets/{wallet}/transfers"], // N24 update
  ] as [string, string, string][],
  cgNote: "The AI reviewer reads the same CoinGecko data. Only the decision and its reason are ever published, never a price.",
  solHead: "Why Solana",
  sol: [
    ["The tokens live here.", "Most tokens in these locks were launched on Solana launch sites that offer no lock of their own: 718 of 977."], // N12
    ["The lock is public.", "A Solana program holds the tokens and records every decision, so anyone can check the history. After the end date, anyone can release the tokens."],
    ["Fast and cheap enough to keep checking.", "Cerberus checks every 15 minutes and writes each new decision to the public record."], // N33
  ] as [string, string][],
};

// Marketing, 13 Dec (N62): the POPCAT 3 hour demo lock that paid out on its own on 12 Dec.
const DEMO_PAYOUT_LOCK = "GgzrKqSKV39a4UYdJUs8yACutUMRwbz5b7PbcCAVSSrc";

// Marketing, judge run 5 (landing-pitch.md, 13 Dec): why not just an average price?
const WHY_AVG: [string, string] = ["Why not just use an average price?", "An average still pays when the buying is fake: wallets trading with themselves, or buyers the team paid for. Cerberus also checks who was buying and where their money came from, and every decision is public, so a team can show holders it earned its payout."];

const FAQ: [string, string][] = [
  ["Why not just use an average price over time?", "An average price only looks at the price. If the buying behind it is fake (wallets trading with themselves, or buyers the team funded), the average still rises and still pays. Cerberus checks the price holds for a week and who was buying: how many real traders there were, how much of the buying traces back to wallets the team funded, and an AI review for patterns those checks miss. Every change in a lock’s decision is written to Solana with its reason."],
  ["What is Cerberus?", "A lock for a crypto team’s own tokens that buyers can check. Some are released early when the price hits a target, but only after the price holds there for a week, never on one spike. On the end date, everything is released."],
  ["Why wait a week?", "Because a price can jump for a minute on one small market. A week is much harder to fake, and real growth still gets paid."],
  ["Which prices count?", "Only markets big enough and old enough to trust. Small or very new markets are left out, and Cerberus shows why."],
  // N24 update, N29
  ["What if the team buys its own token to push the price up?", "Cerberus traces where the biggest buyers’ money came from. If over a quarter of the buying traces back to wallets the team funded, the payout is held back. It’s a screen, not proof."],
  // N23
  ["Who controls it?", "The tokens sit in a program on Solana. Our checker approves early payouts, and changing who approves them takes 48 hours’ notice. After the end date, anyone can release the tokens, with no approval needed. No one can change the program itself, us included: its upgrade key was removed on 13 Dec 2026."],
  ["Is this real money?", "Not yet. It runs on Solana’s test network with test tokens. The team cases are replays on past price data. Nothing here is financial advice."],
  ["How would a lock service use it?", ADOPT_FAQ],
];

export default function Home() {
  const z = loadCase<StreamflowCase>("zesty")!;

  return (
    <div className="landing">
      <Scroll />
      <Vault />

      {/* 1. Hero: the vault centred, the words above and the actions below it. */}
      <section className="l-hero" data-scene="hero" data-frame aria-labelledby="hero-h">
        <div className="l-hero-top" data-enter>
          {/* Hero (user, 13 Dec): a bigger headline, no eyebrow. "Wick" is defined in the problem section right below, on a real one. */}
          <h1 id="hero-h" className="l-gradient">No wick can pick this lock.</h1>
          {/* Lede (marketing, 13 Dec): the film's trust-first framing. */}
          <p className="l-lede">A team locks its tokens as a promise it won&rsquo;t dump on buyers. With Cerberus, they unlock early only after the price holds for a week, so one spike can&rsquo;t break that promise.</p>
        </div>
        <div className="l-slot" data-slot="hero" aria-hidden="true" />
        <div className="l-hero-foot" data-enter>
          <a className="button quiet" href="#how">See how it works</a>
          <Link className="button" href="/create">Try it free</Link>
        </div>
      </section>

      {/* 2. The problem as one picture: the real zesty lock, 9 Jul 2025 (zesty case, N22). */}
      <section className="l-screen l-problem" data-scene="problem" aria-labelledby="problem-h">
        <h2 id="problem-h" className="l-head">One wick. 90 seconds. 20 million tokens.</h2>
        {/* The definition of "wick" (marketing's words), then why it matters, on the real case below. */}
        <p className="l-intro l-wick-def"><b>A wick is a price spike that&rsquo;s gone a minute later.</b> A lock that opens on one price reading can be opened by one bad reading. This one was.</p>
        {/* The chain, one beat each (marketing, checked against N47 to N50): the deal, the crumb, the rounding, the release, then the so what. A sequence: no beat claims the rounding caused the release. */}
        <figure className="l-tl l-tl-4" data-draw>
          <ol className="l-tl-steps">
            <li className="n0"><span className="l-tl-mark" aria-hidden="true"><i className="l-tl-dot" /><span className="l-tl-target"><em>The lock&rsquo;s target</em></span><em className="l-tl-real">The real price</em></span><p><b>The lock.</b> 20 million tokens, released when the price reaches its target: almost 3 times the real price at that moment.</p></li>
            <li className="n1"><span className="l-tl-mark" aria-hidden="true"><i className="l-tl-dot" /></span><p><b>One tiny trade.</b> A crumb of the token, for less than a cent, was bought by a trading bot. <Link className="l-tl-check" href="/cases/zesty#buyer">We checked</Link> its whole history: no direct link to the lock’s owner.</p></li>
            <li className="n2">
              <span className="l-tl-mark" aria-hidden="true"><i className="l-tl-spike" /><b className="l-tl-big">37×<small>the real price, on one market</small></b></span>
              <p><b>The wick.</b> Rounding made that one tiny trade show a price 37 times the real price at that moment, on one market.</p>
            </li>
            <li className="n3"><span className="l-tl-mark" aria-hidden="true"><i className="l-tl-dot" /><b className="l-tl-big">20M</b></span><p><b>The release.</b> 90 seconds later, the lock released all 20 million tokens. 17 seconds after that, they were in the owner&rsquo;s wallet.</p></li>
          </ol>
          <span className="l-tl-span" aria-hidden="true"><b>90 s</b></span>
          <p className="l-sowhat"><b>The real price never reached the target. Not in the next 15 hours.</b> The tokens were released for growth that never happened, and 20 million tokens meant to stay locked could now be dumped on the people who bought.</p>
          <figcaption>A real lock on a popular Solana lock service, Streamflow, 9 Jul 2025.</figcaption>
        </figure>
        <p className="l-take">A lock like this opens on a single price reading, so one wick is enough. <span className="l-take-c">Cerberus opens only when the price holds for a week and the buying behind it doesn&rsquo;t trace back to wallets the team funded.</span></p>
        <a className="l-link" href={tx(z.txs.withdrawal)}>See it on the Solana record<span aria-hidden="true"> →</span></a>
      </section>

      {/* 3. How big: two figures (N9, N6 as a floor). */}
      <section className="l-screen l-size" data-scene="size" aria-labelledby="size-h">
        <h2 id="size-h" className="l-head">It&rsquo;s not one token.</h2>
        <div className="l-figs">
          <p className="l-fig">
            <span className="l-fig-n"><CountUp value={1091} /> <small>of 1,221</small></span>
            <span className="l-fig-t"> active price locks won&rsquo;t end until after the year 2096. A price is the only realistic way they ever open.</span>
            {/* Judge run 6 (marketing): the holder's tool, one quiet line under the figure. */}
            <span className="l-fig-check">Holding a token? <Link className="l-bt-link" href="/check">Check whether its locks can open on one price reading<span aria-hidden="true"> →</span></Link></span>
          </p>
          <p className="l-fig">
            <span className="l-fig-n"><CountUp value={137} /></span>
            <span className="l-fig-t"> have already opened because a price reached the target.</span>
          </p>
        </div>
        <p className="l-source">Our count of price locks on the Solana lock service Streamflow, from Solana&rsquo;s public records, Dec 2026. <a className="l-count" href="https://github.com/patrick-steve/cerberus/tree/master/data/streamflow-scan">Count it yourself<span aria-hidden="true"> →</span></a></p>
        <p className="l-source">Opened = the lock service&rsquo;s last recorded price reached the target before the end date. We looked closely at 12 tokens whose locks opened this way; three are in Cases.</p>
      </section>

      {/* 3b. The backtest on all 137 (N57 to N60, marketing verbatim). The small print stays on screen with the three facts. */}
      <section className="l-screen l-bt" aria-labelledby="bt-h">
        <h2 id="bt-h" className="l-head">{BT.head}</h2>
        <p className="l-bt-lead">{BT.lead}</p>
        <div className="l-bt-facts">
          {BT.facts.map((f) => (
            <p key={f.n} className="l-bt-fact">
              <span className="l-bt-n">{f.n}{f.of && <small> {f.of}</small>}</span>
              <span className="l-bt-t">{f.t}{f.link && <> <Link className="l-bt-link" href="/cases#backtest">{f.link}<span aria-hidden="true"> →</span></Link></>}</span>
              {f.split && <span className="l-bt-split">{f.split}</span>}
            </p>
          ))}
        </div>
        <p className="l-bt-fair">{BT.fair}</p>
        <p className="l-source l-bt-small">{BT.small} <a className="l-count" href={BACKTEST_COUNT_URL}>Count it yourself<span aria-hidden="true"> →</span></a> <a href={COPY.attributionUrl}>{COPY.attribution}</a>.</p>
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
                <p><b>{b}</b> {t}{co === "release" && <> <Link className="co-link" href={`/lock/${DEMO_PAYOUT_LOCK}`}>See it happen: a demo lock paid out on its own, on POPCAT&rsquo;s real market<span aria-hidden="true"> →</span></Link> <Link className="co-link co-link-alt" href={`/lock/${REPLAY_PAYOUT.lock}`}>Another, on replayed price data<span aria-hidden="true"> →</span></Link></>}</p>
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
      {/* Judge run 5: a quiet question and answer under the steps, outside the pinned stage so it never overflows it. */}
      <p className="l-why"><strong>{WHY_AVG[0]}</strong> {WHY_AVG[1]}</p>

      {/* 4b. Buyer trust (marketing, 13 Dec, from the user's request): what a buyer can check, as a short vertical path. Not cards. Every live Cerberus lock is a demo, so "a team can show", never "teams show". */}
      <section className="l-screen l-trust" aria-labelledby="trust-h">
        <div className="l-trust-grid">
          <div className="l-trust-copy">
            <h2 id="trust-h" className="l-head">Show buyers a lock they can check.</h2>
            <p className="l-intro">Today a buyer has to take a team&rsquo;s word that its tokens are locked, and that lock can open on one spike. A Cerberus lock opens only after the price holds and the buying doesn&rsquo;t trace back to wallets the team funded, and every change in its decision is written to Solana. That gives an honest team a way to earn buyers&rsquo; trust.</p>
          </div>
          <ol className="l-trust-steps">
            <li><span className="l-trust-n" aria-hidden="true">1</span><p><b>Paste a token into Check.</b> See its Streamflow price locks, and which ones one spike can open.</p></li>
            <li><span className="l-trust-n" aria-hidden="true">2</span><p><b>Open a Cerberus lock.</b> Its rule and every decision, with the reason.</p></li>
            <li><span className="l-trust-n" aria-hidden="true">3</span><p><b>See it on Solana.</b> Each new decision links to its record, so you don&rsquo;t have to trust us.</p></li>
          </ol>
          <div className="l-trust-end">
            <div className="l-trust-acts">
              <Link className="button" href="/check">Check a token&rsquo;s locks<span aria-hidden="true"> →</span></Link>
              <Link className="l-link" href={`/lock/${DEMO_PAYOUT_LOCK}`}>See a lock that paid out<span aria-hidden="true"> →</span></Link>
            </div>
            <p className="l-source l-trust-small">Checks the locks only. Not advice on whether to buy. Cerberus locks today are demos holding test tokens.</p>
          </div>
        </div>
      </section>

      {/* 5. Does it work: two benefit panels, then one compact row per team (N42, N44, N45). */}
      <section className="l-screen l-proof" data-scene="proof" aria-labelledby="proof-h">
        <header className="l-headblock">
          <h2 id="proof-h" className="l-head">{PROOF.head}</h2>
          <p className="l-intro">{PROOF.sub}</p>
        </header>
        <ProofBlock />
        <p className="l-take l-wait">{PROOF.wait}</p>
        <p className="l-take">{PROOF.takeaway}</p>
        <p className="l-take l-tradeoff"><b>{PROOF.tradeoff[0]}</b> {PROOF.tradeoff[1]}</p>
        <p className="l-label">{REPLAY_LABEL}</p>
        <Link className="l-link" href="/cases">See each case<span aria-hidden="true"> →</span></Link>
      </section>

      {/* A. What changes: the zesty lock again, with Cerberus (N20), then what it means for each reader. */}
      <section className="l-changes" aria-labelledby="changes-h">
        <div className="l-changes-top">
          <h2 id="changes-h" className="l-huge">{CHANGES.line}</h2>
          <p className="l-label">{CHANGES.small} <a href={COPY.attributionUrl}>{COPY.attribution}</a>.</p>
        </div>
        <div className="l-for">
          {CHANGES.forYou.map(([h, t, more]) => (
            <div key={h} className="l-for-one">
              <h3>{h}</h3>
              <p>{t}</p>
              {more && <p className="l-for-more">{more}</p>}
            </div>
          ))}
        </div>
      </section>

      {/* 6. The AI helper. */}
      <section className="l-screen l-agent" data-scene="agent" aria-labelledby="agent-h">
        <h2 id="agent-h" className="l-head">Set it up in one sentence.</h2>
        <p className="l-big">Describe the lock in your own words. An AI writes the exact rule and reads it back to you. It also looks for tricks the rules miss, like someone trading with themselves. It can only ever hold a payout back, never trigger one.</p>
        <p className="l-agent-more"><Link href={`/token/${AI_REVIEW_DEMO_MINT}#review`}>{AI_REVIEW_LANDING}<span aria-hidden="true"> →</span></Link></p>
      </section>

      {/* B. Built on CoinGecko and Solana: the four questions each decision asks of CoinGecko's onchain data, and why Solana. */}
      <section className="l-screen l-built" aria-labelledby="built-h">
        <h2 id="built-h" className="l-head">{BUILT.head}</h2>
        <div className="l-built-cols">
          <div className="l-built-cg">
            <h3>{BUILT.cgHead}</h3>
            <div className="l-flow" data-draw>
              <ol>
                {BUILT.cg.map(([q, a, ep], i) => (
                  <li key={q} style={{ "--i": i } as React.CSSProperties}>
                    <span className="l-flow-n" aria-hidden="true">{i + 1}</span>
                    <b>{q}</b>
                    <p>{a}</p>
                    <code className="l-ep">{ep.split("/").map((part, k) => <span key={k}>{k > 0 && <>/<wbr /></>}{part}</span>)}</code>
                  </li>
                ))}
              </ol>
              <div className="l-flow-end">
                <span className="l-flow-n" aria-hidden="true" />
                <p>{BUILT.cgNote} <a href={COPY.attributionUrl}>{COPY.attribution}</a>.</p>
              </div>
            </div>
          </div>
          <div className="l-built-sol">
            <h3>{BUILT.solHead}</h3>
            <ul className="l-sol">
              {BUILT.sol.map(([b, t]) => (
                <li key={b}>
                  <b>{b}</b>
                  <p>{t}{b === "The tokens live here." && <> <a className="l-count" href="https://github.com/patrick-steve/cerberus/tree/master/data/streamflow-scan">Count it yourself<span aria-hidden="true"> →</span></a></>}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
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
