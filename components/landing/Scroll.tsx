"use client";
// Smooth scroll for the landing only (Lenis), plus its one dealt moment outside the 3D: each proof
// hour strip draws on once when it first comes into view. Reduced motion: native scroll, strips shown.
import { useEffect } from "react";
import Lenis from "lenis";

export default function Scroll() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const strips = Array.from(document.querySelectorAll<HTMLElement>("[data-draw]"));
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { threshold: 0.4 },
    );
    root.classList.add("draw-ready");
    strips.forEach((el) => (reduce ? el.classList.add("is-in") : io.observe(el)));
    if (reduce) return () => { io.disconnect(); root.classList.remove("draw-ready"); };

    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, anchors: true });
    (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
    let raf = 0;
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      delete (window as unknown as { __lenis?: Lenis }).__lenis;
      io.disconnect();
      root.classList.remove("draw-ready");
    };
  }, []);
  return null;
}
