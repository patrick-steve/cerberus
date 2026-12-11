// "Check any lock" from the command line: tsx scripts/lookup.ts <mint>
import { lookup } from "../lib/lookup/streamflow";
const r = await lookup(process.argv[2]);
console.log(r.summary);
for (const l of r.locks) console.log(`- [${l.status}] ${l.headline}\n    ${l.details.join(" ")}`);
