import Link from "next/link";
import { redirect } from "next/navigation";
import { draftLock, Draft } from "@/lib/create";
import { storeGet, storePut } from "@/lib/store";
import { createDevnetLock, webLocksLastHour } from "@/lib/chain/createLock";
import { COPY } from "@/lib/copy";
import { agentAvailable, settingsFromWords, AgentSettings } from "@/lib/agent";
import { WorkingButton } from "./Working";
import { WalletLock } from "./WalletLock";
import { MintField } from "@/components/MintField";
import { plainReadBack, plainWarning } from "@/lib/plain";
import { short4 } from "@/lib/addr";
import "../plain.css";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Create a lock" };

const WEB_CAP = 5;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const yearAhead = () => new Date(Date.now() + 365 * 86400e3).toISOString().slice(0, 10);
const LEFT_OUT_SHOWN = 2;

async function createLock(form: FormData) {
  "use server";
  const hash = String(form.get("hash") ?? "");
  if (!/^[0-9a-f]{64}$/.test(hash)) redirect("/create?error=draft");
  const d = await storeGet<Draft & { at: number }>(`drafts/${hash}`);
  if (!d || Date.now() / 1000 - d.at > 1800) redirect("/create?error=stale");
  if ((await webLocksLastHour()) >= WEB_CAP) redirect("/create?error=busy");
  const r = await createDevnetLock(d.rule, {
    title: `${d.symbol ?? "Token"} lock`, token: d.symbol ?? d.rule.mint.slice(0, 6), watch: true, createdBy: "web",
    label: `Live rule on ${d.symbol ?? "this token"}, judged by the watcher on CoinGecko data. The lock holds a ${COPY.standInLabel}: no ${d.symbol ?? "real"} tokens move.${d.rule.hold_hours < 168 ? ` Demo setting: a ${d.rule.hold_hours} hour hold window.` : ""}`,
    milestoneWords: d.rule.milestones.map((m: any) => `${m.x}× its average over the week before the lock`), pools: d.pools, team: d.team,
  });
  // Words: Longtail/pages-plain.md, "## /create" (marketing), verbatim; older approved lines kept with the word swaps.
  // Pass only the signature on; the lock page rebuilds the explorer link itself.
  const sig = r.tx?.match(/\/tx\/([1-9A-HJ-NP-Za-km-z]{60,100})/)?.[1];
  redirect(`/lock/${r.lock}?created=1${sig ? `&tx=${sig}` : ""}`);
}

const ERR: Record<string, string> = {
  draft: "That draft wasn't found. Draft the lock again.",
  stale: "That draft is over 30 minutes old, so its start time and data are out of date. Draft it again.",
  busy: `${WEB_CAP} locks were already created from this page in the last hour, which is all the demo wallet allows. Try again later.`,
};

