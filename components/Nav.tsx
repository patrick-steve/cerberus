"use client";
// The floating nav (landing-page-design B7): a compact translucent bar sized to its content, the current
// page marked, and on phones a menu toggle whose two lines turn into a cross and open a full-height panel.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS: [string, string][] = [["/create", "Create a lock"], ["/check", "Check a token’s locks"], ["/cases", "Cases"], ["/watcher", "Watcher"]];

export function Nav({ brand, foot }: { brand: React.ReactNode; foot: string }) {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const current = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.documentElement.style.overflow = ""; };
  }, [open]);

  return (
    <>
      <header className="site">
        <div className="bar">
          <Link href="/" className="brand" aria-current={path === "/" ? "page" : undefined}>{brand}</Link>
          <nav className="main-nav" aria-label="Main">
            {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
          </nav>
          <button className="menu-toggle" type="button" aria-expanded={open} aria-controls="menu-panel" aria-label={open ? "Close the menu" : "Open the menu"} onClick={() => setOpen((o) => !o)}>
            <span /><span />
          </button>
        </div>
      </header>
      <div id="menu-panel" className={`menu-panel${open ? " open" : ""}`} aria-hidden={!open} inert={!open || undefined}>
        <Link href="/">Home</Link>
        {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
        <p className="menu-foot">{foot}</p>
      </div>
    </>
  );
}
