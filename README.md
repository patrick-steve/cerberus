# Cerberus

Founders can't cash out early on fake spikes.

Cerberus is a token lock for crypto teams that pays the team early only when growth holds. Tokens stay locked until the team's date. A slice can come out sooner only after the price has held at the team's milestone (for example 2×) for 7 days across the markets that count, and the token's biggest recent buyers aren't mainly wallets the team named or funded.

Plain code runs every check on CoinGecko data: it keeps only the markets that count, tests the week-long hold, and follows the money behind the 10 biggest recent buyers (two steps back, 30 days, stopping at exchanges: a screen, not proof). A watcher checks every live lock by itself every 15 minutes. A Solana vault releases an early slice only on the signed verdict; after the date, anyone can release the rest. An AI agent turns the team's one sentence into the exact rule, reviews each lock for what the rules can't see (wash trading, funding further back), can only hold a release back, and explains each verdict in plain words.

**Status: Solana devnet, stand-in tokens.** No real token is locked. Replays on past CoinGecko data are labelled "replay"; the one withheld example is labelled "illustration · staged on devnet with our own wallets". Nothing here is a real team using the product.

Market data: [Data by CoinGecko API](https://www.coingecko.com/en/api). No price is published anywhere: not on screen, not on chain, not in committed files. Only verdicts and their reasons.

Live site: https://cerberus-mocha.vercel.app (Solana devnet; hosted on Vercel, store on Upstash Redis).

## MetaDAO founder packages, replayed

`/cases` runs the exact checker, every 15 minutes, over the hourly history of four MetaDAO tokens at 2× their ICO price (counterfactuals; the ICO price is never stored or shown), beside the teams' own 90-day-average rule. Scripts: `scripts/first-earned.ts`, `scripts/replay-ico.ts`, `scripts/twap90.ts`.

## What you can do

| Page | What it does |
|---|---|
| `/create` | Draft a lock: pick the token, milestones (multiples of its 7-day average, never a dollar price), hold window, release date and team wallets. The draft shows which markets count and which were dropped and why, warnings (mint or freeze authority, Token-2022, lookalike tokens, a single market, no team wallets), and the rule's fingerprint. Creating it writes the fingerprint into the onchain lock. Optional: describe the lock in words and an agent turns them into settings (needs an Anthropic key; off otherwise). |
| `/lock/<address>` | The lock's public page: milestones and their status, every verdict with its evidence, a "Who signs?" panel (checker key, 48-hour key-change notice, pause state, release date, recipient, program upgrade status), the full rule with a fingerprint check, and a **Release after the date (anyone)** button once the date has passed. |
| `/badge/<address>` | An SVG badge: "N of M milestones earned". |
| `/check` | Look up a token's existing Streamflow price locks and what condition opens each one. |
| `/token/<mint>` | The live market check for a token: markets counted, traders, trades, and where the top buyers' money came from. |
| `/watcher` | The watcher's run log: every check it made, and what it recorded on chain. |

## How a verdict is made

The checker is deterministic code (`lib/checker/check.ts`, `decide()`). It fails closed: if any data is missing it says NOT YET with the reason, never EARNED. In order:

1. **Window over?** The hold window (default 7 days) must have run since the lock started.
2. **Held?** Using hourly volume-weighted values across the counted markets, at most 10% of traded hours may be below the milestone, and the window as a whole must be at or above it.
3. **Enough trading?** At least 80% of the window's hours must have trades.
4. **Still there now?** Trades in the last 15 minutes, and the last 5 minutes across markets at or above the milestone.
5. **Markets agree?** No counted market more than 5% away from the others over the window.
6. **Real traders?** At least 20 distinct wallets and 50 trades in the latest trades CoinGecko returns.
7. **Not the team's own buying?** The 10 largest buyers' SOL funding is traced back up to 2 hops and 30 days (`lib/checker/funding.ts`). Buying from the team's wallets, or wallets they funded, above 25% gives **WITHHELD**. A trail stops at a wallet that received SOL from 25 or more different wallets in 30 days (an exchange or service), because it can't be followed further.

Which markets count (`lib/checker/pools.ts`): the deepest market for the exact mint, plus any at least a tenth as deep, older than a week. Lookalike or wrapped tokens and thin or brand-new markets are dropped, each with its reason shown.

Who counts as "team" (`lib/checker/team.ts`): wallets the team lists, wallets that locked the token on Streamflow, and the mint authority if it still exists.

## Onchain program

Native Rust program `earned_lock` on devnet: `AC2ZMsAa8D66rFC8xstVi3Zbsgra7YCkNNGXp9fLiiVE` (source in `program/`).

- A lock holds the tokens in a vault, the rule's sha256 fingerprint, milestones as slices, a recipient and a release date.
- `record_verdict` takes an Ed25519-signed verdict from the checker key (outcome, reason, window end; no price) and releases a slice on EARNED.
- After the release date anyone can call the date release: no checker signature needed.
- The checker key can be changed only after a public 48-hour notice. The program is still **upgradeable on devnet** (shown on every lock page).

## The watcher

`lib/watcher.ts` checks every lock marked for watching: it judges the next unreleased milestone, records EARNED or a changed verdict on chain (an unchanged NOT YET at most every 6 hours), saves the evidence, and releases locks whose date has passed. Run it with `npm run watch` (a pass every 15 minutes), or call `GET /api/watch` with `Authorization: Bearer $WATCH_SECRET` from a scheduler.

## Run it locally

```bash
npm install
cp .env.example .env      # then fill in COINGECKO_API_KEY (CoinGecko Pro / onchain endpoints)
# secrets/payer.local.json  devnet payer keypair (fund with devnet SOL)
# secrets/checker.local     checker signing key
npm run dev               # http://localhost:3000
npm run test:checker      # 13 offline checker cases
npm run typecheck
```

Optional: `ANTHROPIC_API_KEY` turns on the words-to-settings agent on `/create` (Claude Opus 5.5, structured output; the team's words are treated as data, never instructions).

## Layout

```
app/              Next.js pages and routes (create, lock, badge, check, token, watcher, api/watch)
components/       Evidence panel, hour strip
lib/checker/      CoinGecko client, market choice, team set, funding trace, decide(), reasons
lib/chain/        devnet client, program encoding, lock reads, verdict submit, lock creation
lib/agent.ts      words to settings (Anthropic API)
lib/create.ts     draft a lock: rule, read-back, warnings
lib/watcher.ts    the watcher
lib/store.ts      public JSON store for rules, verdict evidence and run logs
program/          Solana program (Rust)
scripts/          replays, checker tests, live evidence, staging, watcher loop
runs/cases/       replay results shown on the site (verdicts and hour masks, no prices)
data/store/       published rules, evidence and run log
```

## What it does not do (yet)

- **Devnet only, stand-in tokens.** Mainnet needs an audit and the upgrade key removed.
- **The checker key is ours.** Verdicts are signed by one key; the 48-hour notice limits a key swap, not a bad verdict. Anyone can re-run a verdict from the published rule (the "Re-run this check" link) to see if it matches.
- **The funding trace is a screen, not proof.** Funding older than 30 days, more than 2 hops, or routed through an exchange isn't linked. It catches the cheap case, not a determined one.
- **CoinGecko keeps about 24 hours of trades, and the latest 300 per market**, so the trader and funding screens only run live; replays test the price hold only.
