# CoinGecko API feedback

Written during the build (11–12 Dec 2026). Everything here is something we hit while building, not a guess.

## What worked well

- **Onchain OHLCV by pool, hourly and minute, with `before_timestamp`.** This is what made the product possible: a hold over a 7-day window can be judged from hourly candles across several pools, and the same code replays past windows (the zesty, 0x, FkeuPW and USELESS replays) with no separate archive.
- **`/onchain/search/pools?include=base_token,quote_token`.** Returning the included tokens' addresses with each pool let us drop lookalike tokens (same symbol, different mint) by exact address in one call.
- **Wallet transfers (`/onchain/networks/solana/wallets/{w}/transfers`).** Direction, token address, `from_address` and cursor paging were enough to build a 2-hop funding trace for the top buyers with no RPC indexer of our own.
- **Pool trades with `tx_from_address`.** Distinct-wallet counts and per-wallet buy share come straight from it.

## What got in the way

1. **Pool trades stop at the latest 300.** On a busy token that's about an hour, not 24 hours. We have to work out per pool how far back its list is complete and judge only the span every pool covers. A `before_timestamp` or cursor on trades (even limited to 24 hours) would let the trader and funding screens use the full day.
2. **No trade history beyond about 24 hours.** Any screen that needs trades (real traders, team-funded buying) can't be replayed on a past event, so our replays test the price hold only. Even a coarse daily aggregate (distinct traders, buy volume by top wallets) for past days would close that gap.
3. **Transfers date format.** `from` / `to` accept only `YYYY-MM-DDTHH:MM`; our first calls with seconds and a trailing `Z` got a 400. Accepting full ISO 8601 or unix seconds (as the OHLCV endpoints' `before_timestamp` does) would make the endpoints consistent.
4. **Transfers take at most 30 days per request.** A 60- or 90-day `from`/`to` range returns a 400 (found 12 Dec, when our agent asked for longer look-backs). We now split long look-backs into 30-day windows. Saying so in the docs, or in the error body, would help.
5. **No count of distinct senders.** To tell an exchange or service wallet from an ordinary one we page its incoming transfers and count distinct senders ourselves. A `distinct_senders` field (or a "known exchange" label) on the wallet endpoint would make funding traces cheaper and more accurate.
6. **Pool lists come 20 to a page.** In earlier research an old main pool (JELLYJELLY's 2025 pool) wasn't on pages 1 or 2, so "the deepest market" can be missed unless you page far enough. We read the first page, and our backtest names this as a limit.
7. **Minute candles finalise 6–15 seconds after the minute closes** (two live samples on busy pools). Fine for us, since we judge windows, not single minutes, but documenting it would help anyone settling on a minute close.

## How we use the data

We read CoinGecko data privately and publish only the decision: a verdict (EARNED / NOT YET / WITHHELD), its reason, and counts (hours held, traders, shares). No price, ratio or reserve figure is shown on the site, written on chain, or committed to the repo. Every page carries "Data by CoinGecko API".
