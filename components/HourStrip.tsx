// One cell per hour of the hold window. Green: at or above the milestone across pools.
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

export function StripLegend() {
  return (
    <div className="legend">
      <span><b style={{ background: "var(--earned)" }} />held at or above the milestone</span>
      <span><b style={{ background: "#aeb8c6" }} />below it</span>
      <span><b style={{ background: "repeating-linear-gradient(135deg, var(--empty) 0 3px, var(--sheet) 3px 6px)" }} />no trades</span>
      <span><b style={{ outline: "1px dashed var(--rule)", outlineOffset: "-1px" }} />before the lock existed</span>
    </div>
  );
}
