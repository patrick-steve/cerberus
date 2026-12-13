import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Manrope, Geist_Mono } from "next/font/google";
import { COPY } from "@/lib/copy";
import { Nav } from "@/components/Nav";
import { Reveal } from "@/components/Reveal";
import "./globals.css";
import "./pages.css";

// Type: one family, Manrope (400/500/600/700, no italics); Geist Mono only for addresses and transaction ids.
const sans = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

const DESCRIPTION = "A token lock buyers can check, on Solana. A team's locked tokens unlock early only after the price holds for a week, never on one spike.";
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3211";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: `${COPY.name}: ${COPY.tagline}`, template: `%s · ${COPY.name}` },
  description: DESCRIPTION,
  openGraph: { title: `${COPY.name}: ${COPY.tagline}`, description: DESCRIPTION, siteName: COPY.name, type: "website" },
  twitter: { card: "summary_large_image", title: `${COPY.name}: ${COPY.tagline}`, description: DESCRIPTION },
};
export const viewport: Viewport = { themeColor: "#181818", colorScheme: "dark" };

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
        <Nav brand={<><Mark />{COPY.name}</>} foot={`${COPY.attribution} · Locks and decisions run on Solana’s test network.`} />
        <main id="content">{children}</main>
        <footer className="site">
          <div className="bar">
            <p>
              Market data: <a href={COPY.attributionUrl}>{COPY.attribution}</a>. Locks and decisions run on Solana’s test network.
              No price is published anywhere on this site or on Solana: only verdicts and their reasons.
            </p>
            <nav className="legal" aria-label="Legal">
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
              <a href="https://youtu.be/9HK9HE5TC-0">Demo video</a>
              <a href="https://github.com/patrick-steve/cerberus">Code on GitHub</a>
            </nav>
          </div>
        </footer>
        <Reveal />
      </body>
    </html>
  );
}
