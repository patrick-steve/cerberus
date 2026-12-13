import Link from "next/link";
import { COPY } from "@/lib/copy";

export const metadata = { title: "Terms" };

// Plain statements of what the demo is. No invented legal language. Approved by marketing.
export default function Terms() {
  return (
    <article className="legal-page">
      <p className="crumb"><Link href="/">&lsaquo; Home</Link></p>
      <h1>Terms</h1>
      <p className="lede">Cerberus is a hackathon demo on Solana devnet. Devnet tokens are test tokens.</p>
      <dl className="legal-list">
        <div><dt>Your locks</dt><dd>A lock you create here uses a stand-in devnet token we create. Nothing you own is locked.</dd></div>
        <div><dt>Verdicts</dt><dd>Verdicts, cases and agent reviews show how the checker works. They are not financial advice.</dd></div>
        <div><dt>Replays</dt><dd>The MetaDAO and Streamflow cases (zesty, 0x, FkeuPW) are replays on CoinGecko data. None of those teams is a Cerberus user.</dd></div>
        <div><dt>Changes</dt><dd>The devnet program can no longer be changed (its upgrade key was removed on 13 Dec 2026). The demo site may change or stop at any time.</dd></div>
        <div><dt>Market data</dt><dd><a href={COPY.attributionUrl}>{COPY.attribution}</a>, used under CoinGecko&rsquo;s terms.</dd></div>
      </dl>
    </article>
  );
}
