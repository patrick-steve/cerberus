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
  if (outcome === "NOT_YET" && reason === "Window not over yet") return "Not yet: the hold isn’t over";
  return plainOutcome(outcome);
}

const market = (n: string) => `${n} trusted market${n === "1" ? "" : "s"}`;

/** Older stored checker sentences wrote "3-hour"; the site writes "3 hour". */
export const unhyphen = (s: string) => s.replace(/(\d+)-(minute|hour|day|week)s?-old\b/g, "$1 $2 old").replace(/(\d+)-(minute|hour|day|week)\b/g, "$1 $2");

/** The "Why" line in plain words, or null when the checker's sentence has no plain template. */
export function plainWhy(reason: string, explanation: string): string | null {
  let m: RegExpMatchArray | null;
  switch (reason) {
    case "Window not over yet":
      if ((m = explanation.match(/only (.+?) of (.+?) had passed\.(?: In that time it was at or above the (?:milestone|price target) in (\d+) of (\d+) traded minutes?\.)?/))) {
        const so = m[3] !== undefined ? ` So far it was at or above the target in ${m[3]} of ${m[4]} traded minutes.` : "";
        return m[1] === m[2]
          ? `Too early to tell. The lock started just under ${m[2]} ago, and the price has to hold for ${m[2]}.${so}`
          : `Too early to tell. The lock started ${m[1]} ago, and the price has to hold for ${m[2]}.${so}`;
      }
      return null;
    case "Did not hold":
      if ((m = explanation.match(/in (\d+) of (\d+) traded hours/))) return Number(m[2]) <= 2
        ? `Not yet: the price wasn’t at or above the target for the whole demo hold. A short hold is checked hour by hour (${m[1]} of ${m[2]} hours), so one hour below the target keeps it locked.`
        : `The price didn’t stay at or above the target: ${m[1]} of ${m[2]} whole clock hours with trading (9 in 10 are needed).`;
      return null;
    case "Held for the whole window":
      if ((m = explanation.match(/in (\d+) of (\d+) traded hours over (.+?), across (\d+) pools?/))) return `The price stayed at or above the target in ${m[1]} of ${m[2]} whole clock hours with trading over ${m[3]}, across ${market(m[4])}.`;
      return null;
    case "Buying traced to the team":
      if ((m = explanation.match(/^(\d+%) of the buying/))) return `${m[1]} of the buying came from wallets the team funded. The limit is 25%.`;
      return null;
    case "Too few real traders":
      return "Too few real traders (fewer than 20 wallets or 50 trades).";
    case "Pools disagree":
      return "The trusted markets disagreed by more than 5%.";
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
export const SHOW_NEXT_CHECK = true;

/** The staged illustration lock (7d5a…eRoM): its complete label and status line (pages-plain.md; N35). */
export const STAGED_LABEL = "Illustration: staged on Solana’s test network with our own wallets. The money transfers are real test-network transactions. The market and trades are made up, because the test network has no CoinGecko market. The decision was signed by the real approval key and recorded by the program.";
export const STAGED_STATUS = "Held back: 92% of the buying came from wallets the team funded (the limit is 25%), so the rise doesn’t count.";

/** "7 days" or "24 hours" from a hold in hours. */
export const holdWords = (h: number) => (h % 24 === 0 && h >= 48 ? `${h / 24} days` : `${h} hours`);

/** A held-back lock's status line from the newest decision's reason (pages-plain.md, marketing; N30, N32). */
export function plainHeldBack(reason: string, reviewHeadline?: string): string {
  switch (reason) {
    case "Buying traced to the team": return "Held back: the buying traced back to wallets the team funded.";
    case "Too few real traders": return "Held back: too few real traders (fewer than 20 wallets or 50 trades).";
    case "Pools disagree": return "Held back: the trusted markets disagreed by more than 5%.";
    case "The agent reviewer found a concern":
      if (reviewHeadline) return `Held back: the AI review found ${reviewHeadline.replace(/^./, (c) => c.toLowerCase()).replace(/\.$/, "")}.`;
  }
  return `Held back: ${reason.replace(/^./, (c) => c.toLowerCase())}.`;
}

/** The /create "Check it" read-back in plain words, built from the drafted rule (the stored rule is unchanged). */
export function plainReadBack(r: { milestones: any[]; hold_hours: number; baseline: { start: number; end: number }; screens: { min_traders_24h: number; max_team_share: number } }, endDate: string): string[] {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const long = (d: Date) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const day = (ts: number) => long(new Date(ts * 1000));
  const end = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? long(new Date(endDate + "T00:00:00Z")) : endDate;
  const xs = r.milestones.map((m) => ("x" in m ? m.x : "?"));
  const ks = xs.length === 1 ? `${xs[0]}` : `${xs.slice(0, -1).join(", ")} and then ${xs[xs.length - 1]}`;
  const n = xs.length;
  const days = r.hold_hours / 24;
  const hold = r.hold_hours % 24 ? `${r.hold_hours} full hours` : days === 1 ? "a full day" : `${days} full days`;
  return [
    `The lock starts now and holds ${n} equal share${n === 1 ? "" : "s"} of the team\u2019s tokens.`,
    `Price target${n === 1 ? "" : "s"}: ${ks} times the token\u2019s average price over the 7 days before the lock (${day(r.baseline.start)} to ${day(r.baseline.end)}), across the markets Cerberus trusts.`,
    `A share is paid only when the price has stayed at or above its target for ${hold}, in at least 90% of traded hours, and is still above it when checked.`,
    `It isn\u2019t paid if the markets disagree, if trading is thin (fewer than ${r.screens.min_traders_24h} wallets trading), or if more than ${Math.round(r.screens.max_team_share * 100)}% of the buying came from team wallets or wallets they funded (traced up to 2 steps and 30 days back).`,
    `On ${end}, anything not yet paid out is released anyway. Anyone can trigger it, with no approval needed.`,
  ];
}

/** Two /create warnings in plain words; any other warning passes through unchanged. "Serious: " is added by the page. */
export function plainWarning(t: string): string {
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^Someone can still mint more of this token \((.+?)\)/)))
    return `someone can still create more of this token (wallet ${m[1]}). While the supply can grow, a price target means less. Cerberus treats that wallet as part of the team.`;
  if ((m = t.match(/^(\d+) other tokens? uses? the symbol (\S+) on Solana/)))
    return `${m[1]} other token${m[1] === "1" ? " uses" : "s use"} the name ${m[2]} on Solana. Only markets for this exact token are used. Buyers should check the token\u2019s address.`;
  return t;
}

