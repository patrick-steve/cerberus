// Every product-facing string lives here so the name and wording can be swapped in one edit.
// Name chosen by the user on 12 Dec 2026: Cerberus.
export const COPY = {
  name: "Cerberus",
  tagline: "Founders can't cash out early on fake spikes.",
  attribution: "Data by CoinGecko API",
  attributionUrl: "https://www.coingecko.com/en/api",
  outcome: { 0: "Not yet", 1: "Earned", 2: "Withheld" } as Record<number, string>,
  outcomeByName: { NOT_YET: "Not yet", EARNED: "Earned", WITHHELD: "Withheld" } as Record<string, string>,
  noPriceLabel: "No price inside: the transaction carries only the verdict.",
  replayLabel: (token: string, date: string) => `Replayed on CoinGecko's data for ${token}, ${date}`,
  stagedLabel: "Staged on devnet with our own wallets",
  devnetLabel: "Solana devnet",
  replayCardLabel: "Replay on CoinGecko data · price-hold test only · Data by CoinGecko API",
  hypotheticalLabel: "hypothetical Cerberus rule · not a real lock, no tokens moved",
  standInLabel: "stand-in devnet token",
  rerunLabel: "Re-runs the price-hold test from CoinGecko history; trade and funding evidence is saved at check time.",
  stagedWithheldLabel: "illustration · staged on devnet with our own wallets",
  upgradeableLabel: "upgradeable (devnet)",
  notUserLabel: (token: string) => `${token}'s team is not a user`,
};

// Real tokens shown in demos whose teams are not users: every screen that shows one says so.
const NOT_USERS: Record<string, string> = { USELESS: "USELESS", Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk: "USELESS" };
export const notUserCaption = (tokenOrMint?: string | null): string | null => {
  const t = tokenOrMint ? NOT_USERS[tokenOrMint] : undefined;
  return t ? COPY.notUserLabel(t) : null;
};
