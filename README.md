# Cerberus

Wick-proof locks for your token unlocks.

When you buy a token, you're trusting it won't crash. So teams lock part of their supply and release it only when the price hits a target: a promise they won't dump on you. But on Solana, those locks open the moment a single price reading touches the target (Streamflow, the service behind them, [says](https://streamflow.finance/blog/introducing-price-based-token-locks-a-smarter-approach-to-token-unlocks) it "executes the unlock within one minute of the target being hit"). One spike, and those tokens can be dumped on you, and you're left holding a token worth almost nothing. One tiny trade opened zesty's 20 million token lock that way, and 137 Streamflow locks have already opened on a price.

Cerberus is a token lock where one spike can't break that promise. Tokens stay locked until the team's date. A share can come out sooner only after the price has held at the team's price target (for example 2×) for 7 days across the markets it trusts, and the token's biggest recent buyers aren't mainly wallets the team named or funded. Buyers can check any Cerberus lock themselves: its rule, and each change in its decision recorded on Solana.

Plain code runs every check on CoinGecko data: it keeps only the markets it trusts, tests the week-long hold, and follows the money behind the 10 biggest recent buyers (two steps back, 30 days, stopping at exchanges: a screen, not proof). A watcher checks every live lock by itself every 15 minutes. A Solana vault releases an early share only on the signed verdict; after the date, anyone can release the rest. An AI agent turns the team's one sentence into the exact rule, reviews each lock for what the rules can't see (wallets trading with themselves, money trails further back), can only hold a release back, and explains each verdict in plain words.

**Status: Solana devnet, stand-in tokens.** No real token is locked. Replays on past CoinGecko data are labelled "replay"; the one withheld example is labelled "illustration · staged on devnet with our own wallets". Nothing here is a real team using the product.

