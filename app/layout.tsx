import type { Metadata } from "next";
import Link from "next/link";
import { Spectral, Public_Sans } from "next/font/google";
import { COPY } from "@/lib/copy";
import "./globals.css";

const serif = Spectral({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-serif" });
const sans = Public_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans" });

export const metadata: Metadata = { title: COPY.name, description: COPY.tagline };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <header className="site">
          <Link href="/" className="brand">{COPY.name}</Link>
          <nav>
            <Link href="/create">Create a lock</Link>
            <Link href="/check">Check a token&rsquo;s locks</Link>
            <Link href="/cases">Cases</Link>
            <Link href="/watcher">Watcher</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site">
          <p>
            Market data: <a href={COPY.attributionUrl}>{COPY.attribution}</a>. Locks and verdicts run on {COPY.devnetLabel}.
            No price is published anywhere on this site or onchain: only verdicts and their reasons.
          </p>
        </footer>
      </body>
    </html>
  );
}
