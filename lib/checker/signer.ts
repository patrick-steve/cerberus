// The checker's ed25519 signing key. Seed lives in a gitignored file (or CHECKER_SECRET_HEX on
// the host); only the public key is ever shown. The program pins this public key in its config.
import { createPrivateKey, createPublicKey, randomBytes, sign, KeyObject } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import { loadEnv } from "../env";

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

function seed(create: boolean): Buffer {
  loadEnv();
  if (process.env.CHECKER_SECRET_HEX) return Buffer.from(process.env.CHECKER_SECRET_HEX, "hex");
  const file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.CHECKER_SECRET_FILE ?? "secrets/checker.local");
  if (!existsSync(file)) {
    if (!create) throw new Error("checker secret missing");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(file, "utf8").trim(), "hex");
}

let priv: KeyObject | null = null;
function key(create = false): KeyObject {
  if (!priv) priv = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, seed(create)]), format: "der", type: "pkcs8" });
  return priv;
}

export function checkerPublicKey(create = false): PublicKey {
  const der = createPublicKey(key(create)).export({ format: "der", type: "spki" }) as Buffer;
  return new PublicKey(der.subarray(der.length - 32));
}

export function signVerdict(message: Buffer): Buffer {
  return sign(null, message, key());
}
