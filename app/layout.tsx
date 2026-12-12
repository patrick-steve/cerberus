import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { COPY } from "@/lib/copy";
import "./globals.css";
import "./pages.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = { title: COPY.name, description: COPY.tagline };

function Mark() {
  // Three concentric rings: the three locks a slice must pass.
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="3" fill="var(--lamp)" stroke="none" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <header className="site">
          <div className="bar">
          <Link href="/" className="brand"><Mark />{COPY.name}</Link>
          <nav aria-label="Main">
            <Link href="/create">Create a lock</Link>
            <Link href="/check">Check a token&rsquo;s locks</Link>
            <Link href="/cases">Cases</Link>
            <Link href="/watcher">Watcher</Link>
          </nav>
          </div>
        </header>
        <main id="content">{children}</main>
        <footer className="site">
          <div className="bar">
          <p>
            Market data: <a href={COPY.attributionUrl}>{COPY.attribution}</a>. Locks and verdicts run on {COPY.devnetLabel}.
            No price is published anywhere on this site or onchain: only verdicts and their reasons.
          </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
