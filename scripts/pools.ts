// Print the pools the listing rule picks for a token, as they existed at a date.
import { choosePools } from "../lib/checker/pools";
const [mint, at] = process.argv.slice(2);
const p = await choosePools(mint, Math.floor(Date.parse(at) / 1000));
console.log(JSON.stringify(p.map((x) => x.address)));
