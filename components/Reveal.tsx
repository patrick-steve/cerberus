"use client";
// Scroll reveals (landing-page-design B7): blocks marked [data-reveal] rise 32px and fade in once, over
// 700ms on the base curve, as they enter the viewport. Only blocks that start below the first screen are
// hidden, so nothing a visitor lands on blinks in. Verdicts, their labels and "Data by CoinGecko API" are
// never marked. Under reduced motion nothing is hidden.
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function Reveal() {
  const path = usePathname();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.rv-in)"));
    const below = els.filter((el) => el.getBoundingClientRect().top > innerHeight * 0.92);
    els.filter((el) => !below.includes(el)).forEach((el) => el.classList.add("rv-in"));
    if (!below.length) return;
    document.documentElement.classList.add("rv-ready");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("rv-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    below.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [path]);
  return null;
}
