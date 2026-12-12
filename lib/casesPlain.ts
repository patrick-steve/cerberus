// Plain words for /cases and the seven case pages: Longtail/pages-plain.md (marketing, 12 Dec 2026), verbatim.
// Numbers from VERIFIED-NUMBERS.md (ids in comments). No prices; each label kept whole.

export const CASES_PAGE = {
  title: "Cases",
  lede: "Two kinds of real evidence: real locks that opened on a spike, and real founder pay deals, replayed the way Cerberus would have checked them.",
  spikeHead: "Real locks that opened on a spike",
  spikeIntro: "These locks, on a popular Solana lock service, Streamflow, released tokens on a single price reading. We checked the same moment the way Cerberus would.",
  spikeCols: ["Lock", "What happened", "Under Cerberus"],
  spikeRows: [
    { name: "zesty", lock: "A token called zesty, 9 Jul 2025", happened: "A trade worth less than a cent showed a price 37 times the real price at that moment, on one market. 90 seconds later, 20 million tokens were released.", under: "Would have stayed locked. The price had held the target in 0 of 166 traded hours that week." }, // N20, N22
    { name: "0x", lock: "A token called 0x, 28 Aug 2026", happened: "Tiny buys every 6 to 9 seconds for 5 minutes. Across markets, the price over those 5 minutes was only 56% of the target. Within a day it was about a tenth of it.", under: "Would have stayed locked. The lock was 12 hours old, and the price has to hold a week." }, // N21
    { name: "fkeupw", lock: "A token known by its address, FkeuPW…, 1 Jul 2026", happened: "The lock opened 2 minutes after it was made. The owner sold all 784 million tokens 7 seconds after the tokens reached them, and the price fell 97% within the hour.", under: "Would have stayed locked. The lock was 2 minutes old, and the price has to hold a week." }, // N21
  ],
  spikeLabel: "Replay on past price data: what Cerberus would have done at the second each lock opened. Price hold test only. Data by CoinGecko API.",
  dealsHead: "Real founder pay deals",
};

export const NOT_TESTED = "This replays the price test only. The checks on real traders and team-funded buying need live trade lists, which CoinGecko keeps only for a short time.";
export const dealLabel = (team: string) => `Replay on past price data, as of 12 Dec 2026. ${team} doesn’t use Cerberus. This shows when Cerberus’s price test would have passed, not what it was actually paid. The sale price isn’t shown. Data by CoinGecko API.`;
export const SPIKE_LABEL = "Replay on past price data, using the lock’s own target (not shown). Price hold test only. Data by CoinGecko API.";

export type Tone = "earned" | "withheld" | "neutral";
export interface CasePlain {
  kind: "deal" | "spike";
  meaning: string;
  badges: { text: string; tone: Tone }[];
  happened: string;
  second?: { head: string; text: string }; // "Their own rule" (deals) or "Under Cerberus" (spikes)
  note?: string;
  wait?: string; // MetaDAO deals: Cerberus changes the price test, not the minimum wait
  sowhat?: [string, string]; // the "so what", set apart in the withheld tone: [bold lead, rest]
  evidence?: string[];
  txs?: boolean; // show the transaction links as evidence
  descriptor?: string; // judge run 4: a small line under the title where the case name reads like an error
  buyer?: { head: string; text: string }; // zesty: what we checked about the tiny trade's buyer (N50), anchored #buyer
}

