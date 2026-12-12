// A case's hold window, one cell per hour, drawn full width with day ticks. No price axis, by design.
const CLS: Record<string, string> = { "1": "h1", "0": "h0", "-": "hn", ".": "hp" };

export function Strip({ mask, label }: { mask: string; label: string }) {
  const days = Math.max(1, Math.round(mask.length / 24));
  return (
    <div className="l-strip" data-draw>
      <div className="l-cells" role="img" aria-label={label} style={{ ["--n" as string]: mask.length }}>
        {[...mask].map((c, i) => <i key={i} className={CLS[c] ?? "hn"} />)}
      </div>
      <div className="l-ticks" aria-hidden="true">
        {Array.from({ length: days + 1 }, (_, d) => <span key={d} style={{ left: `${(d / days) * 100}%` }} />)}
      </div>
      <div className="l-axis" aria-hidden="true"><span>{days} days before</span><span>check time</span></div>
    </div>
  );
}
