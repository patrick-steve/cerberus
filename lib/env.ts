// Loads KEY=VALUE pairs from the repo's .env, then .env.local, into process.env (never overrides, never prints).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

let loaded = false;
export function loadEnv(file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".env")) {
  if (loaded) return;
  loaded = true;
  if (process.env.NEXT_RUNTIME || process.env.VERCEL) return; // Next and the host load env themselves
  for (const f of [file, file + ".local"]) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const v = m[2].replace(/^["']|["']$/g, "");
      if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  }
}
