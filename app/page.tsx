import Link from "next/link";
import { COPY } from "@/lib/copy";
import { loadCase, StreamflowCase, IcoCase } from "@/lib/cases";
import { StripLegend } from "@/components/HourStrip";
import Vault from "@/components/landing/Vault";
import Scroll from "@/components/landing/Scroll";
import { Strip } from "@/components/landing/Strip";
import "@/components/landing/landing.css";

// Words: Longtail/landing-pitch.md (marketing). Numbers: VERIFIED-NUMBERS.md only. No prices anywhere.
// Scenes ([data-scene]) drive the 3D vault's one continuous timeline (components/landing/Vault.tsx).
const STAGED_LOCK = "7d5aNyK1cTznS4B4wf7teXPwPAtvpP7cxqYyZtg5eRoM";
const LIVE_LOCK = "Gp4FqPis1mP6RXKD2Z6Cn9U67JWy647H2KGKy6x2Dia7";
const PROGRAM = "AC2ZMsAa8D66rFC8xstVi3Zbsgra7YCkNNGXp9fLiiVE";
const ANT = "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe";
const ICO_LABEL = "Replay on CoinGecko data · counterfactual: this team's minimum unlock time hasn't passed · not a Cerberus user · Data by CoinGecko API";
const ZESTY_LABEL = "Replay on CoinGecko data · zesty's own target under Cerberus's 7-day rule · price-hold test only · Data by CoinGecko API";
const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}`;

const STEPS = [
  ["Lock.", "The team locks its tokens until a date it sets."],
  ["Watch.", "Every 15 minutes, Cerberus checks each live lock on CoinGecko data."],
  ["Hold.", "A milestone counts only after 7 days across the markets that count."],
  ["Release or hold back.", "Earned slices release on Solana; team-funded buying holds them back."],
];

export default function Home() {
  const z = loadCase<StreamflowCase & { txs: Record<string, string> }>("zesty")!;
  const rip = loadCase<IcoCase>("ripcars")!;
  const cred = loadCase<IcoCase>("credible")!;

  return (
    <div className="landing">
      <Scroll />
      <Vault />

      <section className="l-sec l-hero" data-scene="hero" aria-labelledby="hero-h">
        <div className="l-grid">
          <div className="l-copy l-copy-hero" data-enter>
            <h1 id="hero-h">{COPY.tagline}</h1>
            <p className="l-lede">A token lock for crypto teams on Solana. Tokens unlock early only after the price holds for a week.</p>
            <div className="l-actions">
              <Link className="button" href="/create">Create a lock</Link>
              <Link className="button quiet" href="/cases">See the real cases</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="l-sec l-spike" data-scene="spike" aria-labelledby="spike-h">
        <div className="l-grid">
          <div className="l-copy">
            <h2 id="spike-h">One spike can open a price lock.</h2>
            <p className="l-body">
              Crypto teams are starting to get paid when their price grows, not on a date. But today&rsquo;s price locks open within a
              minute of the target being hit, so one spike can release a team&rsquo;s tokens.
            </p>
            <figure className="l-zesty">
              <p className="l-kicker">A real Streamflow price lock · zesty · 9 Jul 2025</p>
              <p className="l-fact">One 2-lamport buy printed 37× the real price on one pool. 90 s later, 20M locked tokens unlocked.</p>
              <a className="l-link" href={tx(z.txs.withdrawal)}>Solana Explorer<span aria-hidden="true"> ↗</span></a>
            </figure>
          </div>
        </div>
      </section>

      <section className="l-how" data-scene="how" data-step="1" aria-labelledby="how-h">
        <div className="l-pin">
          <div className="l-grid">
            <div className="l-copy l-copy-how">
              <h2 id="how-h">How Cerberus works</h2>
              <ol className="l-steps">
                {STEPS.map(([b, t], i) => (
                  <li key={b} data-n={i + 1}><span className="l-n" aria-hidden="true">{i + 1}</span><p><b>{b}</b> {t}</p><span className="l-bar" aria-hidden="true" /></li>
                ))}
              </ol>
              <p className="l-note">On the lock date, everything releases. No one can keep the tokens locked forever.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="l-sec l-proof" data-scene="proof" aria-labelledby="proof-h">
        <div className="l-grid">
          <header className="l-proof-head">
            <h2 id="proof-h">9 Solana teams (MetaDAO) promise their founders pay at 2× their sale price. We replayed their deals.</h2>
            <StripLegend />
          </header>

          <div className="l-cases">
            <article className="l-case">
              <div className="l-case-top">
                <h3>{rip.token}</h3>
                <p className="verdict earned">Would have earned</p>
                <p className="l-case-line">Cerberus: would have earned 30 Aug 2026, held at double its sale price for a week across 3 markets. Their own 3-month rule: 54 days later.</p>
              </div>
              <Strip mask={rip.evidence.hourMask} label={rip.ours.explanation} />
              <p className="l-label">{ICO_LABEL}</p>
            </article>
            <article className="l-case">
              <div className="l-case-top">
                <h3>{cred.token}</h3>
                <p className="verdict not_yet">Would not have earned</p>
                <p className="l-case-line">Touched double its sale price on 24 days. Never held a week, so it would never have earned.</p>
              </div>
              <Strip mask={cred.evidence.hourMask} label={cred.ours.explanation} />
              <p className="l-label">{ICO_LABEL}</p>
            </article>
          </div>

          <div className="l-also">
            <article className="l-aside">
              <h3>The spike that opened a real lock</h3>
              <p className="verdict not_yet">Not yet</p>
              <p className="l-case-line">zesty&rsquo;s lock, replayed under Cerberus&rsquo;s 7-day rule: at or above the target in 0 of 166 traded hours over 7 days.</p>
              <Strip mask={z.evidence.hourMask} label={z.ours.explanation} />
              <p className="l-label">{ZESTY_LABEL}</p>
            </article>
            <article className="l-aside">
              <h3>When the team buys its own rise</h3>
              <p className="l-staged">{COPY.stagedWithheldLabel}</p>
              <p className="verdict withheld">Withheld</p>
              <p className="l-case-line">92% of the buying came from wallets the team funded.</p>
              <Link className="l-link" href={`/lock/${STAGED_LOCK}`}>Open the staged lock<span aria-hidden="true"> →</span></Link>
            </article>
          </div>

          <Link className="button quiet l-more" href="/cases">See all four cases</Link>
        </div>
      </section>

      <section className="l-sec l-agent" data-scene="agent" aria-labelledby="agent-h">
        <div className="l-grid">
          <div className="l-copy">
            <h2 id="agent-h">An AI agent that can only say wait.</h2>
            <p className="l-body">
              An AI agent writes the lock&rsquo;s rule from one sentence and reviews each lock for what rules miss, like wash trading.
              It can hold a release back but never cause one.
            </p>
            <Link className="l-link" href={`/token/${ANT}`}>Read a full review<span aria-hidden="true"> →</span></Link>
          </div>
          <figure className="l-trail" aria-label="The agent's review of one token, step by step">
            <p className="l-kicker">Agent review of ANT, 12 Dec 2026, 04:07 UTC</p>
            <ol>
              <li><span className="l-tool">Market profile</span><span>20 markets listed; 4 counted.</span></li>
              <li><span className="l-tool">Trading patterns</span><span>300 trades by 157 wallets; 28 wallets nearly net out, 15% of volume.</span><span>A thin side market: 300 trades in 13 minutes.</span></li>
              <li><span className="l-tool">Common funders</span><span>No shared funder found across 42 wallets.</span></li>
            </ol>
            <p className="l-finding">One wallet trades every 12 seconds and nets out 83.5% of its own volume, on a thin market the rules already leave out.</p>
            <p className="l-label">{COPY.attribution}</p>
          </figure>
        </div>
      </section>

      <section className="l-sec l-chain" data-scene="chain" aria-labelledby="chain-h">
        <div className="l-grid">
          <div className="l-copy">
            <h2 id="chain-h">What lives on Solana</h2>
            <p className="l-body">
              A Solana program (devnet) holds the tokens and releases a slice only on a signed verdict bound to that lock. Every verdict
              and its reason is recorded onchain. No price ever is. After the lock date, anyone can release the rest, with no signature needed.
            </p>
          </div>
          <div className="l-chain-side">
            <dl className="l-facts">
              <div><dt>Checker key changes</dt><dd>wait 48 hours</dd></div>
              <div><dt>After the lock date</dt><dd>anyone can release</dd></div>
              <div><dt>Program</dt><dd>{COPY.upgradeableLabel}; a real launch would freeze it</dd></div>
            </dl>
            <div className="l-links">
              <a className="l-link" href={`https://explorer.solana.com/address/${PROGRAM}?cluster=devnet`}>The program on Explorer<span aria-hidden="true"> ↗</span></a>
              <Link className="l-link" href={`/lock/${LIVE_LOCK}`}>A live lock and who signs it<span aria-hidden="true"> →</span></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="l-sec l-close" data-scene="close" aria-labelledby="close-h">
        <div className="l-grid">
          <div className="l-copy">
            <h2 id="close-h" className="l-display">Growth that holds gets paid. Spikes don&rsquo;t.</h2>
            <div className="l-actions">
              <Link className="button" href="/create">Create a lock</Link>
              <Link className="button quiet" href="/cases">See the cases</Link>
              <Link className="button quiet" href="/watcher">Watch it run</Link>
            </div>
            <p className="l-label"><a href={COPY.attributionUrl}>{COPY.attribution}</a></p>
          </div>
        </div>
      </section>
    </div>
  );
}
