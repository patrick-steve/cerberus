// The backtest on real Streamflow price locks (N57 to N60): marketing's words, verbatim from
// Longtail/landing-pitch.md, "## Backtest copy (13 Dec): N57 to N60". Data: runs/backtest/SUMMARY.md.
// Rules: "every one" always travels with "at the moment it opened"; the small print stays on screen with the facts.

export const BACKTEST_COUNT_URL = "https://github.com/patrick-steve/cerberus/tree/master/runs/backtest";

const LEAD = "We ran Cerberus’s checker on every real lock we found that opened when a price reading reached its target: 137 locks on 82 tokens, from Mar 2025 to Dec 2026, each with its own target.";

// Judge run 6 (marketing, 13 Dec): the split behind "0 of 137", on the same screen. SUMMARY.md: Did not hold 39; Window not over yet 83.
const SPLIT = "Of the 122 with price data, 39 had a full week and the price didn’t hold; 83 were under a week old, too young to pass yet.";

/** Landing band, right after "It's not one token". */
export const BACKTEST_BAND = {
  head: "We replayed all 137.",
  lead: LEAD,
  facts: [
    { n: "0", of: "of 137", t: "Cerberus would have kept every one locked at the moment it opened.", split: SPLIT }, // N57, N59 (judge run 6)
    { n: "65", of: "of 92", t: "A week later, the price was back under the target for 65 of the 92 that still traded." }, // N58
    { n: "1", of: "", t: "Checked again a week after each young lock started, Cerberus would have paid out one, whose price had held. It held most of the next week.", link: "See it" }, // N59, N60
  ],
  fair: "For the other 27, the price was still at or above the target a week later. For those, Cerberus would have meant waiting.",
  small: "A price test only. The trade checks weren’t replayed, so a live check would be stricter. 15 had no usable CoinGecko data, and Cerberus keeps a lock shut when it can’t check. Counts are per lock, not per token.",
};

/** /cases section, id="backtest". */
export const BACKTEST_CASES = {
  head: "The replay: 137 real locks that opened on one price reading",
  lead: LEAD,
  parts: [
    { head: "At the moment each opened.", items: [
      "Cerberus would have kept all 137 locked.",
      SPLIT,
    ] }, // N57, N59 (judge run 6: the same split sentence as the landing tile)
    { head: "What the price did next.", items: [
      "Back under the target 24 hours later: 60 of 109.",
      "Back under the target 7 days later: 65 of 92.",
      "Under the target in most traded hours of the next week: 70 of 115. (Where a lock had no trade near that time, we left it out, never guessed.)",
    ] }, // N58
    { head: "A week after each young lock started.", intro: "Cerberus would have paid out 1 of the 83 and kept 82 shut:", items: [
      "65 because the price didn’t hold;",
      "16 because there was too little trading to judge;",
      "1 because its markets disagreed.",
    ] }, // N59
  ],
  one: { head: "The one it would have paid: a token known by its address, ARMBj6hR…", text: "Streamflow’s lock opened on 16 Sep 2026, minutes after it started. Cerberus would have waited until 23 Sep, after the price held the target in 157 of 167 traded hours. It mostly held: at or above the target in 133 of 167 hours the week after. A rise that holds gets paid." }, // N60
  not: { head: "What this doesn’t show.", items: [
    "Only the price test was replayed; the trade checks need live data.",
    "Each lock was checked at one moment (and the young ones once more at day 7), so this doesn’t say what Cerberus would have done on a later day.",
    "Some old markets may be missing from CoinGecko’s list today.",
  ] },
  rerun: "scripts/backtest-streamflow*.ts",
};
