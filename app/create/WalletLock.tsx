"use client";
// Create the lock from the team's own wallet (Phantom, Solflare or any wallet that injects a Solana
// provider). The server prepares the transaction and pays its fee; the wallet signs as the owner.
import { useState } from "react";
import { Transaction } from "@solana/web3.js";

type Provider = {
  publicKey?: { toBase58(): string } | null;
  connect(): Promise<{ publicKey: { toBase58(): string } } | void>;
  signTransaction(tx: Transaction): Promise<Transaction>;
};

function findWallet(): Provider | null {
  const w = window as any;
  return w.phantom?.solana ?? w.solflare ?? w.backpack?.solana ?? w.solana ?? null;
}
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join(""));

export function WalletLock({ hash }: { hash: string }) {
  const [step, setStep] = useState<"idle" | "connect" | "prepare" | "sign" | "send">("idle");
  const [error, setError] = useState<string | null>(null);
  const [noWallet, setNoWallet] = useState(false);

  async function go() {
    setError(null);
    const wallet = findWallet();
    if (!wallet) { setNoWallet(true); return; }
    try {
      setStep("connect");
      const c = await wallet.connect();
      const pk = (c && c.publicKey) || wallet.publicKey;
      if (!pk) throw new Error("The wallet didn't share its address.");
      setStep("prepare");
      const prep = await fetch("/api/create/prepare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hash, wallet: pk.toBase58() }) }).then((r) => r.json());
      if (prep.error) throw new Error(prep.error);
      setStep("sign");
      const signed = await wallet.signTransaction(Transaction.from(fromB64(prep.tx)));
      setStep("send");
      const done = await fetch("/api/create/finish", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lock: prep.lock, signed: toB64(signed.serialize()) }) }).then((r) => r.json());
      if (done.error) throw new Error(done.error);
      window.location.href = `/lock/${done.lock}?created=1&tx=${done.signature}`;
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      setError(/reject|cancel|denied/i.test(m) ? "You cancelled in your wallet. Nothing was created." : m);
      setStep("idle");
    }
  }

  const busy = step !== "idle";
  const words = { idle: "Lock it with my wallet", connect: "Connecting to your wallet…", prepare: "Getting the lock ready…", sign: "Approve it in your wallet…", send: "Putting the lock on Solana's test network…" }[step];
  return (
    <div className="wallet-lock">
      <button type="button" className="button" onClick={go} disabled={busy} aria-busy={busy}>{words}</button>
      <p className="p-quiet">Your wallet owns the lock, and every payout goes to it. We pay the network fee and send your wallet the test tokens to lock, so you don&rsquo;t need any SOL. First switch your wallet to Solana&rsquo;s test network (devnet): in Phantom, Settings → Developer settings → Testnet mode.</p>
      {noWallet && <p role="alert">No Solana wallet found in this browser. Install Phantom or Solflare, or use &ldquo;Try it free&rdquo; above to lock a test token without a wallet.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
