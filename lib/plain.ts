// Plain words for the inner pages (Longtail/pages-plain.md, marketing, 12 Dec 2026). The checker's own
// sentences stay as data; pages lead with these plain versions and show the exact words in small print.
// Every number comes from the checker's sentence, so nothing new is claimed and no price ever appears.

const OUTCOME: Record<string, string> = {
  EARNED: "Met, paid out",
  NOT_YET: "Not yet",
  WITHHELD: "Held back",
  "Released by date": "Released on its end date",
};
export const plainOutcome = (o: string) => OUTCOME[o] ?? o.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
/** For colour: earned (green), withheld (red), released, or waiting. */
export const outcomeTone = (o: string) => (o === "EARNED" ? "earned" : o === "WITHHELD" ? "withheld" : o === "Released by date" ? "released" : "waiting");

/** A lock's status in one short phrase, from its newest decision. */
export function plainStatus(outcome: string, reason: string): string {
  if (outcome === "NOT_YET" && reason === "Window not over yet") return "Not yet: the week isn’t over";
  return plainOutcome(outcome);
}

const market = (n: string) => `${n} trusted market${n === "1" ? "" : "s"}`;

/** The "Why" line in plain words, or null when the checker's sentence has no plain template. */
export function plainWhy(reason: string, explanation: string): string | null {
  let m: RegExpMatchArray | null;
  switch (reason) {
    case "Window not over yet":
      if ((m = explanation.match(/only (.+?) of (.+?) had passed\.(?: In that time it was at or above the milestone in (\d+) of (\d+) traded minutes?\.)?/))) {
        const so = m[3] !== undefined ? ` So far it was at or above the target in ${m[3]} of ${m[4]} traded minutes.` : "";
        return `Too early to tell. The lock started ${m[1]} ago, and the price has to hold for ${m[2]}.${so}`;
      }
      return null;
    case "Did not hold":
      if ((m = explanation.match(/in (\d+) of (\d+) traded hours/))) return `The price didn’t stay at or above the target: ${m[1]} of ${m[2]} traded hours (at least 9 in 10 needed).`;
      return null;
    case "Held for the whole window":
      if ((m = explanation.match(/in (\d+) of (\d+) traded hours over (.+?), across (\d+) pools?/))) return `The price stayed at or above the target in ${m[1]} of ${m[2]} traded hours over ${m[3]}, across ${market(m[4])}.`;
      return null;
    case "Buying traced to the team":
      if ((m = explanation.match(/^(\d+%) of the buying/))) return `${m[1]} of the buying came from wallets the team funded. The limit is 25%.`;
      return null;
    case "Date reached":
      return "The end date passed, so everything still locked went to the recipient. No approval was needed.";
  }
  return null;
}

/** What the watcher did, in plain words; `link` says whether a "See it" link follows. */
export function plainAction(action: string): { text: string; link: boolean } {
  if (/^recorded on chain/.test(action)) return { text: "Written to Solana", link: true };
  if (/^released/.test(action)) return { text: "Released", link: true };
  if (/^logged only/.test(action)) return { text: "Noted here only: same decision as the last one written, less than 6 hours ago", link: false };
  return { text: action.replace(/^./, (c) => c.toUpperCase()), link: true };
}

/** A stored lock title in plain words (display only; the stored title is unchanged). */
export const plainTitle = (t: string | undefined) =>
  t === undefined ? undefined : t
    .replace(/:\s*stand-in token \(devnet\)/i, " (test token)")
    .replace(/^Date-release lock/, "End date lock")
    .replace(/^Web-created lock/, "Lock made on this site")
    .replace(/^Withheld:/, "Held back:");

/** Lock page: show "Next check in about {x} minutes" only once the hosted 15 minute schedule is live (build flips this). */
export const SHOW_NEXT_CHECK = false;

/** The staged illustration lock (7d5a…eRoM): its complete label and status line (pages-plain.md; N35). */
export const STAGED_LABEL = "Illustration: staged on Solana’s test network with our own wallets. The money transfers are real test-network transactions. The market and trades are made up, because the test network has no CoinGecko market. The decision was signed by the real approval key and recorded by the program.";
export const STAGED_STATUS = "Held back: 92% of the buying came from wallets the team funded (the limit is 25%), so the rise doesn’t count.";

/** "7 days" or "24 hours" from a hold in hours. */
export const holdWords = (h: number) => (h % 24 === 0 && h >= 48 ? `${h / 24} days` : `${h} hours`);
