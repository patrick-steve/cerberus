// Run the watcher: once (default) or every N minutes (--every N). Prints the run log lines.
import { loadEnv } from "../lib/env";
loadEnv();
const { watchOnce } = await import("../lib/watcher");
const i = process.argv.indexOf("--every");
const every = i > 0 ? Number(process.argv[i + 1]) : 0;
do {
  try {
    const entries = await watchOnce();
    if (!entries) console.log(new Date().toISOString(), "skipped: another watcher pass is running");
    for (const e of entries ?? []) console.log(`${new Date(e.at * 1000).toISOString()} ${e.title} m${e.tranche === null ? "-" : e.tranche + 1}: ${e.outcome} (${e.reason}) ${e.action} ${e.tx ?? ""}\n    ${e.explanation}${e.review ? `\n    agent${e.review.changed ? " (held the slice back)" : ""}: ${e.review.conclusion}, ${e.review.confidence}; ${e.review.headline} [${e.review.fresh ? `new review, ${e.review.tools} steps, ~$${e.review.costUsd}` : "reused"}]` : ""}`);
  } catch (err) { console.error(new Date().toISOString(), "pass failed:", (err as Error).message); }
  if (every) await new Promise((r) => setTimeout(r, every * 60_000));
} while (every);