export default async function Create({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const mint = q.mint?.trim() ?? "";
  let ms = q.milestones ?? "2,4,8";
  let holdDays = q.hold ?? "7";
  let release = q.release ?? yearAhead();
  let team = q.team ?? "";
  const words = q.words?.trim() ?? "";
  const agentOn = agentAvailable();
  let agent: { settings: AgentSettings | null; note: string | null } | null = null;
  if (words && agentOn) {
    agent = await settingsFromWords(words, new Date().toISOString().slice(0, 10));
    if (agent.settings) {
      ms = agent.settings.milestones.join(",");
      holdDays = String(agent.settings.hold_days);
      release = agent.settings.release_date;
      team = [...new Set([...team.split(/[\s,]+/).filter(Boolean), ...agent.settings.team_wallets])].join("\n");
    }
  }
  let d: Draft | null = null;
  if ((q.draft || agent?.settings) && mint) {
    d = await draftLock({
      mint, milestones: ms.split(/[,\s]+/).filter(Boolean).map(Number), holdDays: Number(holdDays), releaseDate: release,
      teamWallets: team.split(/[\s,]+/).filter(Boolean),
    });
    if (d.hash) await storePut(`drafts/${d.hash}`, { ...d, at: Math.floor(Date.now() / 1000) });
  }
  const drafted = !!d?.rule;
  const kept = d?.pools.filter((p) => p.kept) ?? [];
  const leftOut = d?.pools.filter((p) => !p.kept) ?? [];
  // When the same market name and venue repeat, each also shows its short pool address.
  const dup = (p: { name: string; dex: string }) => (d?.pools.filter((q) => q.name === p.name && q.dex === p.dex).length ?? 0) > 1;

  const form = (
    <form action="/create" id="lock-form" className="p-form">
      <input type="hidden" name="draft" value="1" />
      <div className="sentence">
        <label htmlFor="words" className="p-step-h"><span className="p-num" aria-hidden="true">1</span>Describe it</label>
        <textarea id="words" name="words" rows={3} defaultValue={words} disabled={!agentOn}
          placeholder="e.g. Lock 40% for 12 months. Release 25% early each time the price doubles and holds a week." />
        {agentOn ? <p className="hint">Your sentence is sent to Anthropic&rsquo;s API to draft the rule, so don&rsquo;t type anything private.</p>
          : <p className="hint">The agent that reads plain words isn&rsquo;t switched on in this demo. Fill in the settings below.</p>}
      </div>
      <div className="mint-row">
        <label htmlFor="mint">Token<span className="p-hint-in">its address on Solana</span></label>
        <MintField defaultValue={mint} placeholder="the token's address on Solana" />
      </div>
      <details className="settings" open={!agentOn || (!!q.draft && !words) || undefined}>
        <summary>Settings<span>{agentOn ? "filled in from your sentence, and you can change them" : "price targets, hold, end date, team wallets"}</span></summary>
        <div className="settings-grid">
          <label className="wide">Price targets<span className="p-hint-in">each one a multiple of the token&rsquo;s average price in the week before the lock</span><input type="text" name="milestones" defaultValue={ms} /></label>
          <label>How long the price must hold
            <select name="hold" defaultValue={holdDays}>
              <option value="7">7 days (recommended)</option><option value="14">14 days</option><option value="3">3 days</option>
              <option value="1">1 day (quick demo)</option>
              {!["7", "14", "3", "1"].includes(holdDays) && <option value={holdDays}>{holdDays} days</option>}
            </select>
          </label>
          <label>End date<span className="p-hint-in">anything not paid out is released then</span><input type="date" name="release" defaultValue={release} /></label>
          <label className="wide">Team wallets (optional)<span className="p-hint-in">buying traced back to these doesn&rsquo;t count. Cerberus also adds the wallets that locked this token on the lock service Streamflow, and the wallet that can create more of the token.</span>
            <textarea name="team" rows={3} defaultValue={team} spellCheck={false} />
          </label>
        </div>
      </details>
      <WorkingButton label={drafted ? "Draft it again" : "Draft the lock"} working={words && agentOn ? "The agent is reading your sentence and writing the rule. This can take up to a minute." : "Reading the token's markets on CoinGecko."} skeleton />
      <p className="try-line">Try it free: we create a test token and lock it for you, with no wallet needed.</p>
    </form>
  );

  const steps = (
    <ol className="p-steps" aria-label="Steps">
      {["Describe it", "Check it", "Lock it"].map((t, i) => (
        <li key={t} className={(drafted ? 1 : 0) === i ? "is-now" : (drafted ? 1 : 0) > i ? "is-done" : undefined} aria-current={(drafted ? 1 : 0) === i ? "step" : undefined}>
          <span className="p-num" aria-hidden="true">{i + 1}</span>{t}
        </li>
      ))}
    </ol>
  );

  return (
    <div className="p-page p-create">
      {q.error && <div className="banner bad" role="alert"><span className="bad-mark">Not created.</span><p>{ERR[q.error] ?? "Something went wrong. Draft the lock again."}</p></div>}
      <header className="p-top">
        <h1>Create a lock</h1>
        <p className="p-lede">Describe your lock in one sentence. An AI turns it into an exact rule and reads it back to you. Nothing is made until you approve it.</p>
      </header>
      {steps}

      {!drafted && (
        <>
          {agent?.note && <p className="panel" role="status">{agent.note}</p>}
          {d && d.problems.length > 0 && <div className="panel" role="alert"><h3>Fix these first</h3><ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          {form}
        </>
      )}

      {d && drafted && (
        <>
          <section className="p-step" aria-live="polite" aria-labelledby="check-h">
            <div className="p-step-top">
              <h2 id="check-h" className="p-step-h"><span className="p-num" aria-hidden="true">2</span>Check it{d.symbol ? <span className="p-on">on {d.symbol}</span> : null}</h2>
              <a className="button quiet" href="#change">Change the lock</a>
            </div>
            {words ? <p className="you-wrote">You wrote <q>{words}</q></p> : <p className="you-wrote">Drafted from the settings below.</p>}
            {d.problems.length > 0 && <div className="panel" role="alert"><h3>Fix these first</h3><ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}

            <ol className="p-readback">{plainReadBack(d.rule, release).map((s) => <li key={s}>{s}</li>)}</ol>
            {agent?.settings && (agent.settings.assumptions.length > 0 || agent.settings.cannot_express.length > 0) && (
              <p className="agent-read p-assume">
                {agent.settings.assumptions.length > 0 && <><strong>The agent assumed:</strong> {agent.settings.assumptions.join(" ")} </>}
                {agent.settings.cannot_express.length > 0 && <><strong>A lock like this can&rsquo;t do:</strong> {agent.settings.cannot_express.join(" ")}</>}
              </p>
            )}

            <div className="p-markets">
              <div>
                <h3 className="p-h3">Markets Cerberus will trust</h3>
                {kept.length ? <ul className="p-mlist">{kept.map((p) => <li key={p.address}><i className="p-dot kept" aria-hidden="true" /><span><b>{p.name}</b> <span className="p-dex">on {p.dex}{dup(p) ? ` (${short4(p.address)})` : ""}</span><small>{p.why}</small></span></li>)}</ul> : <p className="p-quiet">None.</p>}
              </div>
              <div>
                <h3 className="p-h3">Left out, and why</h3>
                {leftOut.length ? <ul className="p-mlist">{leftOut.slice(0, LEFT_OUT_SHOWN).map((p) => <li key={p.address}><i className="p-dot" aria-hidden="true" /><span><b>{p.name}</b> <span className="p-dex">on {p.dex}{dup(p) ? ` (${short4(p.address)})` : ""}</span><small>{p.why}</small></span></li>)}</ul> : <p className="p-quiet">None.</p>}
                {leftOut.length > LEFT_OUT_SHOWN && <p className="p-more-link">{leftOut.length - LEFT_OUT_SHOWN} more left out for the same reasons. <Link href={`/token/${d.rule.mint}`}>Every market and why</Link></p>}
              </div>
            </div>

            {d.warnings.length > 0 && (
              <div className="p-warn">
                <h3 className="p-h3">Before you lock</h3>
                <ul>{d.warnings.map((w) => <li key={w.text} className={w.level}>{w.level === "stop" ? <strong>Serious: </strong> : null}{plainWarning(w.text)}</li>)}</ul>
              </div>
            )}

            <details className="p-more p-exactrule">
              <summary>Exact rule details</summary>
              <h3 className="p-h3">Team wallets</h3>
              {d.team.length ? <ul className="p-team">{d.team.map((t) => <li key={t.address}><a href={`https://solscan.io/account/${t.address}`}>{short(t.address)}</a>: {t.source}</li>)}</ul> : <p className="p-quiet">None. Add the team&rsquo;s wallets in the settings so buying they funded can be caught.</p>}
              {d.hash && (
                <>
                  <h3 className="p-h3">The rule</h3>
                  <p className="p-quiet">Rule fingerprint <span className="mono">{d.hash}</span>, written into the lock. The full rule is published on the lock&rsquo;s page so anyone can re-run the checker on it.</p>
                  <pre className="rule">{JSON.stringify(d.rule, null, 2)}</pre>
                </>
              )}
            </details>
          </section>

          {d.hash && (
            <section className="p-step p-lockit" aria-labelledby="lock-h">
              <h2 id="lock-h" className="p-step-h"><span className="p-num" aria-hidden="true">3</span>Lock it</h2>
              <div className="p-ways">
                <div className="p-way" aria-labelledby="way-free">
                  <h3 id="way-free" className="p-way-h">Try it free (no wallet)</h3>
                  <p className="try-line">We create a test token and lock it for you. Nothing to install.</p>
                  <form action={createLock} className="confirm">
                    <input type="hidden" name="hash" value={d.hash} />
                    <WorkingButton label="Create the lock" working="Creating the lock on Solana's test network." />
                  </form>
                </div>
                <div className="p-way" aria-labelledby="way-wallet">
                  <h3 id="way-wallet" className="p-way-h">Or lock it from your own wallet</h3>
                  <WalletLock hash={d.hash} />
                </div>
              </div>
            </section>
          )}

          <p className="p-label">{COPY.attribution}.</p>
          <section className="p-step" aria-labelledby="change">
            <h2 id="change" className="p-h2">Change the lock</h2>
            {form}
          </section>
        </>
      )}
    </div>
  );
}
