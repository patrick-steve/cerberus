// The live evidence behind a verdict, saved at check time: markets, hours, traders, who bought and
// where their money came from. Counts, shares and wallet addresses only; never a price.
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const END: Record<string, string> = { team: "team linked", hub: "stops at an exchange or service", unlinked: "no team link found", "no-funding-found": "funded before the look back" };

export function EvidencePanel({ e, pools, devnet }: { e: any; pools?: { name: string; dex: string }[]; devnet?: boolean }) {
  const acct = (a: string) => (devnet ? `https://explorer.solana.com/address/${a}?cluster=devnet` : `https://solscan.io/account/${a}`);
  const f = e.funding;
  return (
    <div className="evidence">
      <dl className="facts">
        <dt>Markets counted</dt><dd>{devnet ? "One synthetic market (illustration)" : pools?.length ? pools.map((p) => `${p.name} on ${p.dex}`).join("; ") : `${e.poolsUsed} pools`}</dd>
        <dt>Hours held</dt><dd>{e.hoursAtOrAbove} of {e.tradedHours} traded hours at or above the milestone</dd>
        {e.traders24h !== null && e.traders24h !== undefined && <><dt>Distinct traders</dt><dd>{e.traders24h} wallets made {e.trades24h} trades {devnet ? "in the synthetic trading" : `in the latest ${e.tradeCoverageHours} hours of trades CoinGecko returns`}</dd></>}
        {f && <><dt>Who bought</dt><dd>{f.buyers} buying wallets; the top {f.traced} made {pct(f.tracedShare)} of the buying</dd>
          <dt>Team linked buying</dt><dd>{pct(f.teamLinkedShare)} came from team wallets or wallets they funded, up to {f.config.maxHops} hops and {f.config.lookbackDays} days back (the limit is 25%)</dd></>}
      </dl>
      {f && f.trails.length > 0 && (
        <details open={devnet}>
          <summary>Where each top buyer&rsquo;s money came from</summary>
          <table className="log">
            <thead><tr><th>Buyer</th><th>Share of buying</th><th>Funding trail</th></tr></thead>
            <tbody>{f.trails.map((t: any) => (
              <tr key={t.wallet}>
                <td><a href={acct(t.wallet)}>{short(t.wallet)}</a></td>
                <td>{pct(t.buyShare)}</td>
                <td><strong>{END[t.end] ?? t.end}.</strong> {t.words}</td>
              </tr>))}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}
