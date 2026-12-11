// Loads KEY=VALUE pairs from the repo's .env into process.env (never overrides, never prints).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

let loaded = false;
export function loadEnv(file = path.resolve(process.cwd(), ".env")) {
  if (loaded) return;
  loaded = true;
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const v = m[2].replace(/^["']|["']$/g, "");
    if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
