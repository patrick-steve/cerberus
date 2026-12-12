"use client";
// The tagline reveal (landing-page-design B11): the line starts at 30% ink and each word turns full ink,
// in reading order, as the block scrolls up past a trigger band. One scroll listener, throttled through
// requestAnimationFrame. Under reduced motion every word is full ink from the start.
import { useEffect, useRef } from "react";

export function TaglineReveal({ text, id, className = "l-reveal" }: { text: string; id?: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const words = text.split(" ");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const spans = Array.from(el.querySelectorAll<HTMLSpanElement>(".w"));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { spans.forEach((s) => s.classList.add("on")); return; }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      // From when the block's top crosses 85% of the screen to when it reaches 40%, light the words in order.
      const p = (innerHeight * 0.85 - r.top) / (innerHeight * 0.45);
      const n = Math.max(0, Math.min(spans.length, Math.floor(p * spans.length + 0.0001)));
      spans.forEach((s, i) => s.classList.toggle("on", i < n));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);
  return (
    <h2 ref={ref} id={id} className={className} aria-label={text}>
      {words.map((w, i) => <span key={i} aria-hidden="true"><span className="w">{w}</span>{i < words.length - 1 ? " " : ""}</span>)}
    </h2>
  );
}
