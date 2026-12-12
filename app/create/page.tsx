import Link from "next/link";
import { redirect } from "next/navigation";
import { draftLock, Draft } from "@/lib/create";
import { storeGet, storePut } from "@/lib/store";
import { createDevnetLock, webLocksLastHour } from "@/lib/chain/createLock";
import { COPY } from "@/lib/copy";
import { agentAvailable, settingsFromWords, AgentSettings } from "@/lib/agent";
import { WorkingButton } from "./Working";
import { MintField } from "@/components/MintField";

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

  const form = (
    <form action="/create" id="lock-form">
      <input type="hidden" name="draft" value="1" />
      <div className="sentence">
        <label htmlFor="words">Describe the lock in one sentence</label>
        <textarea id="words" name="words" rows={3} defaultValue={words} disabled={!agentOn}
          placeholder="e.g. Lock 40% for 12 months. Release 25% early each time the price doubles and holds a week." />
        <p className="hint">{agentOn ? "The AI agent turns your sentence into an exact rule and reads it back. Nothing is created until you approve it." : "The agent that reads plain words isn't switched on in this demo. Fill in the settings below."}</p>
        {agentOn && <p className="hint">Your sentence is sent to Anthropic&rsquo;s API to draft the rule, so don&rsquo;t type anything private.</p>}
      </div>
      <div className="mint-row">
        <label htmlFor="mint">Token mint address</label>
        <MintField defaultValue={mint} placeholder="the token's Solana mint address" />
      </div>
      <details className="settings" open={!agentOn || (!!q.draft && !words) || undefined}>
        <summary>Settings<span>{agentOn ? "the agent fills these in from your sentence" : "milestones, hold, release date, team wallets"}</span></summary>
        <div className="settings-grid">
          <label className="wide">Milestones, as multiples of the token&rsquo;s average in the week before the lock<input type="text" name="milestones" defaultValue={ms} /></label>
          <label>How long each milestone must hold
            <select name="hold" defaultValue={holdDays}>
              <option value="7">7 days</option><option value="14">14 days</option><option value="3">3 days</option>
              <option value="1">1 day (demo setting)</option>
              {!["7", "14", "3", "1"].includes(holdDays) && <option value={holdDays}>{holdDays} days</option>}
            </select>
          </label>
          <label>Release date for anything not earned<input type="date" name="release" defaultValue={release} /></label>
          <label className="wide">Team wallets, one per line <span className="muted small">Optional: wallets that locked this token on Streamflow, and the mint authority, are added automatically.</span>
            <textarea name="team" rows={3} defaultValue={team} spellCheck={false} />
          </label>
        </div>
      </details>
      <WorkingButton label={drafted ? "Draft it again" : "Draft the lock"} working={words && agentOn ? "The agent is reading your sentence and writing the rule. This can take up to a minute." : "Reading the token's markets on CoinGecko."} skeleton />
      <p className="try-line">Try it free: we create a stand-in devnet token and lock it for you, with no wallet needed.</p>
    </form>
  );

  return (
    <>
      {q.error && <div className="banner bad" role="alert"><span className="bad-mark">Not created.</span><p>{ERR[q.error] ?? "Something went wrong. Draft the lock again."}</p></div>}

      {!drafted && (
        <>
          <h1>Create a lock</h1>
          <p className="lede">Lock a slice of the team&rsquo;s tokens for each milestone. Before anything is signed, the checker reads it back in plain words and shows which markets it will and won&rsquo;t count.</p>
          {agent?.note && <p className="panel" role="status">{agent.note}</p>}
          {d && d.problems.length > 0 && <div className="panel" role="alert"><h3>Fix these first</h3><ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          {form}
        </>
      )}

      {d && drafted && (
        <section aria-live="polite" aria-labelledby="draft-title">
          <div className="draft-head">
            <h1 className="title-sm" id="draft-title">Your lock, read back{d.symbol ? `, on ${d.symbol}` : ""}</h1>
            <a className="button quiet" href="#change">Change the lock</a>
          </div>
          {words ? <p className="you-wrote">You wrote <q>{words}</q></p> : <p className="you-wrote">Drafted from the settings below.</p>}
          {d.problems.length > 0 && <div className="panel" role="alert"><h3>Fix these first</h3><ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}

          <div className="draft">
            <div className="panel">
              <h3>What this lock does</h3>
              <ol className="readback">{d.readBack.map((s) => <li key={s}>{s}</li>)}</ol>
              {agent?.settings && (agent.settings.assumptions.length > 0 || agent.settings.cannot_express.length > 0) && (
                <p className="agent-read">
                  {agent.settings.assumptions.length > 0 && <><strong>The agent assumed:</strong> {agent.settings.assumptions.join(" ")} </>}
                  {agent.settings.cannot_express.length > 0 && <><strong>A lock like this can&rsquo;t do:</strong> {agent.settings.cannot_express.join(" ")}</>}
                </p>
              )}
              {d.hash && (
                <form action={createLock} className="confirm">
                  <input type="hidden" name="hash" value={d.hash} />
                  <WorkingButton label="Approve and create on devnet" working="Creating the lock on Solana devnet." />
                </form>
              )}
            </div>

            <div className="side">
              {d.warnings.length > 0 && (
                <div className="panel warnings">
                  <h3>Before you lock</h3>
                  <ul>{d.warnings.map((w) => <li key={w.text} className={w.level}>{w.level === "stop" ? <strong>Serious: </strong> : null}{w.text}</li>)}</ul>
                </div>
              )}
              <div className="panel">
                <h3>{kept.length} of {d.pools.length} markets count</h3>
                <ul className="pool-list">
                  {[...kept, ...leftOut.slice(0, LEFT_OUT_SHOWN)].map((p) => (
                    <li key={p.address}>
                      <span className={p.kept ? "kept" : "out"}>{p.kept ? "Counted" : "Left out"}</span>
                      <span><span className="name">{p.name} <span className="muted">on {p.dex}</span></span><span className="why">{p.why}</span></span>
                    </li>
                  ))}
                </ul>
                {leftOut.length > LEFT_OUT_SHOWN && <p className="muted small agent-read">{leftOut.length - LEFT_OUT_SHOWN} more left out for the same reasons. <Link href={`/token/${d.rule.mint}`}>Every market and why</Link></p>}
              </div>
            </div>
          </div>

          <div className="after-draft">
            <div className="draft">
              <div>
                <h3>Wallets that count as the team</h3>
                {d.team.length ? <ul>{d.team.map((t) => <li key={t.address}><a href={`https://solscan.io/account/${t.address}`}>{short(t.address)}</a>: {t.source}</li>)}</ul> : <p className="muted">None. Add the team&rsquo;s wallets in the settings so buying they funded can be caught.</p>}
              </div>
              {d.hash && (
                <div>
                  <h3>The rule</h3>
                  <p className="muted small">Rule fingerprint <span className="mono">{d.hash}</span>, written into the lock. The full rule is published on the lock&rsquo;s page so anyone can re-run the checker on it.</p>
                  <details><summary>Show the rule</summary><pre className="rule">{JSON.stringify(d.rule, null, 2)}</pre></details>
                </div>
              )}
            </div>
            <p className="muted small">On {COPY.devnetLabel}, the lock holds a {COPY.standInLabel}, one slice per milestone; the rule and its verdicts use the real token&rsquo;s CoinGecko data. The watcher starts checking it right away. {COPY.attribution}.</p>
            <h2 id="change" className="section-gap">Change the lock</h2>
            {form}
          </div>
        </section>
      )}
    </>
  );
}
