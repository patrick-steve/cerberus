# Backtest: Cerberus's checker on every real Streamflow price lock that opened on a price

Generated 2026-12-12 by `scripts/backtest-streamflow.ts` (rows: `runs/backtest/streamflow-openings.json`). Counts only; no prices.

## What was tested
- Input: 157 Streamflow contracts whose last oracle price met the target before any expiry. Used: **137 locks** (all `kind == "lock"`: a full unlock at a price step). Dropped: 20 vesting contracts (a rate change at the top of a price band, not a price unlock).
- 82 distinct tokens; trigger dates 2025-03-17 to 2026-12-02.
- Each lock: Cerberus's own checker (`lib/checker/check.ts`) run at the trigger second with Streamflow's own target: 7-day hold, counted pools, at least 80% of hours traded, at most 10% of traded hours below target, last 5 minutes at or above. Trade-level screens (real traders, team buying) need live data and were not applied, so the replay is if anything easier to pass than a live check.
- Afterwards: cross-pool hourly volume-weighted value over the same pools for the 7 days after the trigger, as a ratio to the target.

## Headline counts
- Opened on price at Streamflow: **137** locks.
- Usable CoinGecko data (a counted pool with trades): **122**. No usable data: 15 (15 no candles).
- Cerberus would have opened: **0**. Kept locked: **137** (122 of them with usable data; every no-data lock also stays locked, because the checker fails closed).
- Why kept locked (usable data): Window not over yet: 83; Did not hold: 39.
- Lock already 7 days old at the trigger (the hold window could run): 39 of 122 usable. Younger: 83; for those Cerberus could not have opened yet at all.

## What the price did after Streamflow opened
- Of the 122 Cerberus would have kept locked (usable data): back under the target **24 h later: 60 of 109**; **7 days later: 65 of 92** (the rest had no trade near that time).
- Of those, below the target in most traded hours of the following week: 70 of 115.
- Mature-window locks only (Cerberus ran the full 7-day test): under the target 24 h later 24 of 38; 7 days later 25 of 39.
- Cerberus would have opened none of them, so there is no "opened and held" count.

## Follow-up: the young locks at the earliest moment Cerberus could decide
- The 83 usable locks too young at the trigger were re-checked once, with the same checker and target, at lock start + 7 days (pools that existed by the lock start).
- Cerberus would have opened: **1**. Kept locked: 82 (Did not hold: 65; Too little trading to judge: 16; Pools disagree: 1).
- **Opened by Cerberus: `ARMBj6hR`** (mint `98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump`). Streamflow opened it 2026-09-16, minutes after the lock started; Cerberus would have opened it 2026-09-23, after it sat at or above the target in 157 of 167 traded hours. In the 7 days after that opening it was at or above the target in 133 of 167 traded hours; ratio to target 0.984 at +24 h and 1.211 at +7 d.
- Near miss: `8NKUR1nh` (mint `6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx`) held the target in 156 of 167 traded hours but its counted pools disagreed by more than 5%, so Cerberus kept it locked at that check. A single check time only: a later check could have opened it.
- Only one check time per lock: this does not show whether Cerberus would have opened a lock on a later day.

## Caveats
- **Pools:** CoinGecko's pool list page 1 only (up to 20 pools), ranked by today's reserve. Old main pools can be missing (gooncoin in the 13-token check), and dead tokens' pools can show no candles at all; those are counted as no data, not as a pass or fail of Streamflow's print.
- **Dust prints** can still sit inside hourly volume-weighted values; they push values up, so they make a lock look closer to holding, not less.
- **Locks younger than 7 days at the trigger** could not have been opened by a 7-day rule at that moment by design. This backtest does not say whether Cerberus would have opened them later.
- **The set is a floor:** a lock counts as price-opened only if its last stored oracle print met the target; closed proxies are invisible. Sibling contracts on one token and trigger minute are counted separately, so the counts are per lock, not per token.
- **+24 h / +7 d values** are the last traded hour at or before that time (within 6 h / 24 h); no trade in that span is left blank, never guessed.
- Trade-level screens (traders, team-funded buying) were not replayed: CoinGecko keeps only 24 h of trades.
