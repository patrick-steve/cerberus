// Every product-facing string lives here so the name and wording can be swapped in one edit.
// The name is UNDECIDED: keep "[NAME]" until the user picks one.
export const COPY = {
  name: "[NAME]",
  tagline: "Team tokens unlock early only when growth holds.",
  attribution: "Data by CoinGecko API",
  attributionUrl: "https://www.coingecko.com/en/api",
  outcome: { 0: "Not yet", 1: "Earned", 2: "Withheld" } as Record<number, string>,
  outcomeByName: { NOT_YET: "Not yet", EARNED: "Earned", WITHHELD: "Withheld" } as Record<string, string>,
  noPriceLabel: "No price inside: the transaction carries only the verdict.",
  replayLabel: (token: string, date: string) => `Replayed on CoinGecko's data for ${token}, ${date}`,
  stagedLabel: "Staged on devnet with our own wallets",
  devnetLabel: "Solana devnet",
  replayCardLabel: "Replay on CoinGecko data · price-hold test only · Data by CoinGecko API",
  hypotheticalLabel: "hypothetical [NAME] rule · not a real lock, no tokens moved",
  standInLabel: "stand-in devnet token",
  rerunLabel: "Re-runs the price-hold test from CoinGecko history; trade and funding evidence is saved at check time.",
  stagedWithheldLabel: "illustration · staged on devnet with our own wallets",
  upgradeableLabel: "upgradeable (devnet)",
};