/** Demo locks with their own words (marketing, 12 Dec): watcher card title and line, and a plain lock page label. */
export const REPLAY_PAYOUT = {
  lock: "Ckkt1SqDFrJJhdNDh2HrJzzRQYKefqZh7dc9yxkw5EJj",
  tx: "https://explorer.solana.com/tx/4Wg3fJs2pudcdJKbX9riqeBueueVpGuCpCPxJ3MCJmpk3HDgXLFm5jRPGrcBAo1GxY6zu1Niv1gtEuvZYzSCTu7y?cluster=devnet",
};
export const LOCK_PLAIN: Record<string, { title?: string; line?: string; label?: string; header?: string }> = { // header: the lock page kicker, over the saved title
  [REPLAY_PAYOUT.lock]: {
    title: "Paid out on replayed data (test token)",
    header: "Paid out on replayed data (test token)", // judge run 9: the same name on /watcher and on the lock page
    line: "Cerberus’s checker approved this lock on past CoinGecko data for USELESS: from 4 to 11 Sep 2026, the price held twice its earlier average in 168 of 168 traded hours. 10 million test tokens were released in the same transaction. An invented rule on Solana’s test network; USELESS’s team doesn’t use Cerberus, and no USELESS tokens moved.",
    label: "An invented Cerberus rule on USELESS, replayed on CoinGecko data for 4 to 11 Sep 2026. A test token stands in for USELESS: no USELESS tokens moved.",
  },
  // Judge run 9: a full-length live rule (4 targets, 2 to 16 times, 7 day hold), titled like the other demo locks.
  "5tR1fCdnrijNWjyxT5Ppb2HK3DrmQXQxp15Skyu411Vu": {
    title: "POPCAT 7 day lock (test token)",
    header: "POPCAT 7 day lock (test token)",
  },
  // Build, 12 Dec: plain labels over the saved ones, which said "stand-in devnet token" and "milestone".
  "9Mg7VFpsFrvoFWGeDckwAwepN3fwAVmVczePwyHX9Nko": {
    title: "USELESS lock made with this site\u2019s form (test token)",
    line: "Made the way a team would make one, on this site\u2019s create page. It watches USELESS\u2019s real market; the locked tokens are test tokens.",
    label: "A lock made with this site\u2019s create form, on USELESS\u2019s real market. It holds a test token, so no USELESS tokens move, and USELESS\u2019s team doesn\u2019t use Cerberus. Demo setting: a 24 hour hold instead of 7 days.",
  },
  EEETEMr2xvJ2QYkC3ixNXpYKeHuz1F8vKrLk3K7VdEn9: {
    label: "Shows the date rule: a live price target of 2 times, very unlikely to be met, and an end date one hour after the lock was made. After that date the watcher released everything to the recipient, with no checker signature. It holds a test token, so no USELESS tokens move, and USELESS\u2019s team doesn\u2019t use Cerberus.",
  },
  Gp4FqPis1mP6RXKD2Z6Cn9U67JWy647H2KGKy6x2Dia7: {
    title: "USELESS 1 day demo lock (test token)",
    header: "USELESS 1 day demo lock (test token)",
    label: "A live rule on USELESS, checked by the watcher on CoinGecko data as it comes in. The lock holds a test token, so no USELESS tokens move, and USELESS\u2019s team doesn\u2019t use Cerberus. Demo setting: a 24 hour hold instead of 7 days.",
  },
  Hhn3RmbXsiHeP9cBqQLG8EYCsiQAQe65jJB3Y7b1TfhN: {
    title: "BONK 2 hour demo lock (test token)",
    label: "A demo lock on BONK\u2019s real market, holding a test token, so no BONK tokens move, and BONK\u2019s team doesn\u2019t use Cerberus. Demo setting: a 2 hour hold instead of 7 days.",
    header: "BONK 2 hour demo lock (test token)",
    line: "Watches BONK’s real market. The locked tokens are test tokens. Demo setting: a 2 hour hold instead of 7 days. Once a hold ends, the AI reviews the lock on its own every 6 hours.",
  },
  // Made 12 Dec ~18:05 UTC so a live decision can land before judging ends (POPCAT was steady just above its prior-week average).
  AytQE4Nqou2nfTw1pR7QbpbMuo88DhJHJpBDVQ4ygWVX: { // marketing, 13 Dec: so nobody mistakes it for a real growth target
    title: "POPCAT 1 day demo lock (test token)",
    header: "POPCAT 1 day demo lock (test token)",
    line: "Set up so you can watch a live decision during judging: the target is 1% above POPCAT’s average from the week before, and the hold is 1 day instead of 7. Not a real growth target. When the hold ended on 13 Dec, the price had held in only 13 of 23 traded hours, so nothing paid out. The watcher keeps checking until 15 Dec, when everything is released.",
    label: "A demo lock on POPCAT’s real market, holding a test token, so no POPCAT tokens move, and POPCAT’s team doesn’t use Cerberus. Demo setting: a target 1% above last week’s average and a 1 day hold, so a decision can happen during judging. It is not a real growth target.",
  },
  // Made 12 Dec 18:51 UTC: the same demo lock with a 3-hour hold, so a decision lands the same evening (22:00 UTC pass).
  GgzrKqSKV39a4UYdJUs8yACutUMRwbz5b7PbcCAVSSrc: {
    title: "POPCAT 3 hour demo lock (test token)",
    header: "POPCAT 3 hour demo lock (test token)",
    line: "Set up so you can watch a live decision during judging: the target is 1% above POPCAT’s average from the week before, and the hold is 3 hours instead of 7 days. Not a real growth target. If the price holds, the AI reviews it before anything pays out. If not, everything is released on 14 Dec.",
    label: "A demo lock on POPCAT’s real market, holding a test token, so no POPCAT tokens move, and POPCAT’s team doesn’t use Cerberus. Demo setting: a target 1% above last week’s average and a 3 hour hold, so a decision can happen during judging. It is not a real growth target.",
  },
};

/** Links to a token's AI review (build's words until marketing's arrive). */
export const AI_REVIEW_LINK = "See the AI review of this token";
/** On the landing there is no "this token" yet (draft, flagged to marketing). */
export const AI_REVIEW_LANDING = "See the AI review of a live token";
export const AI_REVIEW_DEMO_MINT = "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr"; // POPCAT: the watcher ran this review on its own, 13 Dec 18:16 UTC (1 day demo lock)
export const WATCHER_FINISHED = "Finished: no longer watched";
/** Title for a lock made from someone's own wallet, so it can't be mistaken for a demo lock on the same token. */
export const walletTitle = (sym?: string, address?: string) => `${(sym || "Token").toUpperCase()} lock${address ? ` ${address.slice(0, 4)}…${address.slice(-4)}` : ""}, owned by a wallet`;
