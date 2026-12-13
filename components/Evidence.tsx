// The live evidence behind a verdict, saved at check time: markets, hours, traders, who bought and
// where their money came from. Counts, shares and wallet addresses only; never a price.
const pct = (x: number) => `${Math.round(x * 100)}%`;
import { trailRow, poolLabels } from "@/lib/addr";
const END: Record<string, string> = { team: "team linked", hub: "stops at an exchange or service", unlinked: "no team link found", "no-funding-found": "funded before the look back" };

export function EvidencePanel({ e, pools, devnet, teamWallets }: { e: any; pools?: { name: string; dex: string; address?: string }[]; devnet?: boolean; teamWallets?: number }) {
  const acct = (a: string) => (devnet ? `https://explorer.solana.com/address/${a}?cluster=devnet` : `https://solscan.io/account/${a}`);
  const f = e.funding;
  // Count only hours since the lock started: before its hold ends, the window reaches back before it existed ('.').
  const mask: string = e.hourMask ?? "";
  const pre = mask.includes(".");
  const held = pre ? (mask.match(/1/g) ?? []).length : e.hoursAtOrAbove;
  const traded = pre ? (mask.match(/[01]/g) ?? []).length : e.tradedHours;
  return (
    <div className="evidence">
      <dl className="facts">
        <dt>Markets used</dt><dd>{devnet ? "One invented market (illustration)" : pools?.length ? poolLabels(pools).join("; ") : `${e.poolsUsed} pools`}</dd>
        <dt>Hours held</dt><dd>{held} of {traded} whole clock hours with trading{pre ? " since the lock started" : ""} were at or above the target</dd>
        {e.traders24h !== null && e.traders24h !== undefined && <><dt>Distinct traders</dt><dd>{e.traders24h} wallets made {e.trades24h} trades {devnet ? "in the invented trading" : `in the latest ${e.tradeCoverageHours} hours of trades CoinGecko returns`}</dd></>}
        {f && <><dt>Who bought</dt><dd>{f.buyers} buying wallets in those trades; the top {f.traced} made {pct(f.tracedShare)} of their buying</dd>
          <dt>Team linked buying</dt><dd>{pct(f.teamLinkedShare)} came from team wallets or wallets they funded, up to {f.config.maxHops} hops and {f.config.lookbackDays} days back (the limit is 25%){teamWallets === 0 && ". No team wallets are listed or known for this token, so this screen had nothing to test here; the AI review looks for one wallet funding many buyers instead"}</dd>
            {(() => { const old = Math.max(0, f.tracedShare - f.teamLinkedShare - f.hubShare - f.unlinkedShare); const ends = f.hubShare + old; return ends >= 0.05 ? <><dt>Couldn&rsquo;t be followed</dt><dd>{pct(ends)} of the buying: {pct(f.hubShare)} from wallets whose money trail stops at an exchange or service, {pct(old)} from wallets funded more than {f.config.lookbackDays} days ago. These count as not team linked; a screen, not proof.</dd></> : null; })()}</>}
      </dl>
      {f && f.trails.length > 0 && (
        <details open={devnet}>
          <summary>Where each top buyer&rsquo;s money came from</summary>
          <table className="log">
            <thead><tr><th>Buyer</th><th>Share of buying</th><th>Funding trail</th></tr></thead>
            <tbody>{f.trails.map((t: any) => {
              const row = trailRow(t);
              return (
                <tr key={t.wallet}>
                  <td><a href={acct(t.wallet)}>{row.buyer}</a></td>
                  <td>{pct(t.buyShare)}</td>
                  <td><strong>{END[t.end] ?? t.end}.</strong> {row.words}</td>
                </tr>
              );
            })}</tbody>
          </table>
          <p className="p-quiet">This fixed trace follows each buyer {f.config.maxHops} hops and {f.config.lookbackDays} days back. The AI review can look further (up to 4 hops and 90 days), so it may name a different funder for the same wallet.</p>
        </details>
      )}
    </div>
  );
}