Market data: [Data by CoinGecko API](https://www.coingecko.com/en/api). No price is published anywhere: not on screen, not on chain, not in committed files. Only verdicts and their reasons.

Live site: https://cerberus-mocha.vercel.app · Demo video (3 min): https://youtu.be/9HK9HE5TC-0 · Code: https://github.com/patrick-steve/cerberus (Solana devnet; hosted on Vercel, store on Upstash Redis).

## Try it in three minutes (no install)

1. **The problem:** open the live site. The second screen is zesty, a real Streamflow lock that released 20M tokens on one glitched trade.
2. **The replays:** `/cases` shows four real MetaDAO founder deals checked hour by hour, and three real Streamflow locks that opened on a spike.
   **Backtest on real locks** (`runs/backtest/SUMMARY.md`): on all 137 Streamflow locks we found that opened on one price reading (82 tokens, Mar 2025 to Dec 2026), Cerberus's checker would have kept every one shut at that moment (39 had a full week and the price didn't hold; 83 were under a week old, so they couldn't pass yet; 15 had no price data, and the checker fails closed). A week later the price was back under the target in 65 of the 92 that still traded. Rechecked at day 7, it would have paid 1 of 83 young locks, and that price mostly kept holding (133 of 167 hours the next week). Price test only (the trade checks need live data); rerun with `scripts/backtest-streamflow*.ts`.
   **Use it today, on mainnet:** `/check` takes any Solana token address and reads its Streamflow price locks from mainnet: how much of the supply each holds, which can open all at once on one price reading (and which have never had a price written, so in practice open by time), and how close each waiting lock is to its target on CoinGecko market data. A per-token feed posts when a lock gets close or the moment one opens; a wick can open one between two checks. Any Cerberus lock watching the token is listed too, with its state read from Solana. It reads Streamflow price locks only, and is not advice on whether to buy. Try [zesty](https://cerberus-mocha.vercel.app/check?mint=EDkDcWMPCgP4CAT8JQjd2oeF4TN9akBU21xA8q29pump), whose lock opened on one tiny trade.
3. **The live watcher:** `/watcher` shows the 15-minute checks (a QStash schedule calls `/api/watch`), each decision and its Solana transaction.
4. **A real early payout on Solana:** `/lock/Ckkt1SqDFrJJhdNDh2HrJzzRQYKefqZh7dc9yxkw5EJj` is a devnet lock where the checker's verdict (on replayed CoinGecko data) was signed and the first share was released in the same transaction.
   **On a real market, with nobody pressing a button:** `/lock/GgzrKqSKV39a4UYdJUs8yACutUMRwbz5b7PbcCAVSSrc` is a demo lock on POPCAT's real market, holding a test token (demo setting: a target 1% above last week's average and a 3 hour hold, not a week). On 12 Dec 2026 the watcher ran the AI review at 22:02 UTC (no concern, medium confidence), the checker found the price held in 2 of 2 traded hours, and the program released 1,000,000 test tokens at 22:16 UTC ([transaction](https://explorer.solana.com/tx/5bFmg2J5yntkoZK57n5fYduWkRUjzzzfH8Me1iENEqbTYHmLGaGRr8Vc4RRGSqwYRWZEfXfRats1hVut7zhY4kdn?cluster=devnet)). The same rule with a 1 day hold ([`/lock/AytQE4Nqou2nfTw1pR7QbpbMuo88DhJHJpBDVQ4ygWVX`](https://cerberus-mocha.vercel.app/lock/AytQE4Nqou2nfTw1pR7QbpbMuo88DhJHJpBDVQ4ygWVX)) went the other way: when its hold ended on 13 Dec, the price had been at or above the target in only 13 of 23 traded hours (9 in 10 are needed), so it stayed locked (the watcher keeps checking it until its end date, 15 Dec). The watcher wrote that decision to Solana at 18:15 UTC with nothing moved ([transaction](https://explorer.solana.com/tx/42458tAS1jVbyQhPSmkhunLrHXmfiTDg8CkPJPzdVsyUxGUit9VmsAK58MzZ1KKs1BHGRGWLRQTzB7q1ncuLjits?cluster=devnet)), and ran its AI review on its own a minute later. Eleven hours in, it had been on track to pay; one good stretch wasn't enough.
5. **The agent:** `/token/<mint>` (for example [POPCAT's review](https://cerberus-mocha.vercel.app/token/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr#review), which the watcher ran on its own when the 1 day demo lock's hold ended; each review says who ran it) shows the AI review with every tool call it made, and `/create` turns one sentence into an exact rule.
6. **Who signs:** every lock page has a "Who signs?" panel with the checker key, the 48-hour key-change notice and the program's upgrade status.

**Why not a time-weighted price (TWAP) in the lock itself?** A TWAP measures price only, so it still pays on wash-traded or team-funded buying. Cerberus adds who traded and where their money came from (trader and team-funding screens on CoinGecko trades and wallet transfers, plus an AI review), and records each decision publicly on Solana, so a team can prove its unlock was earned.

## Screenshots

| | |
|---|---|
| ![The landing page](docs/screens/landing.png) | ![The backtest on all 137 real Streamflow locks that opened on a price](docs/screens/backtest.png) |
| ![A demo lock that paid out on its own on Solana devnet, after the watcher ran the AI review](docs/screens/lock.png) | ![The AI review of JOB, with every step it took](docs/screens/review.png) |

## Where the Streamflow numbers come from

The site's counts (2,772 price locks, 977 tokens, 1,091 of 1,221 active locks with an end date after 2096, 718 of 977 tokens from launch sites with no lock of their own, 137 locks that opened on a price across 82 tokens) come from a scan of Streamflow's price-based program `aSTRM2NKoKxNnkmLWk9sz3k74gKBk9t7bpPrTGxMszH` on the public Solana RPC, 12 Dec 2026. The scan is published in `data/streamflow-scan/` (addresses and times only, no prices or amounts). Recount it with `npm run recount`, and spot-check any row on Solana Explorer.

## MetaDAO founder packages, replayed

`/cases` runs the exact checker, every 15 minutes, over the hourly history of four MetaDAO tokens at 2× their ICO price (counterfactuals; the ICO price is never stored or shown), beside the teams' own 90-day-average rule. Scripts: `scripts/first-earned.ts`, `scripts/replay-ico.ts`, `scripts/twap90.ts`.

## What you can do

| Page | What it does |
|---|---|
| `/create` | Draft a lock: pick the token, milestones (multiples of its 7-day average, never a dollar price), hold window, release date and team wallets. The draft shows which markets count and which were dropped and why, warnings (mint or freeze authority, Token-2022, lookalike tokens, a single market, no team wallets), and the rule's fingerprint. Creating it writes the fingerprint into the onchain lock. Two ways to create: free with no wallet (a demo wallet owns the lock), or **with your own wallet** (Phantom, Solflare): the server prepares the lock and pays the fee, your wallet signs as owner and receives every payout (`lib/chain/walletLock.ts`, `app/api/create/*`). Optional: describe the lock in words and an agent turns them into settings (needs an Anthropic key; off otherwise). |
| `/lock/<address>` | The lock's public page: milestones and their status, every verdict with its evidence, a "Who signs?" panel (checker key, 48-hour key-change notice, pause state, release date, recipient, program upgrade status), the full rule with a fingerprint check, and a **Release after the date (anyone)** button once the date has passed. |
| `/api/locks/<address>` | Read-only JSON for lock services, launchpads and wallets: status, each target's last decision (outcome, reason, time, Solana record), owner, recipient, end date, whether anyone can release now, checker key, upgrade status. No prices. CORS open. |
| `/api/actions/lock/<address>` | A Solana Action (Blink) for the lock, discoverable through `/actions.json` (lock page links unfurl in Action-aware clients). It shows the status; after the end date it offers **Release to the recipient**, a transaction anyone can sign (the server pays the fee). Before the date it is shown disabled. |
| `/badge/<address>` | An SVG badge: "N of M price targets met". |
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

## How CoinGecko API is used

CoinGecko's onchain API is the only market data Cerberus reads, and every decision comes from it. Prices are read privately and never published: the site and Solana show only verdicts and reasons.

- **Which markets to trust** (`lib/checker/market.ts`): `/onchain/networks/solana/tokens/{mint}/pools` lists every market; the checker keeps those with enough depth, age and real trading, and says why each other one was left out.
- **Did the price hold?** (`lib/checker/check.ts`): `/onchain/networks/solana/pools/{pool}/ohlcv/hour` (and minute candles for the last minutes) gives a cross-market hourly price for the whole hold window; one glitched trade can't pass a week of hours.
- **Who was trading?** (`lib/checker/market.ts`, `lib/reviewer.ts`): `/onchain/networks/solana/pools/{pool}/trades` gives trader counts, wallets trading with themselves, and the team-linked share of buying.
- **Where the buyers' money came from** (`lib/reviewer.ts`): `/onchain/networks/solana/wallets/{wallet}/transfers` lets the AI reviewer follow SOL back to shared funders (for example, one wallet that had sent SOL to at least 85 of the 116 wallets trading JOB).
- **Finding tokens and checks** (`/check`, `scripts/hunt.ts`): `/onchain/search/pools`, `/onchain/networks/solana/tokens/{mint}`, `tokens/multi`, `trending_pools` and `pools`.
- **The backtest** (`runs/backtest/`): the same calls replayed over the history of all 137 Streamflow locks that opened on a price.

## How Solana is used

- **An onchain program holds the tokens** (`program/`, devnet `AC2ZMsAa8D66rFC8xstVi3Zbsgra7YCkNNGXp9fLiiVE`): the vault, the rule's fingerprint and each price target live on chain. It releases a share only on an Ed25519-signed EARNED verdict from the checker key, and anyone can release what's left after the end date.
- **Decisions are transactions:** the watcher checks every 15 minutes and writes each new decision on chain, with its reason and no price (an unchanged 'not yet' at most every 6 hours), so each lock page links its history on Solana Explorer.
- **Wallets:** a team can create a lock with its own Phantom or Solflare wallet as owner and recipient; the server pays the fee.
- **Actions and Blinks:** `/api/actions/lock/{address}` (found through `/actions.json`) shows a lock's status and, after its end date, offers a release transaction anyone can sign, with the server paying the fee (a wallet holding 0 SOL released a test lock this way: [transaction](https://explorer.solana.com/tx/788fLV5thHbrXD8cFUx6UY5uPf2SKbpsLGiPacRqeXTedW64Uqy9VaiVav5geALrvANiVisRwybxjEJsmUpCXrj?cluster=devnet)).
- **Real Solana data for the problem:** the Streamflow numbers and the backtest read real Solana mainnet price locks.

## Onchain program

Native Rust program `earned_lock` on devnet: `AC2ZMsAa8D66rFC8xstVi3Zbsgra7YCkNNGXp9fLiiVE` (source in `program/`).

- A lock holds the tokens in a vault, the rule's sha256 fingerprint, its price targets (each releasing a share), a recipient and a release date.
- `record_verdict` takes an Ed25519-signed verdict from the checker key (outcome, reason, window end; no price) and releases a share on EARNED.
- After the release date anyone can call the date release: no checker signature needed.
- The checker key can be changed only after a public 48-hour notice. The program can no longer be changed by anyone, us included: its upgrade authority was removed on 13 Dec 2026 ([transaction](https://explorer.solana.com/tx/2Kh8nfedo5rrCeuUHeJvkr8b1a1A6wjyi8cQ9jaDcAr5ShVzEq7y9FAnW3KWUy6reaui8d1NgGfHPJRUncid6Xko?cluster=devnet)), and every lock page shows this.

## The watcher

`lib/watcher.ts` checks every lock marked for watching: it judges the next unreleased milestone, records EARNED or a changed verdict on chain (an unchanged NOT YET at most every 6 hours), saves the evidence, and releases locks whose date has passed. On the live site an Upstash QStash schedule calls `POST /api/watch` (with `Authorization: Bearer $WATCH_SECRET`) every 15 minutes; locally, run `npm run watch`. A Redis lease stops two passes from overlapping.

## Run it locally

Needs Node 24 (as in `package.json`). Settings go in `.env.local` (gitignored); copy `.env.example` to start.

**Level 1: read-only, with only a CoinGecko key.** Every page renders, `/check`, `/token/<mint>` and `/cases` work, and `/create` drafts a rule and reads it back. Creating a lock needs level 2.

```bash
git clone https://github.com/patrick-steve/cerberus && cd cerberus
npm install
cp .env.example .env.local      # set COINGECKO_API_KEY (a CoinGecko Pro key: the onchain endpoints)
npm run dev                     # http://localhost:3000
npm run test:checker            # 13 offline checker cases, no key needed
npm run typecheck
```

Without Redis settings the app stores rules, verdicts and runs as JSON files under `data/store`. Lock pages read Solana devnet directly, so the existing locks show up locally too.

**Level 2: your own locks, with your own program.** The deployed program pins our checker key, so for your own verdicts deploy your own copy and pin your own key:

```bash
# 1. a devnet payer
solana-keygen new -o secrets/payer.local.json
solana airdrop 2 $(solana-keygen pubkey secrets/payer.local.json) --url devnet
# 2. build and deploy the program (Agave CLI + platform tools; devnet needs sBPF v3)
cd program && cargo build-sbf --arch v3 && cd ..
solana program deploy program/target/deploy/earned_lock.so --url devnet --keypair secrets/payer.local.json
# 3. point the app at it: set LOCK_PROGRAM_ID=<the printed program id> in .env.local
# 4. end-to-end test: creates secrets/checker.local (a 32-byte hex seed) if missing,
#    pins its public key in your program's config, locks a test token, records a signed
#    verdict and releases the first share
npm run e2e
npm run watch                   # the watcher: a pass every 15 minutes
```

**Settings**

| Variable | Needed for | Notes |
|---|---|---|
| `COINGECKO_API_KEY` | everything | CoinGecko Pro key; sent as a header, never in a URL |
| `ANTHROPIC_API_KEY` | `/create` words-to-settings, the AI reviewer | optional; both are off without it |
| `LOCK_PROGRAM_ID` | your own program | defaults to the deployed devnet program |
| `PAYER_FILE` or `PAYER_SECRET_JSON` | creating locks, recording verdicts | devnet keypair file (default `secrets/payer.local.json`) or its JSON array |
| `CHECKER_SECRET_FILE` or `CHECKER_SECRET_HEX` | signing verdicts | 32-byte ed25519 seed as hex (default `secrets/checker.local`) |
| `SOLANA_RPC` | devnet reads and writes | defaults to the public devnet RPC |
| `MAINNET_RPC` | reading the token's mint and Streamflow locks | defaults to the public mainnet RPC |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | hosted store | Upstash Redis; keys are prefixed `cerberus:`. Without them, JSON files |
| `WATCH_SECRET` (or `CRON_SECRET`) | `/api/watch` | bearer token the scheduler sends |
| `QSTASH_TOKEN`, `QSTASH_URL` | the 15-minute schedule | set by Vercel's Upstash QStash integration; `POST /api/watch/schedule` (with `WATCH_SECRET`) creates the schedule from the host |

**Hosting** (what the live site runs): Vercel for the app, Upstash Redis for the store, an Upstash QStash schedule that calls `/api/watch` every 15 minutes, and a daily Vercel cron (`vercel.json`) as a backstop. A lease in Redis makes sure two passes never run at once.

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

- **Devnet only, stand-in tokens.** Mainnet needs an audit (the devnet program's upgrade key is already removed).
- **The checker key is ours.** Verdicts are signed by one key; the 48-hour notice limits a key swap, not a bad verdict. Anyone can re-run a verdict from the published rule (the "Re-run this check" link) to see if it matches.
- **The funding trace is a screen, not proof.** Funding older than 30 days, more than 2 hops, or routed through an exchange isn't linked. It catches the cheap case, not a determined one.
- **CoinGecko keeps about 24 hours of trades, and the latest 300 per market**, so the trader and funding screens only run live; replays test the price hold only.
