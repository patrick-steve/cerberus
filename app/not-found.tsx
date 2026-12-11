import Link from "next/link";
export default function NotFound() {
  return (<><h1>Nothing here</h1><p>That lock or page doesn&rsquo;t exist on devnet. <Link href="/check">Check a token&rsquo;s locks</Link> or go <Link href="/">home</Link>.</p></>);
}
