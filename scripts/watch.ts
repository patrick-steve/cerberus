// Run the watcher: once (default) or every N minutes (--every N). Prints the run log lines.
import { loadEnv } from "../lib/env";
loadEnv();
const { watchOnce } = await import("../lib/watcher");
const i = process.argv.indexOf("--every");
const every = i > 0 ? Number(process.argv[i + 1]) : 0;
do {
  try {
    for (const e of await watchOnce()) console.log(`${new Date(e.at * 1000).toISOString()} ${e.title} m${e.tranche === null ? "-" : e.tranche + 1}: ${e.outcome} (${e.reason}) ${e.action} ${e.tx ?? ""}\n    ${e.explanation}`);
  } catch (err) { console.error(new Date().toISOString(), "pass failed:", (err as Error).message); }
  if (every) await new Promise((r) => setTimeout(r, every * 60_000));
} while (every);
