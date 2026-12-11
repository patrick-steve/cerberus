// Every product-facing string lives here so the name and wording can be swapped in one edit.
// The name is UNDECIDED: keep "[NAME]" until the user picks one.
export const COPY = {
  name: "[NAME]",
  tagline: "Team tokens unlock on real growth, not pumps.",
  attribution: "Data by CoinGecko API",
  attributionUrl: "https://www.coingecko.com/en/api",
  outcome: { 0: "Not yet", 1: "Earned", 2: "Withheld" } as Record<number, string>,
  noPriceLabel: "No price inside: the transaction carries only the verdict.",
  replayLabel: (token: string, date: string) => `Replayed on CoinGecko's data for ${token}, ${date}`,
  stagedLabel: "Staged on devnet with our own wallets",
  devnetLabel: "Solana devnet",
};
