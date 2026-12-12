// One cell per hour of the hold window. Green: at or above the price target across trusted markets.
// Grey: below. Hatched: no trades. Dashed: before the lock existed. No price axis, by design.
export function HourStrip({ mask, label }: { mask: string; label: string }) {
  const cls: Record<string, string> = { "1": "h1", "0": "h0", "-": "hn", ".": "hp" };
  return (
    <div>
      <div className="strip" style={{ ["--n" as string]: mask.length }} role="img" aria-label={label}>
        {[...mask].map((c, i) => <i key={i} className={cls[c] ?? "hn"} />)}
      </div>
      <div className="strip-axis" aria-hidden="true"><span>{mask.length % 24 === 0 || mask.length > 160 ? `${Math.round(mask.length / 24)} day${Math.round(mask.length / 24) === 1 ? "" : "s"}` : `${mask.length} hours`} before</span><span>check time</span></div>
    </div>
  );
}

/** Legend swatches use the same classes as the strip cells, so the two can't drift apart. */
export function StripLegend({ mask }: { mask?: string } = {}) {
  // Only the kinds of hour this strip actually has (all four when no mask is given).
  const has = (c: string) => !mask || mask.includes(c);
  return (
    <div className="legend strip-legend" aria-hidden="true">
      {has("1") && <span><b className="h1" />at or above the price target</span>}
      {has("0") && <span><b className="h0" />below it</span>}
      {has("-") && <span><b className="hn" />no trades</span>}
      {has(".") && <span><b className="hp" />before the lock existed</span>}
    </div>
  );
}
