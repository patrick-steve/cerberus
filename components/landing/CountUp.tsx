"use client";
// A figure that counts up once, the first time it scrolls into view. The server renders the real value, so
// without JavaScript, under reduced motion, or when it is already on screen at load, it simply shows it.
import { useEffect, useRef } from "react";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < innerHeight) return;
    el.textContent = fmt(0);
    let raf = 0;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / 1400);
        el.textContent = fmt(value * (1 - Math.pow(2, -10 * p)));
        if (p < 1) raf = requestAnimationFrame(tick); else el.textContent = fmt(value);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); el.textContent = fmt(value); };
  }, [value]);
  return <span ref={ref} className="l-count">{fmt(value)}</span>;
}