export const CASE_PLAIN: Record<string, CasePlain> = {
  ripcars: {
    kind: "deal",
    meaning: "Real growth. A week’s price test would have passed 54 days before Rip Cars’ three month average first could.",
    wait: "Cerberus changes the price test, not the wait. Rip Cars’ wait was originally 18 months; it removed it in Sep 2026.", // N43, N55 // N45
    badges: [{ text: "Would pass the price test: 30 Aug 2026", tone: "earned" }],
    happened: "Rip Cars sold its token to the public on a Solana launch platform, MetaDAO. Its price doubled and held there for months. Under Cerberus, the first share would have passed the price test at the first check after a full week at double: 30 Aug 2026, 05:00 UTC.", // N44
    second: { head: "Their own rule", text: "Rip Cars’ own rule pays when the three month average reaches double. Their three month average first reached double 54 days later, on 23 Oct 2026, the first day it had 90 days of data." }, // N45
    evidence: ["Markets used: 3 trusted markets.", "Hours with trades that week: 135 of 168.", "Hours at or above double: 135 of 135 (at least 9 in 10 needed).", "Checked every 15 minutes from when hourly data begins (25 Jul 2026)."],
  },
  credible: {
    kind: "deal",
    meaning: "Only spikes. A spike lock would have paid Credible’s founders. Cerberus’s price test wouldn’t have passed.",
    wait: "Cerberus changes the price test, not the wait: Credible’s minimum wait would still apply.", // N43, N55
    badges: [{ text: "Wouldn’t pass the price test (as of 12 Dec 2026)", tone: "neutral" }],
    happened: "Credible’s price touched double its sale price on 24 days, but it never stayed there for a week. Its best week (7 to 14 Nov 2026) was at or above double in 103 of 154 traded hours. Its last unbroken run before the check was 1 hour.", // N42, N44
    second: { head: "Their own rule", text: "Their three month average hasn’t reached double (checked to 12 Dec 2026)." }, // N45
    evidence: ["Markets used: 2 trusted markets.", "Hours with trades in its best week: 154 of 168.", "Hours at or above double: 103 of 154 (at least 9 in 10 needed).", "No check from 17 Jul to 12 Dec 2026 would have passed."],
  },
  umbra: {
    kind: "deal",
    meaning: "Just enough. Umbra held double for one week, barely, so the first share would pass Cerberus’s price test. Nothing more until the next target holds a week.",
    wait: "Cerberus changes the price test, not the wait: Umbra’s minimum wait would still apply.", // N43, N55
    badges: [{ text: "Would pass the price test: 10 Nov 2026", tone: "earned" }],
    happened: "Umbra’s price stayed at or above double in 148 of 164 traded hours that week: 90.2%, just over the 90% bar. It passed at 4 checks that morning and never again, because the price slipped back below double.", // N44
    second: { head: "Their own rule", text: "Their three month average hasn’t reached double in any span the data covers (7 Sep to 12 Dec 2026)." }, // N45
    evidence: ["Markets used: 1 trusted market.", "Hours with trades that week: 164 of 167.", "Hours at or above double: 148 of 164.", "Checked every 15 minutes from when hourly data begins (9 Jun 2026)."],
  },
  avici: {
    kind: "deal",
    meaning: "Held. Avici would have passed Cerberus’s price test in June. Their own rule still hasn’t reached double.",
    wait: "Cerberus changes the price test, not the wait: any minimum wait in Avici’s deal would still apply.",
    badges: [{ text: "Would pass the price test: 18 Jun 2026", tone: "earned" }],
    happened: "Avici’s price was at or above double in 147 of 163 traded hours over a week, across 2 markets. 18 Jun 2026 is the first check the data allows, so it may have qualified even earlier.", // N44
    second: { head: "Their own rule", text: "Their three month average hasn’t reached double in any span the data covers (7 Sep to 12 Dec 2026)." }, // N45
    note: "Avici’s real pay targets are set prices well above double. We tested it at double, like the others.",
    evidence: ["Markets used: 2 trusted markets.", "Hours with trades that week: 163 of 167.", "Hours at or above double: 147 of 163."],
  },
  zesty: {
    kind: "spike",
    descriptor: "A token called zesty, 9 Jul 2025",
    meaning: "One trade worth less than a cent released 20 million tokens. Under Cerberus, they would have stayed locked through the spike.", // N20, N22
    badges: [{ text: "The real lock: Opened", tone: "withheld" }, { text: "Under Cerberus: Would have stayed locked", tone: "neutral" }],
    // The chain in marketing's checked words (N47, N22, N50, N48, N49): a sequence, never "the rounding caused the release".
    happened: "The deal: the lock would release 20 million tokens when the price reached its target, almost 3 times the real price at that moment. A trading bot with no direct link to the lock’s owner bought a crumb of the token, for less than a cent. Rounding made that one tiny trade show a price 37 times the real price at that moment, on one market. 90 seconds later, the lock released the 20 million tokens. 17 seconds after that, they were in the owner\u2019s wallet.",
    sowhat: ["The real price never reached the target. Not in the next 15 hours.", "The tokens were released for growth that never happened, and 20 million tokens meant to stay locked could now be sold."],
    second: { head: "Under Cerberus", text: "Checked at the second the real lock opened: the price had been at or above the lock’s own target in 0 of 166 traded hours that week. Not even close." },
    evidence: ["Markets used: 2 trusted markets.", "Hours with trades that week: 166 of 167."],
    txs: true,
    // N50, widened by build's check: whole history read, direct links only (marketing, 13 Dec).
    buyer: { head: "Who made the tiny trade?", text: "A wallet created the day before, with 3,393 transactions: the pattern of a trading bot. Because it was so new, we read its whole history. It never traded with the lock’s owner, and the owner wasn’t among the wallets that funded it. We checked direct links only, not links through exchanges or shared wallets, so this doesn’t prove who runs the bot." },
  },
  "0x": {
    kind: "spike",
    descriptor: "A token called 0x, 28 Aug 2026",
    meaning: "A burst of tiny buys opened this lock. Under Cerberus it would have stayed locked: the price has to hold a week, and the lock was 12 hours old.",
    badges: [{ text: "The real lock: Opened", tone: "withheld" }, { text: "Under Cerberus: Would have stayed locked", tone: "neutral" }],
    happened: "On 28 Aug 2026, tiny buys came every 6 to 9 seconds for 5 minutes. Across markets, the price over those 5 minutes was only 56% of the target, yet the lock opened. Within a day the price was about a tenth of the target.",
    second: { head: "Under Cerberus", text: "Too early. The lock was 12 hours old. In that time, the price was at or above the target in 0 of 90 traded minutes." }, // N21
  },
  fkeupw: {
    kind: "spike",
    descriptor: "A token known by its address, FkeuPW…, 1 Jul 2026",
    meaning: "This lock opened 2 minutes after it was made, and the owner sold everything 7 seconds later. Under Cerberus, it couldn’t have opened before a week had passed.",
    badges: [{ text: "The real lock: Opened", tone: "withheld" }, { text: "Under Cerberus: Would have stayed locked", tone: "neutral" }],
    happened: "On 1 Jul 2026, the lock opened 2 minutes after it was created. The owner sold all 784 million tokens 7 seconds after the tokens reached them. The price fell 97% within the hour.",
    second: { head: "Under Cerberus", text: "Too early. The lock was 2 minutes old. Its one traded minute really was above the target. The point is the week, not the price." }, // N21
  },
};

/** Transaction link names for the zesty evidence line (marketing: "the tiny buy · the release · the withdrawal"). */
export const TX_PLAIN: Record<string, string> = { dust_buy: "the tiny buy", trigger: "the release", withdrawal: "the withdrawal" };
