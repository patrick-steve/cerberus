import type { NextConfig } from "next";

const config: NextConfig = {
  // Server code reads committed public data (case replays, store) from disk at runtime.
  outputFileTracingIncludes: { "/**": ["./data/**/*", "./runs/cases/**/*"] },
  // Never ship local secrets, keys or caches with the server bundle.
  outputFileTracingExcludes: { "/**": [".env", ".env.*", "secrets/**", ".cache/**", "program/**", ".memsearch/**", "runs/live/**", "runs/*.log"] },
  serverExternalPackages: ["@solana/web3.js", "@solana/spl-token"],
  devIndicators: false, // no dev badge in screen recordings
};
export default config;
